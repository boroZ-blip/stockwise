import type { Metadata } from "next";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { ModulePlanned } from "@/components/module-planned";
import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Inventory",
};

/**
 * Inventory section shell.
 *
 * Phase 1.5 aligns the navigation and shell only; the inventory module itself is
 * Phase 2 work. The page is gated on the server with the approved `product.view`
 * permission and no table is read, so nothing here exposes business data.
 */
export default async function InventoryPage() {
  const account = await requireAccount();

  return (
    <AppShell title="Inventory" subtitle="Products, stock levels and movements.">
      {can(account.role, "product.view") ? (
        <ModulePlanned
          title="Inventory management"
          description="Product records, stock movements and stock counts are not built yet. This section is scheduled for Phase 2, so no product data or placeholder records are shown."
        />
      ) : (
        <AccessRestricted role={account.role} section="Inventory" />
      )}
    </AppShell>
  );
}
