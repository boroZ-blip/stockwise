import type { Metadata } from "next";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { ModulePlanned } from "@/components/module-planned";
import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Point of Sale",
};

/**
 * POS section shell.
 *
 * The sale workflow is Phase 2 work and is not implemented here. The visible tab
 * is not a grant: `sale.record` is checked on the server, and the sale tables are
 * protected by RLS independently.
 */
export default async function PosPage() {
  const account = await requireAccount();

  return (
    <AppShell title="Point of Sale" subtitle="Search products and take a payment.">
      {can(account.role, "sale.record") ? (
        <ModulePlanned
          title="Point of sale"
          description="Searching products, building a cart, taking payment and issuing receipts are scheduled for Phase 2. No sale can be recorded from this screen."
        />
      ) : (
        <AccessRestricted role={account.role} section="Point of Sale" />
      )}
    </AppShell>
  );
}
