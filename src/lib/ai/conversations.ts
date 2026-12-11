/**
 * Phase 5 (D5-1) — conversation read model.
 *
 * Every read goes through the owner-scoped SECURITY DEFINER RPCs; the database
 * derives the caller from auth.uid(), so a user can never see another account's
 * conversation, and an unknown id is indistinguishable from a foreign one.
 * Nothing here widens access: the RPCs only return the caller's own rows.
 */

import { createClient } from "@/lib/supabase/server";

export type ConversationSummary = {
  sessionId: string;
  title: string;
  startedAt: string;
  lastActivityAt: string | null;
  deletedAt: string | null;
  trashed: boolean;
  messageCount: number;
  /** Whole days of retention left for a trashed conversation; null when active. */
  daysRemaining: number | null;
  restorable: boolean;
};

export type ConversationMessageRow = {
  messageId: string;
  senderType: "user" | "assistant";
  content: string;
  sentAt: string;
};

export type ConversationDetail = ConversationSummary & {
  messages: ConversationMessageRow[];
};

export type ConversationListResult =
  | { status: "ok"; active: ConversationSummary[]; trashed: ConversationSummary[] }
  | { status: "error" };

export type ConversationResult =
  | { status: "ok"; conversation: ConversationDetail }
  | { status: "not-found" }
  | { status: "error" };

function finiteNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function toSummary(row: Record<string, unknown>): ConversationSummary | null {
  const id = row.session_id;
  if (typeof id !== "number" && typeof id !== "string") return null;
  if (typeof row.started_at !== "string" || row.started_at.trim() === "") return null;

  const deletedAt = typeof row.deleted_at === "string" ? row.deleted_at : null;
  const trashed = row.trashed === true || deletedAt !== null;
  const messageCount = finiteNumber(row.message_count);

  return {
    sessionId: String(id),
    title:
      typeof row.session_title === "string" && row.session_title.trim() !== ""
        ? row.session_title
        : "Conversation",
    startedAt: row.started_at,
    lastActivityAt: typeof row.last_activity_at === "string" ? row.last_activity_at : null,
    deletedAt,
    trashed,
    messageCount: messageCount ?? 0,
    daysRemaining: finiteNumber(row.days_remaining),
    restorable: row.restorable !== false,
  };
}

/** The caller's own conversations, split into active and trash. */
export async function listConversations(): Promise<ConversationListResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_chat_conversations");
  if (error || !Array.isArray(data)) return { status: "error" };

  const active: ConversationSummary[] = [];
  const trashed: ConversationSummary[] = [];
  for (const row of data as Record<string, unknown>[]) {
    const summary = toSummary(row);
    if (!summary) return { status: "error" };
    if (summary.trashed) trashed.push(summary);
    else active.push(summary);
  }
  return { status: "ok", active, trashed };
}

/** One owned conversation with its messages (null id access is "not-found"). */
export async function getConversation(sessionId: string): Promise<ConversationResult> {
  if (!/^\d{1,18}$/.test(sessionId)) return { status: "not-found" };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_chat_conversation", {
    p_session_id: Number(sessionId),
  });

  if (error) {
    // 42501 = signed out/deactivated; treat as not-found for the screen.
    return error.code === "42501" ? { status: "not-found" } : { status: "error" };
  }
  if (!data || typeof data !== "object") return { status: "not-found" };

  const payload = data as Record<string, unknown>;
  const summary = toSummary(payload);
  if (!summary) return { status: "error" };

  const rawMessages = payload.messages;
  if (!Array.isArray(rawMessages)) return { status: "error" };

  const messages: ConversationMessageRow[] = [];
  for (const row of rawMessages as Record<string, unknown>[]) {
    const id = row.message_id;
    const sender = row.sender_type;
    if (typeof id !== "number" && typeof id !== "string") return { status: "error" };
    if (sender !== "user" && sender !== "assistant") return { status: "error" };
    if (typeof row.message_content !== "string") return { status: "error" };
    if (typeof row.sent_at !== "string") return { status: "error" };
    messages.push({
      messageId: String(id),
      senderType: sender,
      content: row.message_content,
      sentAt: row.sent_at,
    });
  }

  return { status: "ok", conversation: { ...summary, messages } };
}

/**
 * Deterministic conversation title from the first question (no AI dependency).
 * Mirrors the existing safe labelling behaviour: plain text, trimmed, bounded.
 */
export function titleFromQuestion(question: string): string {
  const clean = question.replace(/\s+/g, " ").trim();
  if (clean === "") return "New conversation";
  return clean.length > 60 ? `${clean.slice(0, 57).trimEnd()}…` : clean;
}
