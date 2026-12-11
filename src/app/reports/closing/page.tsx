import type { Metadata } from "next";
import Link from "next/link";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { AlertBanner } from "@/components/ui/alert-banner";
import { BackLink } from "@/components/ui/back-link";
import { EmptyState } from "@/components/ui/empty-state";
import { MetricCard, MetricRow } from "@/components/ui/metric-row";
import { Money } from "@/components/ui/money";
import { SectionHeading } from "@/components/ui/section-heading";
import { ReceiptIcon } from "@/components/figma-icons";
import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { formatPeso, formatQuantity } from "@/lib/inventory/model";
import { plural } from "@/lib/plural";
import { buildDailyClosing } from "@/lib/reports/closing";
import { listPaymentSummaries, listSalesBetween } from "@/lib/reports/queries";
import {
  addBusinessDaysToKey,
  businessDayEndIsoFromKey,
  businessDayKey,
  businessDayStartIsoFromKey,
  formatBusinessDay,
  isBusinessDateKey,
} from "@/lib/time/business-time";

export const metadata: Metadata = {
  title: "Closing Summary",
};

/**
 * Daily closing summary (Wave 6, 6B-2 / FR-065, FR-084).
 *
 * One Philippine business day, one read. The figures come from `sale` and
 * `payment` through the same RLS-scoped reads the range report uses; nothing is
 * stored, invented or reconciled.
 *
 * The wording is part of the requirement: charged is the sale total, received is
 * what the cashier entered, and change is cash handed back. None of these is
 * revenue, and there is no physical cash count in the system, so the screen says
 * so instead of implying a drawer balance.
 */
export default async function ClosingSummaryPage({
  searchParams,
}: {
  searchParams?: Promise<{ date?: string }>;
}) {
  const account = await requireAccount();

  if (!can(account.role, "report.view")) {
    return (
      <AppShell title="Closing Summary" subtitle="One business day at a glance.">
        <AccessRestricted role={account.role} section="Reports" />
      </AppShell>
    );
  }

  const params = searchParams ? await searchParams : {};
  const requested = params.date;
  const requestedValid = requested === undefined || isBusinessDateKey(requested);
  const todayKey = businessDayKey(new Date());
  const dayKey = requested !== undefined && isBusinessDateKey(requested) ? requested : todayKey;

  const fromIso = businessDayStartIsoFromKey(dayKey);
  const toIso = businessDayEndIsoFromKey(dayKey);

  const salesResult =
    fromIso === null || toIso === null
      ? ({ status: "error" } as const)
      : await listSalesBetween(fromIso, toIso);
  const sales = salesResult.status === "ok" ? salesResult.sales : null;

  const paymentsResult =
    sales === null ? null : await listPaymentSummaries(sales.map((sale) => sale.saleId));
  const changes =
    paymentsResult !== null && paymentsResult.status === "ok" ? paymentsResult.changes : null;

  const closing =
    sales === null || changes === null
      ? null
      : buildDailyClosing({ dayKey, sales, changes });

  const previousKey = addBusinessDaysToKey(dayKey, -1);
  const nextKey = addBusinessDaysToKey(dayKey, 1);
  const isToday = dayKey === todayKey;

  return (
    <AppShell title="Closing Summary" subtitle="One business day at a glance." width="wide">
      <BackLink href="/reports" label="Reports" className="mb-4" />

      {!requestedValid ? (
        <AlertBanner
          className="mb-4"
          tone="error"
          message="That date could not be read, so today is shown. Enter a real calendar date."
          dismissible={false}
        />
      ) : null}

      <section aria-labelledby="day-heading">
        <SectionHeading id="day-heading" description="Philippine time. Sales after midnight belong to that day.">
          {formatBusinessDay(dayKey)}
        </SectionHeading>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {previousKey === null ? null : (
            <Link
              href={`/reports/closing?date=${previousKey}`}
              className="inline-flex min-h-[44px] items-center rounded-full border border-line bg-surface px-4 text-sm font-medium text-body"
            >
              Previous day
            </Link>
          )}
          {isToday ? null : (
            <Link
              href="/reports/closing"
              className="inline-flex min-h-[44px] items-center rounded-full border border-brand bg-brand-soft px-4 text-sm font-medium text-brand"
            >
              Today
            </Link>
          )}
          {nextKey === null ? null : (
            <Link
              href={`/reports/closing?date=${nextKey}`}
              className="inline-flex min-h-[44px] items-center rounded-full border border-line bg-surface px-4 text-sm font-medium text-body"
            >
              Next day
            </Link>
          )}
        </div>

        <form
          action="/reports/closing"
          method="get"
          className="mt-3 flex flex-wrap items-end gap-2 sm:max-w-sm"
        >
          <div className="min-w-0 flex-1">
            <label htmlFor="field-date" className="text-sm font-medium leading-5 text-body">
              Business date
            </label>
            <input
              id="field-date"
              name="date"
              type="date"
              defaultValue={dayKey}
              className="mt-1 min-h-[48px] w-full rounded-xl border border-line bg-surface px-3 text-base text-ink"
            />
          </div>
          <button
            type="submit"
            className="min-h-[48px] rounded-xl border border-brand bg-surface px-4 text-base font-semibold text-brand"
          >
            View day
          </button>
        </form>
      </section>

      {closing === null ? (
        <AlertBanner
          className="mt-6"
          tone="error"
          message="The closing figures could not be loaded. Check the connection and try again."
          dismissible={false}
        />
      ) : (
        <>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <MetricCard
              label="Transactions"
              value={formatQuantity(closing.transactionCount)}
            />
            <MetricCard label="Amount charged" value={<Money value={closing.charged} />} />
            <MetricCard label="Amount received" value={<Money value={closing.received} />} />
            <MetricCard label="Change given" value={<Money value={closing.changeGiven} />} />
          </div>

          {closing.shortfall > 0 ? (
            <AlertBanner
              className="mt-3"
              tone="warning"
              message={`Some payments were recorded with less received than charged (${formatPeso(
                closing.shortfall,
              )} in total). The recorded sale totals are unchanged. Check those transactions with the Owner or Manager.`}
              dismissible={false}
            />
          ) : null}

          <section aria-labelledby="methods-heading" className="mt-6">
            <SectionHeading
              id="methods-heading"
              description="Charged is the sale total. Received is what the cashier entered."
            >
              Per payment method
            </SectionHeading>

            {closing.methods.length === 0 ? (
              <EmptyState
                className="mt-3"
                level={3}
                icon={ReceiptIcon}
                title="No payments on this day"
                description="No sale was recorded in this business day, so there is nothing to total."
              />
            ) : (
              <div className="mt-3 rounded-xl border border-line bg-surface p-4">
                <ul className="divide-y divide-line">
                  {closing.methods.map((method) => (
                    <li key={method.method} className="py-2">
                      <div className="flex items-baseline justify-between gap-3">
                        <p className="text-base font-semibold leading-5 text-ink">{method.method}</p>
                        <p className="text-sm leading-5 text-body">
                          {formatQuantity(method.count)}{" "}
                          {plural(method.count, "transaction")}
                        </p>
                      </div>
                      <dl className="mt-1">
                        <MetricRow
                          label="Amount charged"
                          value={formatPeso(method.charged)}
                        />
                        <MetricRow
                          label="Amount received"
                          value={formatPeso(method.received)}
                        />
                        {method.method.toLowerCase() === "cash" ? (
                          <MetricRow
                            label="Change given"
                            value={formatPeso(method.changeGiven)}
                            emphasis={method.changeGiven > 0}
                          />
                        ) : method.changeGiven > 0 ? (
                          <MetricRow label="Over received" value={formatPeso(method.changeGiven)} />
                        ) : null}
                        {method.shortfall > 0 ? (
                          <MetricRow label="Shortfall" value={formatPeso(method.shortfall)} />
                        ) : null}
                      </dl>
                    </li>
                  ))}
                </ul>

                <dl className="mt-2 border-t border-line pt-2">
                  <MetricRow label="All methods, charged" value={formatPeso(closing.charged)} />
                  <MetricRow label="All methods, received" value={formatPeso(closing.received)} />
                  <MetricRow label="All methods, change given" value={formatPeso(closing.changeGiven)} />
                </dl>
              </div>
            )}
          </section>

          <section aria-labelledby="notes-heading" className="mt-6">
            <SectionHeading id="notes-heading">What these figures are</SectionHeading>
            <div className="mt-3 rounded-xl border border-line bg-surface p-4">
              <ul className="space-y-2 text-sm leading-relaxed text-body">
                <li>Amount charged is the sale total.</li>
                <li>Amount received is what the cashier entered. It is not revenue.</li>
                <li>Change given is cash handed back to the customer. It is not a discount.</li>
                <li>
                  No physical cash count is recorded in Stockwise, so this screen does not reconcile
                  the drawer.
                </li>
              </ul>
            </div>
          </section>
        </>
      )}
    </AppShell>
  );
}
