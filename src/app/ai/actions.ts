"use server";

import { revalidatePath } from "next/cache";

import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { classifyIntent, isIntentAllowed, SALES_INTENTS } from "@/lib/ai/intent";
import { collectFacts } from "@/lib/ai/facts";
import { buildAnswer, groundingFor, type AiAnswer } from "@/lib/ai/respond";
import { polishBody } from "@/lib/ai/provider";
import { serializeAnswer } from "@/lib/ai/message";

export type ChatActionState = {
  status: "idle" | "sending" | "error";
  message?: string;
};

const MAX_QUESTION = 600;

const IDLE: ChatActionState = { status: "idle" };

/**
 * Send one question to Stockwise AI.
 *
 * Order of operations is the security boundary:
 *   1. requireAccount() + `ai.chat.use` (all four approved roles hold it);
 *   2. classify the question and refuse intents the role does not hold;
 *   3. read facts through the user's own RLS-scoped client;
 *   4. build the grounded answer (authoritative text);
 *   5. optionally let the model rephrase only that body;
 *   6. persist the user message and the assistant answer.
 *
 * No write to any business table happens here — chat rows are the only inserts.
 */
export async function sendAiMessage(
  _prevState: ChatActionState,
  formData: FormData,
): Promise<ChatActionState> {
  const account = await requireAccount();

  if (!can(account.role, "ai.chat.use")) {
    return { status: "error", message: "You don't have access to the assistant." };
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

  const sessionId = await getOrCreateSession(supabase, account.userId);
  if (sessionId === null) {
    return { status: "error", message: "The conversation could not be opened. Try again." };
  }

  const { error: userInsertError } = await supabase.from("chat_message").insert({
    session_id: sessionId,
    sender_type: "user",
    message_content: question,
    sent_at: new Date().toISOString(),
  });
  if (userInsertError) {
    return { status: "error", message: "Your message could not be saved. Try again." };
  }

  const intent = classifyIntent(question);

  let answer: AiAnswer;
  if (!isIntentAllowed(intent, account.role)) {
    // Refuse before touching business data: the restricted answer is fixed copy.
    answer = buildAnswer({ intent, role: account.role, facts: emptyFacts(account.role), question, displayName: account.fullName });
  } else {
    const facts = await collectFacts(account.role, {
      wantSales: SALES_INTENTS.includes(intent),
      wantMovements: intent === "unusual_activity",
      wantProducts:
        intent === "low_stock" ||
        intent === "inventory_summary" ||
        intent === "reorder" ||
        intent === "product_lookup" ||
        intent === "unusual_activity",
    });
    answer = buildAnswer({ intent, role: account.role, facts, question, displayName: account.fullName });

    const polished = await polishBody({
      question,
      role: account.role,
      body: answer.body,
      grounding: groundingFor(answer, facts),
    });
    if (polished !== null) answer = { ...answer, body: polished };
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
  return IDLE;
}

/** One conversation per account; created on first use. */
async function getOrCreateSession(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
): Promise<number | null> {
  const { data: existing } = await supabase
    .from("chat_session")
    .select("session_id")
    .eq("user_id", userId)
    .order("session_id", { ascending: false })
    .limit(1);

  const found = existing?.[0]?.session_id;
  if (found !== undefined && found !== null) return Number(found);

  const { data: created, error } = await supabase
    .from("chat_session")
    .insert({
      user_id: userId,
      session_title: "Stockwise AI",
      started_at: new Date().toISOString(),
      last_activity_at: new Date().toISOString(),
    })
    .select("session_id")
    .single();

  if (error || !created) return null;
  return Number(created.session_id);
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
