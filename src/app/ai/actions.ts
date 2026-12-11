"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { classifyIntent, isIntentAllowed, SALES_INTENTS } from "@/lib/ai/intent";
import { collectFacts } from "@/lib/ai/facts";
import { buildAnswer, groundingFor, type AiAnswer } from "@/lib/ai/respond";
import { polishBody } from "@/lib/ai/provider";
import { serializeAnswer } from "@/lib/ai/message";
import { titleFromQuestion } from "@/lib/ai/conversations";

export type ChatActionState = {
  status: "idle" | "sending" | "error";
  message?: string;
};

const MAX_QUESTION = 600;

const IDLE: ChatActionState = { status: "idle" };

/**
 * Send one question to Stockwise AI inside ONE conversation.
 *
 * Order of operations is the security boundary:
 *   1. requireAccount() + `ai.chat.use` (all four approved roles hold it);
 *   2. resolve the target conversation through the owner-scoped RPC, so a
 *      session id belonging to another account is indistinguishable from a
 *      missing one and is refused before any read or write;
 *   3. refuse a trashed conversation (restore it first);
 *   4. classify the question and refuse intents the role does not hold;
 *   5. read facts through the user's own RLS-scoped client;
 *   6. build the grounded answer, then optionally let the model rephrase it;
 *   7. persist the user message and the assistant answer to THAT session only.
 *
 * No business table is written here — chat rows are the only inserts.
 */
export async function sendAiMessage(
  _prevState: ChatActionState,
  formData: FormData,
): Promise<ChatActionState> {
  const account = await requireAccount();

  if (!can(account.role, "ai.chat.use")) {
    return { status: "error", message: "You don't have access to the assistant." };
  }

  const rawSession = formData.get("sessionId");
  const sessionId = typeof rawSession === "string" ? Number(rawSession) : Number.NaN;
  if (!Number.isSafeInteger(sessionId) || sessionId <= 0) {
    return { status: "error", message: "That conversation could not be found." };
  }

  const raw = formData.get("message");
  const question = typeof raw === "string" ? raw.trim() : "";
  if (question === "") return { status: "error", message: "Type a question first." };
  if (question.length > MAX_QUESTION) {
    return {
      status: "error",
      message: `Please keep questions under ${MAX_QUESTION} characters.`,
    };
  }

  const supabase = await createClient();

  // Ownership + existence + trash state, decided by the database, not the form.
  const { data: conversation, error: conversationError } = await supabase.rpc(
    "get_chat_conversation",
    { p_session_id: sessionId },
  );
  if (conversationError || !conversation || typeof conversation !== "object") {
    return { status: "error", message: "That conversation could not be found." };
  }
  const existing = conversation as { trashed?: unknown; messages?: unknown };
  if (existing.trashed === true) {
    return { status: "error", message: "Restore this conversation before sending a message." };
  }
  const hadMessages = Array.isArray(existing.messages) && existing.messages.length > 0;

  const { error: userInsertError } = await supabase.from("chat_message").insert({
    session_id: sessionId,
    sender_type: "user",
    message_content: question,
    sent_at: new Date().toISOString(),
  });
  if (userInsertError) {
    return { status: "error", message: "Your message could not be saved. Try again." };
  }

  // First question names the conversation (deterministic, no AI call).
  if (!hadMessages) {
    await supabase
      .from("chat_session")
      .update({ session_title: titleFromQuestion(question) })
      .eq("session_id", sessionId);
  }

  const intent = classifyIntent(question);

  let answer: AiAnswer;
  if (!isIntentAllowed(intent, account.role)) {
    // Refuse before touching business data: the restricted answer is fixed copy.
    answer = buildAnswer({
      intent,
      role: account.role,
      facts: emptyFacts(account.role),
      question,
      displayName: account.fullName,
    });
  } else {
    const facts = await collectFacts(account.role, {
      wantSales: SALES_INTENTS.includes(intent),
      wantMovements: intent === "unusual_activity",
      wantProducts:
        intent === "low_stock" ||
        intent === "inventory_summary" ||
        intent === "reorder" ||
        intent === "product_lookup" ||
        intent === "unusual_activity" ||
        intent === "sale_proposal" ||
        intent === "financial_analysis",
      // D2-1: cost is collected only for the financial intent, and the helper
      // additionally requires `finance.view`, so a non-Owner always gets none.
      wantFinancials: intent === "financial_analysis",
    });
    answer = buildAnswer({ intent, role: account.role, facts, question, displayName: account.fullName });

    // A sale proposal carries financial values, so its wording stays fully
    // server-authored: no model rephrasing can touch the proposal text.
    if (intent !== "sale_proposal") {
      const polished = await polishBody({
        question,
        role: account.role,
        body: answer.body,
        grounding: groundingFor(answer, facts),
      });
      if (polished !== null) answer = { ...answer, body: polished };
    }
  }

  const { error: assistantInsertError } = await supabase.from("chat_message").insert({
    session_id: sessionId,
    sender_type: "assistant",
    message_content: serializeAnswer(answer),
    sent_at: new Date().toISOString(),
  });
  if (assistantInsertError) {
    return { status: "error", message: "The answer could not be saved. Try again." };
  }

  await supabase
    .from("chat_session")
    .update({ last_activity_at: new Date().toISOString() })
    .eq("session_id", sessionId);

  revalidatePath("/ai");
  revalidatePath(`/ai/${sessionId}`);
  return IDLE;
}

/** Start a distinct conversation and open it (D5-1: never reuses an existing one). */
export async function startConversation(): Promise<void> {
  const account = await requireAccount();
  if (!can(account.role, "ai.chat.use")) redirect("/ai");

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_chat_conversation", { p_title: null });
  const created = data as { session_id?: unknown } | null;
  const id = created?.session_id;

  if (error || (typeof id !== "number" && typeof id !== "string")) redirect("/ai");

  revalidatePath("/ai");
  redirect(`/ai/${String(id)}`);
}

/** Move ONE owned conversation to trash. */
export async function trashConversation(formData: FormData): Promise<void> {
  const account = await requireAccount();
  if (!can(account.role, "ai.chat.use")) redirect("/ai");

  const raw = formData.get("sessionId");
  const sessionId = typeof raw === "string" ? Number(raw) : Number.NaN;
  if (!Number.isSafeInteger(sessionId) || sessionId <= 0) redirect("/ai");

  const supabase = await createClient();
  await supabase.rpc("trash_chat", { p_session_id: sessionId });

  revalidatePath("/ai");
  revalidatePath(`/ai/${sessionId}`);
  redirect("/ai");
}

/** Restore ONE owned conversation while it is inside the 30-day window. */
export async function restoreConversation(formData: FormData): Promise<void> {
  const account = await requireAccount();
  if (!can(account.role, "ai.chat.use")) redirect("/ai");

  const raw = formData.get("sessionId");
  const sessionId = typeof raw === "string" ? Number(raw) : Number.NaN;
  if (!Number.isSafeInteger(sessionId) || sessionId <= 0) redirect("/ai");

  const supabase = await createClient();
  await supabase.rpc("restore_chat", { p_session_id: sessionId });

  revalidatePath("/ai");
  revalidatePath(`/ai/${sessionId}`);
  redirect("/ai");
}

function emptyFacts(role: AiFactsRole) {
  return {
    role,
    products: { available: false as const },
    sales: { available: false as const, reason: "not-permitted" as const },
    movements: { available: false as const },
    counts: { sessions: 0, differences: [], available: false },
  };
}

type AiFactsRole = Parameters<typeof collectFacts>[0];
