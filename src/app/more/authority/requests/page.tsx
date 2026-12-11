import type { Metadata } from "next";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { AlertBanner } from "@/components/ui/alert-banner";
import { BackLink } from "@/components/ui/back-link";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkButton } from "@/components/ui/link-button";
import { InboxIcon } from "@/components/ui/section-icons";
import { requireAccount } from "@/lib/auth/session";
import { parsePendingRequests } from "@/lib/reversals/requests";
import { createClient } from "@/lib/supabase/server";

import { RequestsClient } from "./client";

export const metadata: Metadata = {
  title: "Reversal Requests",
};

/**
 * Phase 3.1 delegated reversal requests (FR-070).
 * `list_pending_reversals` scopes rows server-side: Owner/Manager see all
 * pending, staff see only their own. Approve/reject go through the existing
 * `approve_reversal` / `reject_reversal` RPCs (Owner/Manager only). Delegated
 * staff cannot approve their own request.
 */
export default async function RequestsPage({
  searchParams,
}: {
  searchParams?: Promise<{ requested?: string; approved?: string; rejected?: string }>;
}) {
  const account = await requireAccount();
  const isApprover = account.role === "Owner" || account.role === "Manager";
  const params = searchParams ? await searchParams : {};
  const notice =
    params.requested === "1"
      ? { tone: "info" as const, message: "Approval requested. An Owner or Manager must approve it before it takes effect." }
      : params.approved === "1"
        ? { tone: "success" as const, message: "Request approved and recorded." }
        : params.rejected === "1"
          ? { tone: "success" as const, message: "Request rejected. Nothing was recorded." }
          : null;

  // Staff without any reversal scope still see this page to read their own
  // status, but the RPC returns only their own rows. No role is blocked here
  // beyond what the RPC enforces; the page explains why an action is unavailable.
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_pending_reversals", {
    p_include_decided: account.role === "Owner",
  });

  if (error) {
    return (
      <AppShell title="Reversal Requests" subtitle="Pending approvals for controlled reversals.">
        <AccessRestricted role={account.role} section="More" />
      </AppShell>
    );
  }

  const requests = parsePendingRequests(data);
  if (requests === null) {
    return (
      <AppShell title="Reversal Requests" subtitle="Pending approvals for controlled reversals.">
        <EmptyState
          icon={InboxIcon}
          title="Requests unavailable"
          description="The list could not be loaded. Check the connection and try again."
          action={
            <LinkButton href="/more/authority/requests" variant="secondary" height="compact">
              Try again
            </LinkButton>
          }
        />
      </AppShell>
    );
  }

  return (
    <AppShell title="Reversal Requests" subtitle="Pending approvals for controlled reversals.">
      <BackLink href="/more/authority" label="Delegated Authority" className="mb-4" />
      {notice ? (
        <AlertBanner
          className="mb-4"
          key={notice.message}
          tone={notice.tone}
          message={notice.message}
        />
      ) : null}
      <RequestsClient requests={requests} isApprover={isApprover} viewerUserId={account.userId} />
    </AppShell>
  );
}
