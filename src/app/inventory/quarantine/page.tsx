import type { Metadata } from "next";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { AlertBanner } from "@/components/ui/alert-banner";
import { BackLink } from "@/components/ui/back-link";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkButton } from "@/components/ui/link-button";
import { PackageIcon } from "@/components/figma-icons";
import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { parseQuarantineLines } from "@/lib/reversals/quarantine";
import { createClient } from "@/lib/supabase/server";

import { QuarantineClient } from "./client";

export const metadata: Metadata = {
  title: "Quarantined Stock",
};

/**
 * Phase 3.1 quarantine release screen (FR-072).
 * Owner/Manager only (`return.refund.record`), matching `release_quarantine`.
 * The RPC does the write; this screen only lists lines and submits.
 */
export default async function QuarantinePage({
  searchParams,
}: {
  searchParams?: Promise<{ released?: string }>;
}) {
  const account = await requireAccount();
  const params = searchParams ? await searchParams : {};

  if (!can(account.role, "return.refund.record")) {
    return (
      <AppShell title="Quarantined Stock" subtitle="Returned units awaiting a decision.">
        <AccessRestricted role={account.role} section="Inventory" />
      </AppShell>
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_quarantined_lines");
  const lines = error ? null : parseQuarantineLines(data);

  return (
    <AppShell title="Quarantined Stock" subtitle="Returned units held from sale. Release them to sellable stock or write them off.">
      <BackLink href="/inventory" label="Inventory" className="mb-4" />
      <section className="space-y-4">
        {params.released === "1" ? (
          <AlertBanner tone="success" message="Release recorded. The quantities below are refreshed." />
        ) : null}
        <p className="text-sm text-body">
          Quarantined units are on-hand but never sellable. Releasing to sellable keeps the
          on-hand total and moves the quantity back to sellable. Writeoff removes them from
          on-hand. The release applies to the full line quantity shown.
        </p>
        {error || lines === null ? (
          <EmptyState
            icon={PackageIcon}
            title="Quarantine list unavailable"
            description="The list could not be loaded. Check the connection and try again."
            action={<LinkButton href="/inventory/quarantine" variant="secondary" height="compact">Try again</LinkButton>}
          />
        ) : (
          <QuarantineClient lines={lines} />
        )}
      </section>
    </AppShell>
  );
}
