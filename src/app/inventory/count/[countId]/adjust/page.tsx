import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { AdjustForm } from "@/components/inventory/adjust-form";
import { BackLink } from "@/components/ui/back-link";
import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { getCountDetail, listAdjustmentRequests } from "@/lib/inventory/count-queries";

export const metadata: Metadata = {
  title: "Inventory Adjustment",
};

/**
 * I08 — Inventory Adjustment (FR-018, FR-038, FR-042; BR-05, BR-11).
 *
 * Request gate: `stock.count`. Approve gate: `inventory.adjust`
 * (Owner/Manager only). The RPC applies the corrected D7 reconciliation
 * atomically.
 */
export default async function CountAdjustPage({
  params,
}: {
  params: Promise<{ countId: string }>;
}) {
  const account = await requireAccount();

  if (!can(account.role, "stock.count")) {
    return (
      <AppShell title="Inventory Adjustment" subtitle="Adjustment authorization.">
        <AccessRestricted role={account.role} section="Inventory" />
      </AppShell>
    );
  }

  const { countId } = await params;
  if (!/^\d{1,18}$/.test(countId)) notFound();

  const [detailResult, requestsResult] = await Promise.all([
    getCountDetail(countId),
    listAdjustmentRequests(),
  ]);
  if (detailResult.status === "not-found") notFound();

  return (
    <AppShell title="Inventory Adjustment" subtitle="Request and approve adjustments.">
      <BackLink href={`/inventory/count/${countId}`} label={`Count ${countId}`} className="mb-4" />

      {detailResult.status === "error" || requestsResult.status === "error" ? (
        <section className="rounded-xl border border-line bg-surface p-4">
          <h2 className="text-base font-semibold leading-6 text-ink">Adjustment unavailable</h2>
          <p className="mt-2 text-sm leading-relaxed text-body">
            This count could not be loaded. Check the connection and try again.
          </p>
          <Link
            href={`/inventory/count/${countId}`}
            className="mt-4 inline-flex min-h-[54px] w-full items-center justify-center rounded-xl border border-brand bg-surface px-4 text-base font-semibold text-brand"
          >
            Try again
          </Link>
        </section>
      ) : (
        <AdjustForm
          countId={countId}
          lines={detailResult.count.lines}
          requests={requestsResult.requests.filter((r) => r.countId === countId)}
          canRequest={can(account.role, "stock.count")}
          canApprove={can(account.role, "inventory.adjust")}
        />
      )}
    </AppShell>
  );
}
