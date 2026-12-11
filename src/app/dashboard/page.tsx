import type { Metadata } from "next";
import Link from "next/link";
import type { ComponentType, SVGProps } from "react";

import { AppShell } from "@/components/app-shell";
import { ChecklistIcon, PackageIcon, PlusIcon, WarningIcon } from "@/components/figma-icons";
import { Money } from "@/components/ui/money";
import { SectionHeading } from "@/components/ui/section-heading";
import { ChevronRightIcon } from "@/components/ui/section-icons";
import { StockStatusBar } from "@/components/ui/stock-status-bar";
import { WeekSalesBars } from "@/components/ui/week-sales-bars";
import { can, type Permission, type Role } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import {
  averageTransaction,
  comparisonText,
  compareSales,
  dashboardVisibility,
  sevenDaySeries,
  summarizeStock,
} from "@/lib/dashboard/summary";
import { MOVEMENT_TYPE_LABEL, MOVEMENT_TYPE_TONE } from "@/lib/inventory/movement-view";
import { formatQuantity } from "@/lib/inventory/model";
import { listProducts } from "@/lib/inventory/queries";
import { listMovements } from "@/lib/inventory/movements";
import { listSalesBetween } from "@/lib/reports/queries";
import {
  businessDayKey,
  businessDayKeys,
  endOfBusinessDayIso,
  formatBusinessDateTime,
  formatBusinessDay,
  greetingForBusinessTime,
  startOfBusinessDayIso,
} from "@/lib/time/business-time";
import { plural } from "@/lib/plural";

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
 * prototype flow (D01 → I05 Stock Movement); "Inventory Count" opens the
 * count session screen (Wave 6), which the server gates by `stock.count`.
 */
const QUICK_ACTIONS: readonly QuickAction[] = [
  { href: "/pos", label: "New Sale", permission: "sale.record", filled: true, Icon: PlusIcon },
  { href: "/inventory/movements/new", label: "Add Stock", permission: "stock.record", filled: false, Icon: PlusIcon },
  {
    href: "/inventory/count",
    label: "Inventory Count",
    permission: "stock.count",
    filled: false,
    Icon: ChecklistIcon,
  },
];

/**
 * Role-aware wording (SW-UIX-25). Only the copy changes: what each role may read
 * and do is decided by the permission set, the server gate and RLS.
 */
function copyFor(role: Role) {
  if (role === "Cashier") {
    return {
      subtitle: "Here's your shift at a glance",
      salesLabel: "Your sales today",
    };
  }
  if (role === "Inventory Staff") {
    return {
      subtitle: "Here's your stock at a glance",
      salesLabel: "Sales today",
    };
  }
  return {
    subtitle: "Here's your business overview",
    salesLabel: "Total recorded",
  };
}

/**
 * Attention headline: the count and the action, not the policy (SW-UIX-23).
 *
 * A role that cannot record stock is told what is low, not what to restock: the
 * wording never suggests a task the role cannot perform (SW-UIX-25).
 */
function attentionCopy(
  lowStockCount: number | null,
  canRestock: boolean,
): { title: string; body: string } {
  if (lowStockCount === null) {
    return {
      title: "Stock data unavailable",
      body: "Check the connection and try again.",
    };
  }
  if (lowStockCount === 0) {
    return {
      title: "Stock looks healthy",
      body: "Every product is above its low-stock level.",
    };
  }
  const count = formatQuantity(lowStockCount);
  if (!canRestock) {
    return {
      title: lowStockCount === 1 ? "1 product is low in stock" : `${count} products are low in stock`,
      body: "Sellable stock is at or below its low-stock level.",
    };
  }
  return {
    title: lowStockCount === 1 ? "1 product needs restocking" : `${count} products need restocking`,
    body: "Sellable stock is at or below its low-stock level.",
  };
}

const TONE_DOT = {
  in: "bg-success",
  low: "bg-warning",
  out: "bg-danger",
} as const;

/**
 * D01 — Dashboard (live figures, Wave 5A).
 *
 * Time: every "today", "yesterday" and seven-day figure uses the Philippine
 * business day (Asia/Manila, midnight to midnight) through
 * `src/lib/time/business-time.ts`. The greeting uses the same clock. Nothing here
 * reads the server's or the browser's local timezone.
 *
 * Data: products via `list_products()` (M2.2 RPC) and sales via the RLS-scoped
 * `sale` table. One seven-day read supplies today's total, the previous day's
 * total and the daily series, so the bars and the headline can never disagree.
 * A Cashier's rows are scoped to that Cashier by `can_read_sale`, and the copy
 * says "your".
 *
 * Visibility (permission-based, `dashboardVisibility`): the inventory summary and
 * its status bar need an inventory or reporting capability, so a Cashier keeps
 * the plain product and low-stock counts it already had. Activity lists stock
 * movements for the roles the movement RPC allows and a Cashier's own sales
 * otherwise. No financial figure is read or shown for a non-Owner.
 *
 * On any read failure the affected block states that it is unavailable or shows
 * an em dash instead of inventing a figure.
 */
export default async function DashboardPage() {
  const account = await requireAccount();
  const now = new Date();
  const visibility = dashboardVisibility(account.role);
  const copy = copyFor(account.role);
  const quickActions = QUICK_ACTIONS.filter((action) => can(account.role, action.permission));

  const weekKeys = businessDayKeys(now, 7);
  const todayKey = weekKeys[weekKeys.length - 1];
  const weekStart = startOfBusinessDayIso(now, -6);
  const weekEnd = endOfBusinessDayIso(now);

  const [productsResult, salesResult, movementsResult] = await Promise.all([
    listProducts(),
    visibility.sales
      ? listSalesBetween(weekStart, weekEnd)
      : Promise.resolve({ status: "ok" as const, sales: [] }),
    visibility.activity === "movements" ? listMovements(5) : Promise.resolve(null),
  ]);

  const products = productsResult.status === "ok" ? productsResult.products : null;
  const lowStockProducts = products?.filter((product) => product.isLowStock) ?? null;
  const stock = products === null ? null : summarizeStock(products);
  const attention = attentionCopy(
    lowStockProducts === null ? null : lowStockProducts.length,
    can(account.role, "stock.record"),
  );

  const salesLoaded = visibility.sales && salesResult.status === "ok";
  const weekSales = salesLoaded ? salesResult.sales : null;
  const series = weekSales === null ? null : sevenDaySeries(weekSales, weekKeys, todayKey);
  const today = series === null ? null : series[series.length - 1];
  const yesterday = series === null ? null : series[series.length - 2];
  const average = today === null ? null : averageTransaction(today.total, today.count);
  const comparison =
    today === null || yesterday === null
      ? null
      : compareSales(today.total, yesterday.total, yesterday.count);

  const greeting = greetingForBusinessTime(now);

  const recentSales =
    weekSales === null
      ? null
      : weekSales
          .filter((sale) => {
            const instant = new Date(sale.saleDatetime);
            return !Number.isNaN(instant.getTime()) && businessDayKey(instant) === todayKey;
          })
          .slice(0, 5);

  return (
    <AppShell
      title={greeting}
      subtitle={copy.subtitle}
      width="wide"
      action={
        <span className="mt-1 inline-flex h-8 shrink-0 items-center rounded-full bg-chip px-3 text-xs font-medium text-body">
          {account.role}
        </span>
      }
    >
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-start lg:gap-6">
        <div className="grid gap-5">
          <section aria-labelledby="attention-heading">
            <SectionHeading id="attention-heading">Attention</SectionHeading>

            <Link
              href="/inventory"
              className="mt-3 flex items-start gap-3 rounded-xl border border-line bg-surface p-4 transition-colors duration-100 hover:bg-chip/60 active:bg-chip"
            >
              <WarningIcon className="mt-0.5 size-6 shrink-0 text-warning" />
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold leading-5 text-ink">
                  {attention.title}
                </span>
                <span className="mt-0.5 block text-sm leading-5 text-body">{attention.body}</span>
              </span>
              <ChevronRightIcon className="mt-0.5 size-5 shrink-0 text-chevron" />
            </Link>
          </section>

          {visibility.sales ? (
            <section aria-labelledby="sales-heading">
              <SectionHeading
                id="sales-heading"
                description={`${formatBusinessDay(todayKey)} · Philippine time`}
              >
                Today&apos;s Sales
              </SectionHeading>

              <div className="mt-3 rounded-xl border border-line bg-surface p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm leading-5 text-body">{copy.salesLabel}</p>
                    <p className="mt-1 text-[28px] font-bold leading-8 text-ink">
                      <Money value={today === null ? null : today.total} />
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm leading-5 text-body">Transactions</p>
                    <p className="mt-1 text-[28px] font-bold leading-8 text-ink tabular-nums">
                      {today === null ? "—" : formatQuantity(today.count)}
                    </p>
                  </div>
                </div>

                <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-line pt-3">
                  <div className="min-w-0">
                    <dt className="text-xs leading-4 text-body">Average transaction</dt>
                    <dd className="mt-0.5 text-base font-semibold leading-5 text-ink tabular-nums">
                      {average === null ? "—" : <Money value={average} />}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-xs leading-4 text-body">Vs yesterday</dt>
                    <dd className="mt-0.5 text-sm font-semibold leading-5 text-ink">
                      {comparison === null ? "—" : comparisonText(comparison)}
                    </dd>
                  </div>
                </dl>

                {today === null ? (
                  <p className="mt-3 border-t border-line pt-3 text-sm leading-5 text-body">
                    Sales data could not be loaded.
                  </p>
                ) : today.count === 0 ? (
                  <p className="mt-3 border-t border-line pt-3 text-sm leading-5 text-body">
                    No transactions recorded today.
                  </p>
                ) : null}

                {series === null ? (
                  <p className="mt-3 text-sm leading-5 text-body">
                    The seven-day sales strip could not be loaded.
                  </p>
                ) : (
                  <WeekSalesBars days={series} />
                )}
              </div>
            </section>
          ) : null}

          <section aria-labelledby="inventory-heading">
            <SectionHeading id="inventory-heading">Inventory</SectionHeading>

            {visibility.inventorySummary ? (
              <div className="mt-3 rounded-xl border border-line bg-surface p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm leading-5 text-body">
                    {stock === null
                      ? "Stock health"
                      : `${formatQuantity(stock.total)} ${plural(stock.total, "product")}`}
                  </p>
                  <Link
                    href="/inventory"
                    className="inline-flex min-h-[44px] items-center text-sm font-semibold text-brand"
                  >
                    View all
                  </Link>
                </div>

                <dl className="-mt-2 grid grid-cols-3 gap-2">
                  <div className="min-w-0">
                    <dt className="flex items-center gap-1.5 text-[13px] font-medium leading-5 text-body">
                      <span aria-hidden="true" className={`size-2 rounded-full ${TONE_DOT.in}`} />
                      In stock
                    </dt>
                    <dd className="mt-0.5 text-2xl font-bold leading-8 text-ink tabular-nums">
                      {stock === null ? "—" : formatQuantity(stock.inStock)}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="flex items-center gap-1.5 text-[13px] font-medium leading-5 text-body">
                      <span aria-hidden="true" className={`size-2 rounded-full ${TONE_DOT.low}`} />
                      Low stock
                    </dt>
                    <dd className="mt-0.5 text-2xl font-bold leading-8 text-ink tabular-nums">
                      {stock === null ? "—" : formatQuantity(stock.low)}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="flex items-center gap-1.5 text-[13px] font-medium leading-5 text-body">
                      <span aria-hidden="true" className={`size-2 rounded-full ${TONE_DOT.out}`} />
                      Out of stock
                    </dt>
                    <dd className="mt-0.5 text-2xl font-bold leading-8 text-ink tabular-nums">
                      {stock === null ? "—" : formatQuantity(stock.out)}
                    </dd>
                  </div>
                </dl>

                <div className="mt-3">
                  {stock === null ? (
                    <p className="text-sm leading-5 text-body">
                      Stock data unavailable, so no proportion is shown.
                    </p>
                  ) : (
                    <StockStatusBar summary={stock} />
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-line bg-surface p-4">
                  <div className="flex justify-end">
                    <PackageIcon />
                  </div>
                  <p className="mt-1 text-sm leading-5 text-body">Products</p>
                  <p className="mt-1 text-[28px] font-bold leading-8 text-ink tabular-nums">
                    {products === null ? "—" : formatQuantity(products.length)}
                  </p>
                </div>

                <div className="rounded-xl border border-line bg-surface p-4">
                  <div className="flex justify-end">
                    <span
                      className={[
                        "inline-flex h-[26px] items-center rounded-full px-2.5 text-[10px] font-medium leading-none",
                        lowStockProducts !== null && lowStockProducts.length > 0
                          ? "bg-warning-soft text-warning"
                          : "bg-chip text-body",
                      ].join(" ")}
                    >
                      {lowStockProducts !== null && lowStockProducts.length > 0
                        ? "Action needed"
                        : "No warnings"}
                    </span>
                  </div>
                  <p className="mt-1 text-sm leading-5 text-body">Low Sellable Stock</p>
                  <p className="mt-1 text-[28px] font-bold leading-8 text-ink tabular-nums">
                    {lowStockProducts === null ? "—" : formatQuantity(lowStockProducts.length)}
                  </p>
                </div>
              </div>
            )}
          </section>
        </div>

        <div className="grid gap-5">
          <section aria-labelledby="quick-actions-heading">
            <SectionHeading id="quick-actions-heading">Quick Actions</SectionHeading>

            <div
              className={[
                "mt-3 grid gap-3",
                quickActions.length === 3 ? "grid-cols-3" : "grid-cols-2",
              ].join(" ")}
            >
              {quickActions.map((action) => (
                <Link
                  key={action.label}
                  href={action.href}
                  className={[
                    "flex min-h-[80px] flex-col items-center justify-center gap-1.5 rounded-xl px-2 py-3 text-center text-sm font-semibold transition-colors",
                    action.filled
                      ? "bg-brand text-white hover:bg-brand-strong"
                      : "border border-brand bg-surface text-brand hover:bg-brand-soft",
                  ].join(" ")}
                >
                  <action.Icon />
                  <span className="min-w-0">{action.label}</span>
                </Link>
              ))}
            </div>

            {quickActions.length === 0 ? (
              <p className="mt-3 rounded-xl border border-line bg-surface p-4 text-sm leading-relaxed text-body">
                No quick actions for your role. Use the tabs below.
              </p>
            ) : null}
          </section>

          {visibility.activity !== "none" ? (
            <section aria-labelledby="activity-heading">
              <SectionHeading
                id="activity-heading"
                description={
                  visibility.activity === "movements"
                    ? "Latest stock movements."
                    : "Your sales recorded today."
                }
              >
                Recent activity
              </SectionHeading>

              <div className="mt-3 rounded-xl border border-line bg-surface px-4">
                {visibility.activity === "movements" ? (
                  movementsResult === null || movementsResult.status === "error" ? (
                    <p className="py-3 text-sm leading-5 text-body">
                      Activity could not be loaded. Check the connection and try again.
                    </p>
                  ) : movementsResult.movements.length === 0 ? (
                    <p className="py-3 text-sm leading-5 text-body">
                      No stock movements recorded yet.
                    </p>
                  ) : (
                    <ul className="divide-y divide-line">
                      {movementsResult.movements.map((movement) => (
                        <li key={movement.movementId} className="py-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold leading-5 text-ink">
                                {movement.productName}
                              </p>
                              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-4 text-body">
                                <span
                                  className={[
                                    "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium leading-4",
                                    MOVEMENT_TYPE_TONE[movement.movementType],
                                  ].join(" ")}
                                >
                                  {MOVEMENT_TYPE_LABEL[movement.movementType]}
                                </span>
                                <span className="tabular-nums">
                                  {formatQuantity(movement.quantity)}{" "}
                                  {plural(movement.quantity, "unit")}
                                </span>
                                <span className="truncate">{movement.recordedByLabel}</span>
                              </p>
                            </div>
                            <time
                              dateTime={movement.movementDatetime}
                              className="shrink-0 text-right text-xs leading-4 text-muted"
                            >
                              {formatBusinessDateTime(movement.movementDatetime)}
                            </time>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )
                ) : recentSales === null ? (
                  <p className="py-3 text-sm leading-5 text-body">
                    Activity could not be loaded. Check the connection and try again.
                  </p>
                ) : recentSales.length === 0 ? (
                  <p className="py-3 text-sm leading-5 text-body">No sales recorded today.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {recentSales.map((sale) => (
                      <li key={sale.saleId} className="flex items-start justify-between gap-3 py-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold leading-5 text-ink">Sale {sale.saleId}</p>
                          <p className="mt-0.5 text-xs leading-4 text-body">
                            {formatBusinessDateTime(sale.saleDatetime)}
                          </p>
                        </div>
                        <p className="shrink-0 text-sm font-semibold leading-5 text-ink tabular-nums">
                          <Money value={sale.totalAmount} />
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {visibility.activity === "movements" ? (
                <Link
                  href="/inventory/movements"
                  className="mt-2 inline-flex min-h-[44px] items-center text-sm font-semibold text-brand"
                >
                  View all movements
                </Link>
              ) : null}
            </section>
          ) : null}
        </div>
      </div>
    </AppShell>
  );
}
