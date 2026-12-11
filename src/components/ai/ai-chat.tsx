"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import type { ChatActionState } from "@/app/ai/actions";
import { sendAiMessage, trashConversation } from "@/app/ai/actions";
import { BackLink } from "@/components/ui/back-link";
import { InfoIcon } from "@/components/ui/section-icons";
import { formatPeso } from "@/lib/inventory/model";
import {
  PROPOSAL_CART_PARAM,
  encodeProposalCart,
  type ProposalLine,
  type SaleProposal,
} from "@/lib/ai/proposal";

/**
 * Stockwise AI conversation surface.
 *
 * Wave 5C: the page now renders inside `AppShell`, so the screen has the same
 * `<main>` landmark, skip link, 24 px title, five-tab navigation and desktop
 * width as every other screen. This component therefore draws the content only:
 *
 *  - `AI / Top Bar` identity (tile, conversation title, Trash);
 *  - `AI / Conversation` (messages, result cards, restricted cards), which
 *    scrolls in the shell's own scroll container;
 *  - `AI / Composer` (suggestion chips, input, send), pinned to the bottom of
 *    that container so it sits directly above the navigation and never covers
 *    the last message.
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
  /** Phase 4: transient proposed sale prepared by the assistant. */
  proposal?: SaleProposal | null;
};

const SUGGESTIONS: Record<string, string[]> = {
  Owner: ["Low stock", "Today's sales", "Prepare a sale"],
  Manager: ["Low stock", "Today's sales", "Prepare a sale"],
  Cashier: ["Low stock", "My sales today", "Prepare a sale"],
  "Inventory Staff": ["Low stock", "Inventory summary", "Unusual activity"],
};

export function AiChat({
  role,
  greeting,
  messages,
  aiConfigured,
  sessionId,
  title,
}: {
  role: string;
  greeting: string;
  messages: ChatMessage[];
  aiConfigured: boolean;
  /** Phase 5: the conversation these messages belong to. */
  sessionId: string;
  title: string;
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
    <div>
      <BackLink href="/ai" label="Conversations" className="mb-2" />

      {/* AI / Top Bar — the conversation's own identity, with its Trash action. */}
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand text-base font-bold text-white"
        >
          AI
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold leading-6 text-ink">{title}</h2>
          <p className="text-sm leading-5 text-body">Inventory assistant · AI</p>
        </div>
        <form action={trashConversation} className="shrink-0">
          <input type="hidden" name="sessionId" value={sessionId} />
          <button
            type="submit"
            className="inline-flex min-h-[44px] items-center rounded-full border border-line px-3 text-xs font-medium text-body"
          >
            Trash
          </button>
        </form>
      </div>

      {/* AI / Conversation — scrolls with the shell's own scroll container. */}
      <div className="mt-3 space-y-3">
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

                  {message.proposal ? (
                    <ProposalCard proposal={message.proposal} sessionId={sessionId} />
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

      {/* AI / Composer — pinned to the bottom of the shell's scroll container, so
          it always sits above the navigation and never covers the last message. */}
      <form
        action={formAction}
        onSubmit={() => setEcho({ text: draft.trim(), forCount: messages.length })}
        className="sticky bottom-0 z-10 -mx-4 mt-4 border-t border-line bg-surface px-4 pb-3 pt-3"
      >
          <input type="hidden" name="sessionId" value={sessionId} />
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
              className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand text-white transition-colors disabled:cursor-not-allowed disabled:bg-chip disabled:text-muted"
              aria-label="Send message"
            >
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="size-5">
                <path d="M12 19V5M12 5l-6 6M12 5l6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </form>
    </div>
  );
}

function Bubble({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-2xl rounded-tl-md border border-line bg-surface px-4 py-3">{children}</div>
  );
}

function withLineTotal(line: ProposalLine): ProposalLine {
  return { ...line, lineTotal: Math.round(line.unitPrice * line.quantity * 100) / 100 };
}

/**
 * Phase 4 — human review of a proposed sale.
 *
 * The proposal is transient: editing happens in this browser tab only, and the
 * only forward action is a handoff to the existing POS, which re-checks stock
 * and prices and still requires the cashier to confirm the sale. Rejecting a
 * proposal simply discards the card locally — it never deletes or records
 * anything, and no sale, payment, receipt, or stock movement is created here.
 */
function ProposalCard({ proposal, sessionId }: { proposal: SaleProposal; sessionId: string }) {
  const [lines, setLines] = useState<ProposalLine[]>(() => proposal.lines.map(withLineTotal));
  const [rejected, setRejected] = useState(false);

  if (rejected) {
    return (
      <p className="mt-3 rounded-xl border border-line bg-shell px-3 py-2 text-sm leading-5 text-muted">
        Proposal discarded. Nothing was recorded — ask me again if you need another proposal.
      </p>
    );
  }

  // Issues that editing cannot fix (unknown or ambiguous products, a product
  // with no price) still block the handoff; a stock issue is re-evaluated
  // against the quantities as they are now.
  const structuralIssues = proposal.issues.filter((issue) => issue.kind !== "insufficient-stock");
  const overStock = lines.filter((line) => line.quantity > line.availableQuantity);
  const total = Math.round(lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0) * 100) / 100;
  const canProceed = structuralIssues.length === 0 && lines.length > 0 && overStock.length === 0;

  const token = encodeProposalCart({
    sessionId,
    lines: lines.map((line) => ({
      productId: line.productId,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
    })),
  });

  function setQuantity(productId: string, quantity: number) {
    if (!Number.isInteger(quantity) || quantity <= 0) return;
    setLines((current) =>
      current.map((line) =>
        line.productId === productId ? withLineTotal({ ...line, quantity }) : line,
      ),
    );
  }

  return (
    <section
      aria-label="Proposed sale"
      className="mt-3 overflow-hidden rounded-xl border border-line bg-shell p-3 pt-0"
    >
      {/*
        A proposal is not a record (SW-UIX-35). The strip uses the approved
        info tint and says exactly what the card is, so a simulated sale can
        never be mistaken for one that has been written.
      */}
      <div className="-mx-3 mb-2 flex items-center gap-2 border-b border-line bg-info-soft px-3 py-2">
        <InfoIcon className="size-4 shrink-0 text-info" />
        <p className="text-xs font-semibold leading-4 text-info">Proposed — not recorded</p>
      </div>

      <p className="text-sm font-semibold leading-5 text-ink">Proposed sale</p>

      {lines.length > 0 ? (
        <ul className="mt-2 divide-y divide-line">
          {lines.map((line) => {
            const short = line.quantity > line.availableQuantity;
            return (
              <li key={line.productId} className="py-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium leading-5 text-ink">{line.productName}</p>
                    <p className="text-xs leading-4 text-muted">
                      {line.variant} · {formatPeso(line.unitPrice)} each · {line.availableQuantity} sellable
                    </p>
                  </div>
                  <p className="shrink-0 text-sm font-semibold leading-5 text-ink">
                    {formatPeso(line.lineTotal)}
                  </p>
                </div>

                <div className="mt-2 flex items-center gap-2">
                  <button
                    type="button"
                    aria-label={`Fewer ${line.productName}`}
                    onClick={() => setQuantity(line.productId, line.quantity - 1)}
                    disabled={line.quantity <= 1}
                    className="size-11 rounded-xl border border-line text-base font-semibold text-ink disabled:opacity-40"
                  >
                    −
                  </button>
                  <span className="min-w-8 text-center text-sm font-medium text-ink">
                    {line.quantity}
                  </span>
                  <button
                    type="button"
                    aria-label={`More ${line.productName}`}
                    onClick={() => setQuantity(line.productId, line.quantity + 1)}
                    className="size-11 rounded-xl border border-line text-base font-semibold text-ink"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setLines((current) => current.filter((item) => item.productId !== line.productId))
                    }
                    className="ml-auto text-xs font-medium text-body underline"
                  >
                    Remove
                  </button>
                </div>

                {short ? (
                  <p className="mt-1 text-xs leading-4 text-warning">
                    Only {line.availableQuantity} sellable — reduce the quantity to continue.
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-2 text-sm leading-5 text-body">No items are priced in this proposal yet.</p>
      )}

      {proposal.issues.length > 0 ? (
        <ul className="mt-2 space-y-1 border-t border-line pt-2">
          {proposal.issues.map((issue) => (
            <li key={`${issue.kind}-${issue.message}`} className="text-xs leading-4 text-warning">
              {issue.message}
              {issue.kind === "ambiguous-product" ? (
                <span className="block text-muted">Options: {issue.candidates.join(", ")}</span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mt-2 flex items-baseline justify-between border-t border-line pt-2">
        <p className="text-sm leading-5 text-body">Proposed total</p>
        <p className="text-base font-semibold leading-6 text-ink">{formatPeso(total)}</p>
      </div>

      <p className="mt-1 text-xs leading-4 text-muted">
        Stock and prices are checked again in POS when the sale is confirmed.
      </p>

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => setRejected(true)}
          className="min-h-[44px] flex-1 rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-body"
        >
          Reject
        </button>
        {canProceed ? (
          <Link
            href={`/pos?${PROPOSAL_CART_PARAM}=${token}`}
            className="inline-flex min-h-[44px] flex-[2] items-center justify-center rounded-xl bg-brand px-3 text-sm font-semibold text-white"
          >
            Proceed to POS
          </Link>
        ) : (
          <span
            aria-disabled="true"
            className="inline-flex min-h-[44px] flex-[2] cursor-not-allowed items-center justify-center rounded-xl border border-line bg-chip px-3 text-sm font-semibold text-muted"
          >
            Proceed to POS
          </span>
        )}
      </div>

      {!canProceed ? (
        <p role="alert" className="mt-2 text-xs leading-4 text-danger">
          Blocked — this proposal cannot go to POS until every issue above is fixed. Nothing has
          been recorded.
        </p>
      ) : null}
    </section>
  );
}
