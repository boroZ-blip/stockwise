import type { Metadata } from "next";
import Link from "next/link";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { ChecklistIcon } from "@/components/figma-icons";
import { CountForm } from "@/components/inventory/count-form";
import { BackLink } from "@/components/ui/back-link";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionHeading } from "@/components/ui/section-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { listInventoryCounts } from "@/lib/inventory/count-queries";
import { listProducts } from "@/lib/inventory/queries";
import { todayIsoDate } from "@/lib/inventory/receiving";

export const metadata: Metadata = {
  title: "Inventory Count",
};

/**
 * I06 — Inventory Count.
 *
 * Gate: `stock.count` (Owner, Manager, Inventory Staff; FR-033). One session
 * covers all selected products (D5). The server snapshots each product under
 * row locks via the `record_inventory_count` RPC; nothing writes quantities
 * directly.
 */
export default async function CountPage() {
  const account = await requireAccount();

  if (!can(account.role, "stock.count")) {
    return (
      <AppShell title="Inventory Count" subtitle="Physical stock counts." width="wide">
        <AccessRestricted role={account.role} section="Inventory" />
      </AppShell>
    );
  }

  const [productsResult, countsResult] = await Promise.all([
    listProducts(),
    listInventoryCounts(),
  ]);
  const products = productsResult.status === "ok" ? productsResult.products : [];

  return (
    <AppShell title="Inventory Count" subtitle="Record a physical count session." width="wide">
      <BackLink href="/inventory" label="Inventory" className="mb-4" />
      <CountForm
        products={products}
        productsError={productsResult.status === "error"}
        initialDate={todayIsoDate()}
      />

      <section aria-labelledby="recent-counts-heading" className="mt-6">
        <SectionHeading id="recent-counts-heading">Recent Counts</SectionHeading>
        {countsResult.status === "error" ? (
          <AlertBanner
            className="mt-3"
            tone="error"
            message="Count history could not be loaded. Check the connection and try again."
          />
        ) : countsResult.counts.length === 0 ? (
          <EmptyState
            className="mt-3"
            level={3}
            icon={ChecklistIcon}
            title="No inventory counts yet"
            description="No inventory counts have been recorded yet. A recorded count appears here with its lines."
          />
        ) : (
          <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface px-4">
            {countsResult.counts.map((count) => (
              <li key={count.countId} className="py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    {/* Wave 5C (A-01): both links were 20 px tall. The text keeps
                        its size; the target grows to the 44 px minimum. */}
                    <Link
                      href={`/inventory/count/${count.countId}`}
                      className="inline-flex min-h-[44px] items-center text-base font-semibold leading-5 text-brand"
                    >
                      Count {count.countId}
                    </Link>
                    <p className="text-sm leading-5 text-body">
                      {count.countDate} • {count.lines} product
                      {count.lines === 1 ? "" : "s"} counted
                    </p>
                  </div>
                  <Link
                    href={`/inventory/count/${count.countId}/adjust`}
                    className="inline-flex min-h-[44px] shrink-0 items-center text-sm font-medium text-brand"
                  >
                    Adjust
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Link
        href="/inventory/adjustments"
        className="mt-4 inline-flex min-h-[44px] items-center text-sm font-medium text-brand"
      >
        View adjustment history
      </Link>
    </AppShell>
  );
}
