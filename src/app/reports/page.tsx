import type { Metadata } from "next";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { ModulePlanned } from "@/components/module-planned";
import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Reports",
};

/**
 * Reports section shell.
 *
 * Report access is Owner/Manager only in the approved permission matrix
 * (FR-047, Table 1.1); Cashier and Inventory Staff see the in-app restriction
 * message. No aggregate query runs on this page.
 */
export default async function ReportsPage() {
  const account = await requireAccount();

  return (
    <AppShell title="Reports" subtitle="Inventory, sales and stock movement reports.">
      {can(account.role, "report.view") ? (
        <ModulePlanned
          title="Reports"
          description="Low-stock, inventory, daily-sales, stock-movement and top-selling reports are scheduled for Phase 2. No figures are shown because none have been calculated."
        />
      ) : (
        <AccessRestricted role={account.role} section="Reports" />
      )}
    </AppShell>
  );
}
