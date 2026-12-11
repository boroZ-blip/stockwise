import type { Metadata } from "next";
import Link from "next/link";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { AlertIcon, PackageIcon, ReceiptIcon } from "@/components/figma-icons";
import { AlertBanner } from "@/components/ui/alert-banner";
import { BarList, DayBars } from "@/components/ui/day-bars";
import { EmptyState } from "@/components/ui/empty-state";
import { MetricCard, MetricRow } from "@/components/ui/metric-row";
import { Money } from "@/components/ui/money";
import { SectionHeading } from "@/components/ui/section-heading";
import { ChevronRightIcon } from "@/components/ui/section-icons";
import { formatPeso, formatQuantity, productSubtitle } from "@/lib/inventory/model";
import { plural } from "@/lib/plural";
import { listProductCosts, listProducts } from "@/lib/inventory/queries";
import { can, canViewFinancials } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import {
  listPaymentSummaries,
  listSalesBetween,
  listTopSellersForSales,
  summarizeSales,
} from "@/lib/reports/queries";
import { PERIOD_PRESETS, presetHref, presetRange, resolveReportPeriod } from "@/lib/reports/period";
import { salesSeries } from "@/lib/reports/series";
import { formatBusinessDateTime, formatBusinessDayRange } from "@/lib/time/business-time";

export const metadata: Metadata = {
  title: "Reports",
};

/** One error presentation for every section on the screen (SW-UIX-22). */
function ErrorNotice({ children }: { children: string }) {
  return <AlertBanner className="mt-3" tone="error" message={children} dismissible={false} />;
}

/** Most recent sales drawn as rows; the range total covers all of them. */
const SALES_LIST_LIMIT = 20;

/**
 * The three chart grains in words (Wave 5C). The caption states the grouping, so
 * a reader never has to guess whether a column is a day, a week or a month.
 */
const GRAIN_WORDS = {
  day: { title: "Sales by day", unit: "days", noun: "day" },
  week: { title: "Sales by week", unit: "weeks", noun: "week" },
  month: { title: "Sales by month", unit: "months", noun: "month" },
} as const;

/**
 * Reports (R01 overview + R02–R06 figures on one read-only screen).
 *
 * Access is Owner/Manager for the operational reports (FR-086, Table 1.1);
 * Cashier and Inventory Staff see the in-app restriction message. Every figure
 * comes from the approved read paths (`list_products()` RPC, RLS-scoped `sale` /
 * `sale_line_item` / `payment`) — no figure is invented, and nothing here writes.
 *
 * Wave 5B restructures the screen around **one period**:
 *  1. Range — presets and two dates, resolved in Asia/Manila with a server-side
 *     365-day maximum;
 *  2. Summary — the period's total, transactions, average and the low-stock count;
 *  3. Sales activity — the period's sales, and a column per day (or per month for
 *     a long range);
 *  4. Product performance — one ranking measure (units sold) with revenue as
 *     secondary information;
 *  5. Payment information — charged, received and the change that explains the
 *     difference.
 *
 * The full product list and the stock movement history are no longer copied
 * here: they are their own screens, and repeating them made this page a scroll
 * rather than a report. One link block points to them.
 *
 * D2-1 / RDR V1.1 FR-086: every report above is operational and stays with both
 * roles. The one financial section (recorded cost and margin per unit) is
 * Owner-only, and its data is **not fetched at all** for another role — the
 * projection is decided before the read, never hidden after it.
 */
export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const account = await requireAccount();

  if (!can(account.role, "report.view")) {
    return (
      <AppShell title="Reports" subtitle="Inventory, sales and stock movement reports.">
        <AccessRestricted role={account.role} section="Reports" />
      </AppShell>
    );
  }

  const params = await searchParams;
  const resolution = resolveReportPeriod(params.from, params.to);
  const range = resolution.status === "ok" ? resolution.period : null;
  const showFinancials = canViewFinancials(account.role);

  const [productsResult, salesResult, costs] = await Promise.all([
    listProducts(),
    range === null ? Promise.resolve(null) : listSalesBetween(range.fromIso, range.toIso),
    // Owner-only (D2-1): a non-Owner row never triggers this read.
    showFinancials ? listProductCosts() : Promise.resolve(null),
  ]);

  const products = productsResult.status === "ok" ? productsResult.products : null;
  const lowStock = products?.filter((product) => product.isLowStock) ?? null;
  const sales = salesResult !== null && salesResult.status === "ok" ? salesResult.sales : null;
  const summary = sales === null ? null : summarizeSales(sales);
  const saleIds = sales === null ? [] : sales.map((sale) => sale.saleId);

  // Payment and ranking reads depend on the period's sale ids, so they follow.
  const [payments, top] = await Promise.all([
    sales === null ? Promise.resolve(null) : listPaymentSummaries(saleIds),
    sales === null ? Promise.resolve(null) : listTopSellersForSales(saleIds),
  ]);

  const paymentsOk = payments !== null && payments.status === "ok" ? payments : null;
  const changes = paymentsOk?.changes ?? [];
  const series = sales === null || range === null ? null : salesSeries(sales, range.fromKey, range.toKey);
  const grainWords = series === null ? null : GRAIN_WORDS[series.grain];
  const average =
    summary === null || summary.count === 0 ? null : summary.total / summary.count;

  const financialRows =
    showFinancials && products !== null && costs !== null
      ? products.map((product) => {
          const cost = costs.get(product.productId) ?? null;
          const margin =
            cost !== null && product.sellingPrice !== null ? product.sellingPrice - cost : null;
          return { product, cost, margin };
        })
      : null;

  const visibleSales = sales === null ? null : sales.slice(0, SALES_LIST_LIMIT);
  const rangeLabel =
    range === null ? null : formatBusinessDayRange(range.fromKey, range.toKey);
  const isTodayOnly = range !== null && range.fromKey === range.toKey;

  return (
    <AppShell
      title="Reports"
      subtitle="Sales, products and payments for one range."
      // Wave 5B: two balanced columns from `lg` instead of one narrow stack.
      width="wide"
    >
      <section aria-labelledby="range-heading">
        <SectionHeading
          id="range-heading"
          description="Philippine calendar dates. Sales after midnight Manila time belong to that day."
        >
          Report range
        </SectionHeading>

        <div role="group" aria-label="Quick ranges" className="mt-3 flex flex-wrap gap-2">
          {PERIOD_PRESETS.map((preset) => {
            const target = presetRange(preset.id);
            const active =
              range !== null && range.fromKey === target.from && range.toKey === target.to;
            return (
              <Link
                key={preset.id}
                href={presetHref(preset.id)}
                aria-current={active ? "true" : undefined}
                className={[
                  "inline-flex min-h-[44px] items-center rounded-full border px-4 text-sm font-medium transition-colors",
                  active
                    ? "border-brand bg-brand-soft text-brand"
                    : "border-line bg-surface text-body hover:bg-chip",
                ].join(" ")}
              >
                {preset.label}
              </Link>
            );
          })}
        </div>

        <form action="/reports" method="get" className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div>
            {/*
              DEF-04: the fields show only what the user chose. Writing the
              resolved default range into the form made a From-only submission
              carry today as the end date, so the half range was never rejected.
            */}
            <label htmlFor="field-from" className="text-sm font-medium leading-5 text-body">
              From
            </label>
            <input
              id="field-from"
              name="from"
              type="date"
              defaultValue={params.from ?? ""}
              className="mt-1 min-h-[48px] w-full rounded-xl border border-line bg-surface px-3 text-base text-ink"
            />
          </div>
          <div>
            <label htmlFor="field-to" className="text-sm font-medium leading-5 text-body">
              To
            </label>
            <input
              id="field-to"
              name="to"
              type="date"
              defaultValue={params.to ?? ""}
              className="mt-1 min-h-[48px] w-full rounded-xl border border-line bg-surface px-3 text-base text-ink"
            />
          </div>
          <button
            type="submit"
            className="min-h-[48px] rounded-xl border border-brand bg-surface px-4 text-base font-semibold text-brand sm:w-auto"
          >
            View range
          </button>
        </form>

        {resolution.status === "invalid" ? (
          <AlertBanner
            className="mt-3"
            tone="error"
            message={resolution.message}
            dismissible={false}
          />
        ) : range !== null ? (
          <p className="mt-3 text-sm leading-5 text-body">
            Showing{" "}
            <span className="font-semibold text-ink">{rangeLabel}</span>
            {range.dayCount > 1 ? ` · ${range.dayCount} days` : ""}
            {" · "}
            all values in Philippine time.
          </p>
        ) : null}
      </section>

      {range === null ? (
        <p className="mt-6 text-sm leading-5 text-body">
          Enter a valid range to see the sales, product and payment reports.
        </p>
      ) : (
        <div className="mt-6 space-y-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 lg:space-y-0">
          <div className="min-w-0 space-y-6">
            <section aria-labelledby="summary-heading">
              <SectionHeading id="summary-heading" description="The selected range at a glance.">
                Summary
              </SectionHeading>

              {sales === null ? (
                <ErrorNotice>
                  Sales data could not be loaded. Check the connection and try again.
                </ErrorNotice>
              ) : (
                <>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <MetricCard
                      label="Sales in range"
                      value={<Money value={summary === null ? null : summary.total} />}
                    />
                    <MetricCard
                      label="Transactions"
                      value={summary === null ? "—" : formatQuantity(summary.count)}
                    />
                    <MetricCard
                      label="Average transaction"
                      value={average === null ? "—" : <Money value={average} />}
                    />
                    <MetricCard
                      label="Low sellable stock"
                      value={lowStock === null ? "—" : formatQuantity(lowStock.length)}
                    />
                  </div>

                  {series !== null && grainWords !== null ? (
                    <DayBars
                      series={series}
                      title={grainWords.title}
                      caption={
                        series.total === 0
                          ? `No sales recorded in this range, so there is no ${grainWords.noun} to draw.`
                          : [
                              `${series.sellingPoints} of ${series.points.length} ${grainWords.unit} had sales`,
                              `${formatPeso(series.total)} total`,
                              // The grouping is stated, not implied by the bars.
                              series.grain === "day" ? null : `grouped by ${grainWords.noun}`,
                              `bars scaled to the busiest ${grainWords.noun}`,
                            ]
                              .filter(Boolean)
                              .join(" · ")
                      }
                    />
                  ) : null}
                </>
              )}
            </section>

            <section aria-labelledby="sales-activity-heading">
              <SectionHeading
                id="sales-activity-heading"
                description={
                  rangeLabel === null
                    ? undefined
                    : `Sales recorded ${isTodayOnly ? "today" : `in ${rangeLabel}`}, newest first.`
                }
              >
                Sales activity
              </SectionHeading>

              {sales === null ? (
                <ErrorNotice>
                  Sales data could not be loaded. Check the connection and try again.
                </ErrorNotice>
              ) : visibleSales === null || visibleSales.length === 0 ? (
                <EmptyState
                  className="mt-3"
                  level={3}
                  icon={ReceiptIcon}
                  title="No sales in this range"
                  description="No sales were recorded in the selected dates. New sales from POS appear here."
                />
              ) : (
                <>
                  <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface">
                    {visibleSales.map((sale) => (
                      <li key={sale.saleId}>
                        <Link
                          href={`/reports/sales/${sale.saleId}`}
                          className="flex min-h-[56px] items-center justify-between gap-3 px-4 py-3 transition-colors duration-100 hover:bg-chip/60 active:bg-chip"
                        >
                          <span className="min-w-0">
                            <span className="block text-base font-semibold leading-5 text-ink">
                              Sale {sale.saleId}
                            </span>
                            <span className="mt-0.5 block text-sm leading-5 text-body">
                              {formatBusinessDateTime(sale.saleDatetime)}
                            </span>
                          </span>
                          <span className="flex shrink-0 items-center gap-2">
                            <span className="text-base font-semibold leading-5 text-ink tabular-nums">
                              {formatPeso(sale.totalAmount)}
                            </span>
                            <ChevronRightIcon className="size-5 shrink-0 text-chevron" />
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                  {sales.length > visibleSales.length ? (
                    <p className="mt-2 text-sm leading-5 text-body">
                      Showing the {visibleSales.length} most recent of{" "}
                      {formatQuantity(sales.length)} sales in this range.
                    </p>
                  ) : null}
                </>
              )}
            </section>
          </div>

          <div className="min-w-0 space-y-6">
            <section aria-labelledby="top-selling-heading">
              <SectionHeading
                id="top-selling-heading"
                description="Ranked by units sold. Revenue is shown as secondary information."
              >
                Product performance
              </SectionHeading>

              {top === null || top.status === "error" ? (
                <ErrorNotice>
                  Product performance could not be loaded. Check the connection and try again.
                </ErrorNotice>
              ) : top.sellers.length === 0 ? (
                <EmptyState
                  className="mt-3"
                  level={3}
                  icon={ReceiptIcon}
                  title="No product sales in this range"
                  description="No sale lines were recorded in the selected dates, so there is nothing to rank."
                />
              ) : (
                <div className="mt-3 rounded-xl border border-line bg-surface p-4">
                  <BarList
                    items={top.sellers.map((seller, index) => ({
                      key: seller.productId,
                      label: `${index + 1}. ${seller.productName}`,
                      detail: `${formatPeso(seller.totalRevenue)} revenue · ${seller.saleCount} ${
                        seller.saleCount === 1 ? "sale" : "sales"
                      }${seller.variant ? ` · ${seller.variant}` : ""}`,
                      value: seller.totalQuantity,
                      valueText: `${formatQuantity(seller.totalQuantity)} ${plural(
                        seller.totalQuantity,
                        "unit",
                      )}`,
                    }))}
                    emptyMessage="No product sales in this range."
                  />
                </div>
              )}
            </section>

            <section aria-labelledby="payment-heading">
              <SectionHeading
                id="payment-heading"
                description="How the money was charged and received. Change is display only and is never stored."
              >
                Payment information
              </SectionHeading>

              {payments === null || paymentsOk === null ? (
                <ErrorNotice>
                  Payment information could not be loaded. Check the connection and try again.
                </ErrorNotice>
              ) : changes.length === 0 ? (
                <EmptyState
                  className="mt-3"
                  level={3}
                  icon={AlertIcon}
                  title="No payments in this range"
                  description="No payment was recorded for the selected dates."
                />
              ) : (
                <div className="mt-3 rounded-xl border border-line bg-surface p-4">
                  <BarList
                    items={changes.map((change) => ({
                      key: change.method,
                      label: change.method,
                      detail: `${change.count} ${
                        change.count === 1 ? "transaction" : "transactions"
                      } · received ${formatPeso(change.received)}`,
                      value: change.charged,
                      valueText: formatPeso(change.charged),
                    }))}
                    emptyMessage="No payments in this range."
                  />

                  <dl className="mt-3 divide-y divide-line border-t border-line pt-2">
                    {changes.map((change) => {
                      const isCash = change.method.toLowerCase() === "cash";
                      const difference = Math.round((change.received - change.charged) * 100) / 100;
                      return (
                        <div key={`${change.method}-totals`} className="py-1.5">
                          <MetricRow label={`${change.method} charged`} value={formatPeso(change.charged)} />
                          <MetricRow
                            label={`${change.method} received`}
                            value={formatPeso(change.received)}
                          />
                          {isCash ? (
                            <MetricRow
                              label="Change given"
                              value={formatPeso(change.changeGiven)}
                              emphasis={change.changeGiven > 0}
                            />
                          ) : difference !== 0 ? (
                            <MetricRow label="Difference" value={formatPeso(difference)} />
                          ) : null}
                        </div>
                      );
                    })}
                  </dl>

                  <p className="mt-2 text-xs leading-4 text-muted">
                    Received is what the cashier entered at checkout. For cash, anything above the
                    charged total is change handed back to the customer; it is not revenue. A
                    non-cash receipt should equal the charged total.
                  </p>

                  {changes.some((change) => change.shortfall > 0) ? (
                    <p role="alert" className="mt-2 text-sm leading-5 text-danger">
                      Some {changes.filter((change) => change.shortfall > 0).length === 1 ? "payment was" : "payments were"}{" "}
                      recorded with less received than charged. The recorded sale totals are
                      unchanged. Check those transactions with the Owner or Manager.
                    </p>
                  ) : null}
                </div>
              )}
            </section>

            <section aria-labelledby="low-stock-heading">
              <SectionHeading
                id="low-stock-heading"
                description="Sellable stock at or below the product's own level. Out-of-stock products are included."
              >
                Inventory to watch
              </SectionHeading>

              {lowStock === null ? (
                <ErrorNotice>
                  Low-stock data could not be loaded. Check the connection and try again.
                </ErrorNotice>
              ) : lowStock.length === 0 ? (
                <EmptyState
                  className="mt-3"
                  level={3}
                  icon={PackageIcon}
                  title="No low-stock products"
                  description="No products are at or below their low-stock levels right now."
                />
              ) : (
                <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface px-4">
                  {lowStock.map((product) => (
                    <li key={product.productId}>
                      <Link
                        href={`/inventory/${product.productId}`}
                        className="flex min-h-[56px] items-start justify-between gap-3 py-3"
                      >
                        <span className="min-w-0">
                          <span className="line-clamp-2 block text-base font-semibold leading-5 text-ink">
                            {product.productName}
                          </span>
                          <span className="mt-0.5 block text-sm leading-5 text-body">
                            {productSubtitle(product)} ·{" "}
                            {formatQuantity(product.sellableQuantity)} sellable
                            {product.sellableQuantity <= 0 ? " (out of stock)" : ""}
                            {product.lowStockLevel !== null
                              ? ` · level ${formatQuantity(product.lowStockLevel)}`
                              : ""}
                          </span>
                        </span>
                        <ChevronRightIcon className="mt-0.5 size-5 shrink-0 text-chevron" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {showFinancials ? (
              <section aria-labelledby="financial-heading">
                <SectionHeading
                  id="financial-heading"
                  description="Owner-only: recorded cost, selling price and the margin per unit between them."
                >
                  Cost &amp; margin
                </SectionHeading>
                {financialRows === null ? (
                  <ErrorNotice>
                    Cost data could not be loaded, so no cost or margin figures are shown. Check the
                    connection and try again.
                  </ErrorNotice>
                ) : financialRows.length === 0 ? (
                  <EmptyState
                    className="mt-3"
                    level={3}
                    icon={AlertIcon}
                    title="No cost data yet"
                    description="No products are recorded yet, so there is no cost or margin to show."
                  />
                ) : (
                  <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface px-4">
                    {financialRows.map(({ product, cost, margin }) => (
                      <li key={product.productId} className="py-3">
                        <p className="text-base font-semibold leading-5 text-ink">
                          {product.productName}
                        </p>
                        <p className="mt-0.5 text-sm leading-5 text-body">
                          Cost {formatPeso(cost)} • Selling {formatPeso(product.sellingPrice)} • Margin{" "}
                          {margin === null ? "not recorded" : formatPeso(margin)}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ) : null}
          </div>
        </div>
      )}

      <section aria-labelledby="related-heading" className="mt-6">
        <SectionHeading id="related-heading">Related screens</SectionHeading>
        <p className="mt-1 text-sm leading-5 text-body">
          The full product list and the stock movement history are their own screens, so this report
          stays about the selected range.
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <Link
            href="/reports/closing"
            className="flex min-h-[52px] items-center justify-between gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:bg-chip"
          >
            Closing summary
            <ChevronRightIcon className="size-4 shrink-0 text-chevron" />
          </Link>
          <Link
            href="/inventory"
            className="flex min-h-[52px] items-center justify-between gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:bg-chip"
          >
            Inventory
            <ChevronRightIcon className="size-4 shrink-0 text-chevron" />
          </Link>
          <Link
            href="/inventory/movements"
            className="flex min-h-[52px] items-center justify-between gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:bg-chip"
          >
            Stock movements
            <ChevronRightIcon className="size-4 shrink-0 text-chevron" />
          </Link>
        </div>
      </section>
    </AppShell>
  );
}
