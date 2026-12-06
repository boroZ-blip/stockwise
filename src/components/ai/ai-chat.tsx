"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import type { ChatActionState } from "@/app/ai/actions";
import { sendAiMessage } from "@/app/ai/actions";

/**
 * Stockwise AI conversation surface.
 *
 * Structure follows the approved frames: `AI / Top Bar` (avatar, identity, role
 * chip), `AI / Conversation` (scrolling messages, result cards, restricted
 * cards), `AI / Composer` (suggestion chips, input, send). The frame has no
 * bottom navigation, so this screen renders its own full-height column.
 *
 * The greeting and every card come from the server; this component only
 * collects input and shows pending/error states.
 */

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  text?: string;
  title?: string | null;
  body?: string;
  rows?: { label: string; value: string; tone?: "warning" }[];
  footnote?: string | null;
  restricted?: boolean;
};

const SUGGESTIONS: Record<string, string[]> = {
  Owner: ["Low stock", "Today's sales", "Reorder suggestions"],
  Manager: ["Low stock", "Today's sales", "Unusual activity"],
  Cashier: ["Low stock", "My sales today", "How do I record a sale?"],
  "Inventory Staff": ["Low stock", "Inventory summary", "Unusual activity"],
};

export function AiChat({
  role,
  greeting,
  messages,
  aiConfigured,
}: {
  role: string;
  greeting: string;
  messages: ChatMessage[];
  aiConfigured: boolean;
}) {
  const [state, formAction, isPending] = useActionState(sendAiMessage, {
    status: "idle",
  } satisfies ChatActionState);

  const [draft, setDraft] = useState("");
  // Echo of the question being sent, tied to the message count it was sent at:
  // once the refreshed history arrives (length changes) the echo disappears.
  const [echo, setEcho] = useState<{ text: string; forCount: number } | null>(null);

  const showEcho = echo !== null && echo.forCount === messages.length;
  const suggestions = SUGGESTIONS[role] ?? ["Low stock"];

  return (
    <div className="h-dvh bg-shell">
      <div className="mx-auto flex h-full w-full max-w-[390px] flex-col overflow-hidden bg-shell sm:border-x sm:border-line">
        {/* AI / Top Bar */}
        <header className="flex shrink-0 items-center gap-3 border-b border-line bg-surface px-4 py-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand text-base font-bold text-white">
            AI
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-lg font-bold leading-6 text-ink">Stockwise AI</p>
            <p className="text-sm leading-5 text-body">Inventory assistant · AI</p>
          </div>
          <span className="inline-flex shrink-0 items-center rounded-full bg-chip px-3 py-1 text-xs font-medium text-body">
            {role}
          </span>
        </header>

        {/* AI / Conversation */}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          <Bubble>
            <p className="text-sm font-semibold text-brand">Stockwise AI</p>
            <p className="mt-1 text-base leading-6 text-ink">{greeting}</p>
          </Bubble>

          {!aiConfigured ? (
            <p className="mt-3 rounded-xl border border-line bg-surface px-4 py-3 text-xs leading-5 text-muted">
              Answers are generated on the server from your permitted Stockwise records. No AI
              language model is configured, so summaries use the built-in wording.
            </p>
          ) : null}

          <div className="mt-3 space-y-3">
            {messages.map((message) =>
              message.role === "user" ? (
                <div key={message.id} className="flex justify-end">
                  <p className="max-w-[300px] rounded-2xl rounded-br-md bg-brand px-4 py-3 text-base leading-6 text-white">
                    {message.text}
                  </p>
                </div>
              ) : (
                <Bubble key={message.id}>
                  {message.title ? (
                    <p
                      className={[
                        "text-base font-semibold leading-6",
                        message.restricted ? "text-ink" : "text-ink",
                      ].join(" ")}
                    >
                      {message.title}
                    </p>
                  ) : null}
                  <p className="mt-1 whitespace-pre-line text-base leading-6 text-ink">
                    {message.body ?? message.text}
                  </p>

                  {message.rows && message.rows.length > 0 ? (
                    <ul className="mt-3 divide-y divide-line">
                      {message.rows.map((row) => (
                        <li key={`${row.label}-${row.value}`} className="flex items-start justify-between gap-3 py-2">
                          <span className="min-w-0 text-base leading-6 text-body">{row.label}</span>
                          <span
                            className={[
                              "shrink-0 text-right text-base leading-6",
                              row.tone === "warning" ? "font-medium text-warning" : "text-body",
                            ].join(" ")}
                          >
                            {row.value}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  {message.footnote ? (
                    <p className="mt-3 border-t border-line pt-2 text-sm leading-5 text-muted">
                      {message.footnote}
                    </p>
                  ) : null}
                </Bubble>
              ),
            )}

            {showEcho ? (
              <div className="flex justify-end">
                <p className="max-w-[300px] rounded-2xl rounded-br-md bg-brand px-4 py-3 text-base leading-6 text-white">
                  {echo.text}
                </p>
              </div>
            ) : null}

            {isPending ? (
              <Bubble>
                <p className="flex items-center gap-2 text-sm leading-5 text-body">
                  <span className="inline-flex gap-1" aria-hidden="true">
                    <span className="size-1.5 rounded-full bg-muted" />
                    <span className="size-1.5 rounded-full bg-muted" />
                    <span className="size-1.5 rounded-full bg-muted" />
                  </span>
                  Stockwise AI is checking your records…
                </p>
              </Bubble>
            ) : null}
          </div>
        </div>

        {/* AI / Composer */}
        <form
          action={formAction}
          onSubmit={() => setEcho({ text: draft.trim(), forCount: messages.length })}
          className="shrink-0 border-t border-line bg-surface px-4 py-3"
        >
          <div className="flex flex-wrap gap-2">
            {suggestions.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => setDraft(suggestion)}
                className="rounded-full bg-chip px-3 py-1.5 text-sm font-medium text-body"
              >
                {suggestion}
              </button>
            ))}
          </div>

          {state.status === "error" && state.message ? (
            <p role="alert" className="mt-2 text-sm text-danger">
              {state.message}
            </p>
          ) : null}

          <div className="mt-2 flex items-end gap-2">
            <label htmlFor="ai-message" className="sr-only">
              Ask about stock or sales
            </label>
            <input
              id="ai-message"
              name="message"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Ask about stock or sales…"
              maxLength={600}
              autoComplete="off"
              className="min-h-[48px] min-w-0 flex-1 rounded-xl border border-line bg-shell px-3 text-base text-ink"
            />
            <button
              type="submit"
              disabled={isPending || draft.trim() === ""}
              className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand text-white disabled:opacity-50"
              aria-label="Send message"
            >
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="size-5">
                <path d="M12 19V5M12 5l-6 6M12 5l6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </div>

          <Link href="/more" className="mt-2 inline-flex min-h-[32px] items-center text-sm font-medium text-brand">
            Back to More
          </Link>
        </form>
      </div>
    </div>
  );
}

function Bubble({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-2xl rounded-tl-md border border-line bg-surface px-4 py-3">{children}</div>
  );
}
