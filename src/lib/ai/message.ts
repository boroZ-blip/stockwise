/**
 * Stored representation of one assistant reply.
 *
 * The approved `chat_message.message_content` column is text, so an assistant
 * reply is stored as a small JSON envelope holding exactly what the UI renders
 * (heading, body, result rows, footnote, restricted flag). A user message stays
 * plain text. Reading is fail-safe: anything that does not parse renders as the
 * raw text instead of breaking the conversation.
 */

import type { AiAnswer } from "@/lib/ai/respond";

export const AI_MESSAGE_VERSION = 2;

/**
 * Phase 4: a proposal travelled inside the same envelope as the rest of the
 * assistant reply, so it lives in the conversation transcript exactly like any
 * other answer — no proposal table and no business record. Version 1 envelopes
 * (no `proposal`) still read correctly.
 */
export function serializeAnswer(
  answer: Pick<AiAnswer, "title" | "body" | "rows" | "footnote" | "restricted" | "proposal">,
): string {
  return JSON.stringify({
    v: AI_MESSAGE_VERSION,
    title: answer.title,
    body: answer.body,
    rows: answer.rows,
    footnote: answer.footnote,
    restricted: answer.restricted,
    proposal: answer.proposal ?? null,
  });
}
