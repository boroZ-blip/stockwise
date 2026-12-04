import type { Metadata } from "next";

import { AppShell } from "@/components/app-shell";
import { iconFor } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { navigationFor } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Dashboard",
};

const ROLE_SCOPE: Record<string, string> = {
  Owner: "Full access to every module, including approvals, user management and the audit log.",
  Manager: "Full access to administrative and sensitive functions, including approvals.",
  Cashier: "Point of sale, sales recording and the product information needed to serve customers.",
  "Inventory Staff": "Product records, stock movements and stock counting. Price and cost changes need Owner or Manager authorization.",
};

export default async function DashboardPage() {
  const account = await requireAccount();
  const modules = navigationFor(account.role);

  return (
    <AppShell
      account={account}
      title={`Good to see you, ${account.fullName.split(" ")[0]}`}
      subtitle="Stockwise Phase 1 foundation. Business modules are not built yet."
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Card title="Your access" description={`Signed in as ${account.email}`}>
          <div className="flex flex-col gap-2">
            <Badge tone="brand">{account.role}</Badge>
            <p className="text-sm text-muted">{ROLE_SCOPE[account.role]}</p>
          </div>
        </Card>

        <Card title="Modules available to your role" description="Everything below ships in later phases.">
          {modules.length === 0 ? (
            <EmptyState
              title="No modules assigned"
              description="This account has no module permissions yet. Ask the Owner to review the assigned role."
            />
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {modules.map((item) => {
                const Icon = iconFor(item.href);
                return (
                  <li key={item.href} className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span className="mt-0.5 text-brand">
                      <Icon />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-ink">{item.label}</span>
                      <span className="block text-xs text-muted">{item.description}</span>
                    </span>
                    <Badge tone="warning">Phase 2+</Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-3 grid gap-3">
        <Card title="Inventory" description="Read directly from the Stockwise database — nothing recorded yet.">
          <EmptyState
            title="No products recorded"
            description="Products, stock movements, counts and low-stock levels will appear here once Phase 2 module work is approved. No placeholder figures are shown."
          />
        </Card>

        <Card title="Sales" description="Point of sale, payments and receipts.">
          <EmptyState
            title="No sales recorded"
            description="The POS workflow, payments and receipts are implemented in a later phase. Phase 1 deliberately ships no synthetic sales data."
          />
        </Card>
      </div>
    </AppShell>
  );
}
