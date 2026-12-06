import type { Metadata } from "next";
import Link from "next/link";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { MovementHistory } from "@/components/inventory/movement-history";
import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { listMovements } from "@/lib/inventory/movements";

export const metadata: Metadata = {
  title: "Stock Movement History",
};

/**
 * M3 — global stock movement history (read-only).
 *
 * Every active account may read movement history under
 * `stock_movement_select_active_account`, so this page is gated on
 * `product.view` like M1. There is no recording form: the write workflow is
 * pending unresolved design decisions (U-1…U-5) and M2 migration landing.
 */
export default async function MovementsPage() {
  const account = await requireAccount();

  if (!can(account.role, "product.view")) {
    return (
      <AppShell title="Stock Movement History" subtitle="Stock movements.">
        <AccessRestricted role={account.role} section="Inventory" />
      </AppShell>
    );
  }

  const result = await listMovements();

  return (
    <AppShell title="Stock Movement History" subtitle="Recorded stock movements, newest first.">
      <Link
        href="/inventory"
        className="mb-4 inline-flex min-h-[44px] items-center text-sm font-medium text-brand"
      >
        Back to Inventory
      </Link>

      {result.status === "error" ? (
        <section className="rounded-xl border border-line bg-surface p-4">
          <h2 className="text-base font-semibold leading-6 text-ink">History unavailable</h2>
          <p className="mt-2 text-sm leading-relaxed text-body">
            The movement history could not be loaded. Check the connection and try again.
          </p>
          <Link
            href="/inventory/movements"
            className="mt-4 inline-flex min-h-[54px] w-full items-center justify-center rounded-xl border border-brand bg-surface px-4 text-base font-semibold text-brand"
          >
            Try again
          </Link>
        </section>
      ) : (
        <MovementHistory movements={result.movements} />
      )}
    </AppShell>
  );
}
