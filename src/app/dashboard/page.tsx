import type { Metadata } from "next";
import Link from "next/link";
import type { ComponentType, SVGProps } from "react";

import { AppShell } from "@/components/app-shell";
import {
  ChecklistIcon,
  PackageIcon,
  PlusIcon,
  ReceiptIcon,
  WarningIcon,
} from "@/components/figma-icons";
import { can, type Permission } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { formatPeso, formatQuantity } from "@/lib/inventory/model";
import { listProducts } from "@/lib/inventory/queries";
import { listTodaySales, summarizeSales } from "@/lib/reports/queries";

export const metadata: Metadata = {
  title: "Dashboard",
};

type QuickAction = {
  href: string;
  label: string;
  permission: Permission;
  filled: boolean;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
};

/**
 * The three quick actions drawn in D01. Each one is shown only when the signed-in
 * role holds the matching approved permission. "Add Stock" follows the Figma
 * prototype flow (D01 → I05 Stock Movement); "Inventory Count" has no count
 * workflow yet and lands on Inventory, which states what is available.
 */
const QUICK_ACTIONS: readonly QuickAction[] = [
  { href: "/pos", label: "New Sale", permission: "sale.record", filled: true, Icon: PlusIcon },
  { href: "/inventory/movements/new", label: "Add Stock", permission: "stock.record", filled: false, Icon: PlusIcon },
  {
    href: "/inventory",
    label: "Inventory Count",
    permission: "stock.count",
    filled: false,
    Icon: ChecklistIcon,
  },
];

/**
 * D01 — Dashboard (live figures).
 *
 * Attention / Inventory / Today's Sales are computed from the approved read
 * paths: products via `list_products()` (M2.2 RPC) and today's sales via the
 * RLS-scoped `sale` table (a Cashier therefore sees their own sales only).
 * On any read failure the metric renders as an em dash with an honest note
 * instead of an invented figure. The D01 "Sync Complete" chip is a global
 * offline-sync state that does not exist yet; its slot carries the signed-in
 * role instead (documented in FIGMA_VS_IMPLEMENTATION_REVIEW.md).
 */
export default async function DashboardPage() {
  const account = await requireAccount();
  const quickActions = QUICK_ACTIONS.filter((action) => can(account.role, action.permission));

  const [productsResult, salesResult] = await Promise.all([
    listProducts(),
    listTodaySales(),
  ]);

  const products = productsResult.status === "ok" ? productsResult.products : null;
  const lowStockProducts = products?.filter((p) => p.isLowStock) ?? null;
  const salesSummary =
    salesResult.status === "ok" ? summarizeSales(salesResult.sales) : null;

  return (
    <AppShell
      title="Good morning"
      subtitle={"Here's your business overview"}
      action={
        <span className="mt-1 inline-flex h-8 shrink-0 items-center rounded-full bg-chip px-3 text-xs font-medium text-body">
          {account.role}
        </span>
      }
    >
      <section aria-labelledby="attention-heading">
        <h2 id="attention-heading" className="text-lg font-semibold leading-6 text-ink">
          Attention
        </h2>

        <div className="mt-3 flex items-center gap-3 rounded-xl border border-line bg-surface p-4">
          <WarningIcon className="size-6 shrink-0 text-warning" />
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold leading-5 text-ink">Low stock</p>
            <p className="mt-0.5 text-sm leading-5 text-body">
              {lowStockProducts === null
                ? "Stock data could not be loaded. Check the connection and try again."
                : lowStockProducts.length === 0
                  ? "All products are above their low-stock levels."
                  : `${lowStockProducts.length} product${lowStockProducts.length === 1 ? "" : "s"} at or below the low-stock level.`}
            </p>
          </div>
          <Link href="/inventory" className="shrink-0 text-base font-medium text-brand">
            View
          </Link>
        </div>
      </section>

      <section aria-labelledby="inventory-heading" className="mt-5">
        <h2 id="inventory-heading" className="text-lg font-semibold leading-6 text-ink">
          Inventory
        </h2>

        <div className="mt-3 grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-line bg-surface p-4">
            <div className="flex justify-end">
              <PackageIcon />
            </div>
            <p className="mt-1 text-sm leading-5 text-body">Current Products</p>
            <p className="mt-1 text-[28px] font-bold leading-7 text-ink">
              {products === null ? "—" : formatQuantity(products.length)}
            </p>
          </div>

          <div className="rounded-xl border border-line bg-surface p-4">
            <div className="flex justify-end">
              <span className="inline-flex h-[26px] items-center rounded-full bg-chip px-2.5 text-[10px] font-medium leading-none text-body">
                {lowStockProducts !== null && lowStockProducts.length > 0 ? "Action needed" : "No warnings"}
              </span>
            </div>
            <p className="mt-1 text-sm leading-5 text-body">Low Stock</p>
            <p className="mt-1 text-[28px] font-bold leading-7 text-ink">
              {lowStockProducts === null ? "—" : formatQuantity(lowStockProducts.length)}
            </p>
          </div>
        </div>
      </section>

      <section aria-labelledby="sales-heading" className="mt-5">
        <h2 id="sales-heading" className="text-lg font-semibold leading-6 text-ink">
          Today&apos;s Sales
        </h2>

        <div className="mt-3 rounded-xl border border-line bg-surface p-4">
          <p className="text-sm leading-5 text-body">Today&apos;s Sales</p>
          <p className="mt-1 text-[28px] font-bold leading-8 text-ink">
            {salesSummary === null ? "—" : formatPeso(salesSummary.total)}
          </p>
          <p className="mt-1 flex items-center gap-2 text-sm leading-5 text-body">
            <span>
              {salesSummary === null
                ? "Sales data could not be loaded."
                : salesSummary.count === 0
                  ? "No transactions recorded yet"
                  : `${salesSummary.count} transaction${salesSummary.count === 1 ? "" : "s"} recorded today`}
            </span>
            <ReceiptIcon className="size-4 text-brand" />
          </p>
        </div>
      </section>

      <section aria-labelledby="quick-actions-heading" className="mt-5">
        <h2 id="quick-actions-heading" className="text-lg font-semibold leading-6 text-ink">
          Quick Actions
        </h2>

        <div className="mt-3 grid grid-cols-2 gap-3">
          {quickActions.map((action) => (
            <Link
              key={action.label}
              href={action.href}
              className={[
                "inline-flex min-h-[72px] items-center justify-center gap-1.5 rounded-xl px-2 text-base font-semibold transition-colors",
                action.filled
                  ? "bg-brand text-white hover:bg-brand-strong"
                  : "border border-brand bg-surface text-brand hover:bg-brand-soft",
              ].join(" ")}
            >
              <action.Icon />
              <span>{action.label}</span>
            </Link>
          ))}
        </div>
      </section>
    </AppShell>
  );
}
