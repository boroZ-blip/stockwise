import type { Metadata } from "next";
import Link from "next/link";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { BackLink } from "@/components/ui/back-link";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkButton } from "@/components/ui/link-button";
import { ChevronRightIcon, InboxIcon, TrashIcon } from "@/components/ui/section-icons";
import { formatDayMonthYearTime } from "@/lib/format-date";
import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { listConversations, type ConversationSummary } from "@/lib/ai/conversations";
import { restoreConversation, startConversation } from "@/app/ai/actions";

export const metadata: Metadata = {
  title: "Stockwise AI",
};

function formatWhen(value: string | null): string {
  if (!value) return "No activity yet";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "No activity yet";
  return formatDayMonthYearTime(value);
}

function retentionLabel(conversation: ConversationSummary): string {
  if (!conversation.restorable) return "Retention period passed";
  const days = conversation.daysRemaining ?? 0;
  if (days <= 1) return "Restorable for less than a day";
  return `Restorable for ${days} more day${days === 1 ? "" : "s"}`;
}

/**
 * Stockwise AI — conversation list (Phase 5, D5-1).
 *
 * Wave 5C: this screen now renders inside `AppShell`, so the AI has the same
 * `<main>` landmark, skip link, 24 px page title, five-tab navigation and
 * desktop width as every other section. The AI identity is kept in the header
 * (the `AI` mark beside the role chip) and in the subtitle, so the feature is
 * still visibly its own place without being a separate shell.
 *
 * Everything comes from the owner-scoped `list_chat_conversations()` RPC, so
 * another account's conversation cannot appear here even if an id is guessed.
 * The assistant stays advisory only: this screen lists conversations and
 * restores them; it writes no business record.
 */
export default async function AiPage() {
  const account = await requireAccount();
  const action = (
    <div className="mt-1 flex shrink-0 items-center gap-2">
      <span
        aria-hidden="true"
        className="flex size-8 items-center justify-center rounded-lg bg-brand text-xs font-bold text-white"
      >
        AI
      </span>
      <span className="inline-flex items-center rounded-full bg-chip px-3 py-1 text-xs font-medium text-body">
        {account.role}
      </span>
    </div>
  );

  if (!can(account.role, "ai.chat.use")) {
    return (
      <AppShell title="Stockwise AI" subtitle="Inventory assistant · AI" action={action}>
        <AccessRestricted role={account.role} section="Stockwise AI" />
      </AppShell>
    );
  }

  const result = await listConversations();
  const active = result.status === "ok" ? result.active : [];
  const trashed = result.status === "ok" ? result.trashed : [];

  return (
    <AppShell title="Stockwise AI" subtitle="Inventory assistant · AI" action={action}>
      <BackLink href="/more" label="More" className="mb-3" />

      <div className="flex items-center gap-2">
        <form action={startConversation} className="flex-1">
          <button
            type="submit"
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-brand px-4 text-sm font-semibold text-white"
          >
            New Chat
          </button>
        </form>
        <a
          href="#trash"
          className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-ink"
        >
          <TrashIcon className="size-4 text-muted" />
          Trash
        </a>
      </div>

      {result.status === "error" ? (
        <EmptyState
          className="mt-4"
          icon={InboxIcon}
          title="Conversations unavailable"
          description="Your conversations could not be loaded. Check the connection and try again."
          action={
            <LinkButton href="/ai" variant="secondary" height="compact">
              Try again
            </LinkButton>
          }
        />
      ) : (
        <>
          <section aria-labelledby="active-heading" className="mt-6">
            <h2 id="active-heading" className="text-lg font-semibold leading-6 text-ink">
              Conversations
            </h2>
            {active.length === 0 ? (
              <EmptyState
                className="mt-3"
                level={3}
                icon={InboxIcon}
                title="No conversations yet"
                description="Start a new chat to ask about stock or sales. Every conversation stays private to your account."
                action={
                  <LinkButton href="/ai" variant="secondary" height="compact">
                    New Chat
                  </LinkButton>
                }
              />
            ) : (
              <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface">
                {active.map((conversation) => (
                  <li key={conversation.sessionId}>
                    <Link
                      href={`/ai/${conversation.sessionId}`}
                      className="flex min-h-[56px] items-center justify-between gap-3 px-4 py-3 transition-colors duration-100 hover:bg-chip/60 active:bg-chip"
                    >
                      <span className="min-w-0">
                        <span className="line-clamp-2 break-words text-base font-semibold leading-5 text-ink">
                          {conversation.title}
                        </span>
                        <span className="mt-0.5 block truncate text-sm leading-5 text-body">
                          {conversation.messageCount} message
                          {conversation.messageCount === 1 ? "" : "s"} ·{" "}
                          {formatWhen(conversation.lastActivityAt ?? conversation.startedAt)}
                        </span>
                      </span>
                      <ChevronRightIcon className="size-5 shrink-0 text-chevron" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section id="trash" aria-labelledby="trash-heading" className="mt-6 scroll-mt-4">
            <h2 id="trash-heading" className="text-lg font-semibold leading-6 text-ink">
              Trash
            </h2>
            {trashed.length === 0 ? (
              <EmptyState
                className="mt-3"
                level={3}
                icon={TrashIcon}
                title="No conversations in trash"
                description="Deleted conversations stay here for 30 days and can be restored in that time."
              />
            ) : (
              <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface px-4">
                {trashed.map((conversation) => (
                  <li key={conversation.sessionId} className="py-3">
                    <p className="line-clamp-2 break-words text-base font-semibold leading-5 text-ink">
                      {conversation.title}
                    </p>
                    <p className="mt-0.5 text-sm leading-5 text-body">
                      Trashed {formatWhen(conversation.deletedAt)} · {retentionLabel(conversation)}
                    </p>
                    {conversation.restorable ? (
                      <form action={restoreConversation} className="mt-2">
                        <input type="hidden" name="sessionId" value={conversation.sessionId} />
                        <button
                          type="submit"
                          className="min-h-[44px] rounded-xl border border-brand bg-surface px-4 text-sm font-semibold text-brand"
                        >
                          Restore
                        </button>
                      </form>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </AppShell>
  );
}
