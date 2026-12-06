import type { Metadata } from "next";

import { AccessRestricted } from "@/components/access-restricted";
import { AiChat, type ChatMessage } from "@/components/ai/ai-chat";
import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { isAiProviderConfigured } from "@/lib/ai/provider";

export const metadata: Metadata = {
  title: "Stockwise AI",
};

type RawMessage = { message_id: number | string; sender_type: string; message_content: string; sent_at: string };

/** Parse the stored assistant envelope; anything else renders as plain text. */
function toChatMessage(row: RawMessage): ChatMessage | null {
  const id = String(row.message_id);
  if (row.sender_type === "user") {
    return { id, role: "user", text: row.message_content };
  }
  if (row.sender_type !== "assistant") return null;

  try {
    const parsed = JSON.parse(row.message_content) as {
      title?: unknown;
      body?: unknown;
      rows?: unknown;
      footnote?: unknown;
      restricted?: unknown;
    };
    if (typeof parsed.body !== "string") return { id, role: "assistant", text: row.message_content };
    const rows = Array.isArray(parsed.rows)
      ? parsed.rows
          .filter((r): r is { label: string; value: string; tone?: "warning" } =>
            typeof r === "object" && r !== null && typeof (r as { label?: unknown }).label === "string" && typeof (r as { value?: unknown }).value === "string",
          )
          .map((r) => ({ label: r.label, value: r.value, tone: r.tone === "warning" ? "warning" as const : undefined }))
      : [];
    return {
      id,
      role: "assistant",
      title: typeof parsed.title === "string" ? parsed.title : null,
      body: parsed.body,
      rows,
      footnote: typeof parsed.footnote === "string" ? parsed.footnote : null,
      restricted: parsed.restricted === true,
    };
  } catch {
    return { id, role: "assistant", text: row.message_content };
  }
}

/**
 * Stockwise AI — assistant conversation (Figma "Stockwise AI Experience —
 * Phase 1 Additions": AI / Top Bar, AI / Conversation, AI / Composer).
 *
 * Every role holds `ai.chat.use`, so the screen itself is available to all four
 * roles; what differs is the answer each role receives, decided server-side by
 * the role matrix and the existing RLS policies (see src/lib/ai/).
 *
 * History is read through the signed-in user's own session: chat_session and
 * chat_message are owner-only under RLS, so one account cannot see another's
 * conversation even by changing an id.
 */
export default async function AiPage() {
  const account = await requireAccount();

  if (!can(account.role, "ai.chat.use")) {
    return (
      <div className="min-h-dvh bg-shell">
        <div className="mx-auto w-full max-w-[390px] px-4 py-7">
          <AccessRestricted role={account.role} section="Stockwise AI" />
        </div>
      </div>
    );
  }

  const supabase = await createClient();
  const { data: sessions } = await supabase
    .from("chat_session")
    .select("session_id")
    .eq("user_id", account.userId)
    .order("session_id", { ascending: false })
    .limit(1);

  const sessionId = sessions?.[0]?.session_id ?? null;

  let messages: ChatMessage[] = [];
  if (sessionId !== null) {
    const { data } = await supabase
      .from("chat_message")
      .select("message_id, sender_type, message_content, sent_at")
      .eq("session_id", sessionId)
      .order("message_id", { ascending: true })
      .limit(100);
    messages = (data ?? [])
      .map((row) => toChatMessage(row as RawMessage))
      .filter((m): m is ChatMessage => m !== null);
  }

  const firstName = account.fullName.split(/\s+/)[0] || account.fullName;
  const greeting =
    account.role === "Cashier"
      ? `Good morning, ${firstName}. I can help with sales and stock tasks available to your Cashier role.`
      : account.role === "Inventory Staff"
        ? `Good morning, ${firstName}. I can help with stock levels and inventory tasks available to your Inventory Staff role.`
        : `Good morning, ${firstName}. I can check stock, summarise sales, and explain recorded business data.`;

  return (
    <AiChat
      role={account.role}
      greeting={greeting}
      messages={messages}
      aiConfigured={isAiProviderConfigured()}
    />
  );
}
