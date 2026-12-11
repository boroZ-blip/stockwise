import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { AiChat, type ChatMessage } from "@/components/ai/ai-chat";
import { restoreConversation } from "@/app/ai/actions";
import { AlertIcon } from "@/components/figma-icons";
import { BackLink } from "@/components/ui/back-link";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkButton } from "@/components/ui/link-button";
import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { getConversation } from "@/lib/ai/conversations";
import { parseStoredProposal } from "@/lib/ai/proposal";
import { isAiProviderConfigured } from "@/lib/ai/provider";

export const metadata: Metadata = {
  title: "Stockwise AI",
};

/** Parse the stored assistant envelope; anything else renders as plain text. */
function toChatMessage(row: { messageId: string; senderType: string; content: string }): ChatMessage | null {
  const id = row.messageId;
  if (row.senderType === "user") {
    return { id, role: "user", text: row.content };
  }
  if (row.senderType !== "assistant") return null;

  try {
    const parsed = JSON.parse(row.content) as {
      title?: unknown;
      body?: unknown;
      rows?: unknown;
      footnote?: unknown;
      restricted?: unknown;
      proposal?: unknown;
    };
    if (typeof parsed.body !== "string") return { id, role: "assistant", text: row.content };
    const rows = Array.isArray(parsed.rows)
      ? parsed.rows
          .filter(
            (r): r is { label: string; value: string; tone?: "warning" } =>
              typeof r === "object" &&
              r !== null &&
              typeof (r as { label?: unknown }).label === "string" &&
              typeof (r as { value?: unknown }).value === "string",
          )
          .map((r) => ({
            label: r.label,
            value: r.value,
            tone: r.tone === "warning" ? ("warning" as const) : undefined,
          }))
      : [];
    return {
      id,
      role: "assistant",
      title: typeof parsed.title === "string" ? parsed.title : null,
      body: parsed.body,
      rows,
      footnote: typeof parsed.footnote === "string" ? parsed.footnote : null,
      restricted: parsed.restricted === true,
      proposal: parseStoredProposal(parsed.proposal),
    };
  } catch {
    return { id, role: "assistant", text: row.content };
  }
}

/**
 * Stockwise AI — one conversation (Phase 5, D5-1).
 *
 * Wave 5C: every branch renders inside `AppShell`, so the conversation, the
 * trashed state, the error state and the restriction all keep the `<main>`
 * landmark, the skip link and the five-tab navigation.
 *
 * The conversation is resolved through the owner-scoped `get_chat_conversation`
 * RPC: an id belonging to another account resolves to NULL and renders as
 * not-found, so ids cannot be probed. A trashed conversation is shown read-only
 * with its remaining retention and a Restore action.
 */
export default async function AiConversationPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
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

  const shell = (children: ReactNode) => (
    <AppShell title="Stockwise AI" subtitle="Inventory assistant · AI" action={action}>
      {children}
    </AppShell>
  );

  if (!can(account.role, "ai.chat.use")) {
    return shell(<AccessRestricted role={account.role} section="Stockwise AI" />);
  }

  const { sessionId } = await params;
  const result = await getConversation(sessionId);

  if (result.status === "not-found") notFound();

  if (result.status === "error") {
    return shell(
      <>
        <BackLink href="/ai" label="Conversations" className="mb-3" />
        <EmptyState
          icon={AlertIcon}
          title="Conversation unavailable"
          description="This conversation could not be loaded. Check the connection and try again."
          action={
            <LinkButton href="/ai" variant="secondary" height="compact">
              All conversations
            </LinkButton>
          }
        />
      </>,
    );
  }

  const conversation = result.conversation;

  if (conversation.trashed) {
    const days = conversation.daysRemaining ?? 0;
    return shell(
      <>
        <BackLink href="/ai" label="Conversations" className="mb-3" />
        <section className="rounded-xl border border-line bg-surface p-4">
          <h2 className="text-base font-semibold leading-6 text-ink">{conversation.title}</h2>
          <p className="mt-2 text-sm leading-relaxed text-body">
            This conversation is in trash.{" "}
            {conversation.restorable
              ? `It can be restored for ${days} more day${days === 1 ? "" : "s"}.`
              : "Its 30-day retention period has passed, so it can no longer be restored."}
          </p>
          {conversation.restorable ? (
            <form action={restoreConversation} className="mt-4">
              <input type="hidden" name="sessionId" value={conversation.sessionId} />
              <button
                type="submit"
                className="min-h-[48px] w-full rounded-xl bg-brand px-4 text-base font-semibold text-white"
              >
                Restore conversation
              </button>
            </form>
          ) : null}
          <Link
            href="/ai"
            className="mt-3 inline-flex min-h-[44px] items-center text-sm font-medium text-brand"
          >
            All conversations
          </Link>
        </section>
      </>,
    );
  }

  const messages = conversation.messages
    .map((row) => toChatMessage(row))
    .filter((m): m is ChatMessage => m !== null);

  const firstName = account.fullName.split(/\s+/)[0] || account.fullName;
  const greeting =
    account.role === "Cashier"
      ? `Good morning, ${firstName}. I can help with sales and stock tasks available to your Cashier role.`
      : account.role === "Inventory Staff"
        ? `Good morning, ${firstName}. I can help with stock levels and inventory tasks available to your Inventory Staff role.`
        : `Good morning, ${firstName}. I can check stock, summarise sales, and explain recorded business data.`;

  return shell(
    <AiChat
      role={account.role}
      greeting={greeting}
      messages={messages}
      aiConfigured={isAiProviderConfigured()}
      sessionId={conversation.sessionId}
      title={conversation.title}
    />,
  );
}
