import type { Metadata } from "next";
import Link from "next/link";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { MovementHistory } from "@/components/inventory/movement-history";
import { BackLink } from "@/components/ui/back-link";
import { can, canReadInventoryHistory } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { listMovements } from "@/lib/inventory/movements";

export const metadata: Metadata = {
  title: "Adjustment History",
};

/**
 * Adjustment history.
 *
 * Shows every `adjustment` stock movement newest-first. Phase 1 (M-3): the
 * underlying `list_stock_movements()` RPC is restricted to Owner, Manager and
 * Inventory Staff, so a Cashier sees the in-app restriction message (the
 * database denies the read regardless). The authoritative authorization
 * status for each approved adjustment also appears in the audit trail
 * (Owner/Manager) and on the count's I08 screen.
 */
export default async function AdjustmentsPage() {
  const account = await requireAccount();

  if (!can(account.role, "product.view") || !canReadInventoryHistory(account.role)) {
    return (
      <AppShell title="Adjustment History" subtitle="Inventory adjustments." width="wide">
        <AccessRestricted role={account.role} section="Adjustment history" />
      </AppShell>
    );
  }

  const result = await listMovements(200);
  const adjustments =
    result.status === "ok"
      ? result.movements.filter((movement) => movement.movementType === "adjustment")
      : null;

  return (
    <AppShell title="Adjustment History" subtitle="Approved inventory adjustments." width="wide">
      <BackLink href="/inventory/count" label="Inventory Count" className="mb-4" />

      {adjustments === null ? (
        <section className="rounded-xl border border-line bg-surface p-4">
          <h2 className="text-base font-semibold leading-6 text-ink">History unavailable</h2>
          <p className="mt-2 text-sm leading-relaxed text-body">
            The adjustment history could not be loaded. Check the connection and try again.
          </p>
          <Link
            href="/inventory/adjustments"
            className="mt-4 inline-flex min-h-[54px] w-full items-center justify-center rounded-xl border border-brand bg-surface px-4 text-base font-semibold text-brand"
          >
            Try again
          </Link>
        </section>
      ) : adjustments.length === 0 ? (
        <section className="rounded-xl border border-line bg-surface p-4">
          <h2 className="text-base font-semibold leading-6 text-ink">No adjustments applied</h2>
          <p className="mt-2 text-sm leading-relaxed text-body">
            No inventory adjustments have been approved yet. Approved adjustments will
            appear here with their authorization trail.
          </p>
        </section>
      ) : (
        <MovementHistory movements={adjustments} />
      )}
    </AppShell>
  );
}
