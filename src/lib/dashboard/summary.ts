/**
 * Pure calculations for the Dashboard (Wave 5A).
 *
 * Nothing here reads a database, a clock or a permission by itself: every
 * function takes the rows the page already loaded (through the approved RLS /
 * RPC read paths) and returns a figure. That keeps the arithmetic testable
 * without a database and keeps the page from inventing a number.
 *
 * Rules that matter:
 *  - a product with 0 sellable units is **out of stock**, never "low stock";
 *  - the three stock states are exclusive, so the counts add up to the total;
 *  - an average over zero transactions is `null` (rendered as an em dash), not 0;
 *  - a comparison with a period that has no sales is "no prior sales", never a
 *    percentage or an infinite growth figure.
 */

import { can, canReadInventoryHistory, type Role } from "@/lib/auth/roles";
import { formatPeso } from "@/lib/inventory/model";
import type { SaleRow } from "@/lib/reports/queries";
import { businessDayKey, dayOfMonth, weekdayShort } from "@/lib/time/business-time";

export type StockSummary = {
  total: number;
  inStock: number;
  low: number;
  out: number;
};

/**
 * Classify the loaded products into the three stock states.
 *
 * `sellableQuantity` is the server-computed figure the list already displays
 * (`recorded − quarantined`, never below zero). A quantity that is not a finite
 * number is treated as unavailable rather than sellable, so a broken row can
 * never inflate the "in stock" count.
 */
export function summarizeStock(
  products: readonly { sellableQuantity: number; isLowStock: boolean }[],
): StockSummary {
  let out = 0;
  let low = 0;

  for (const product of products) {
    if (!Number.isFinite(product.sellableQuantity) || product.sellableQuantity <= 0) {
      out += 1;
    } else if (product.isLowStock) {
      low += 1;
    }
  }

  return {
    total: products.length,
    out,
    low,
    inStock: products.length - out - low,
  };
}

/**
 * Average transaction value, or `null` when there is nothing to average.
 *
 * Returning `null` (not 0) is the point: `₱0` would claim that a transaction
 * happened and was free.
 */
export function averageTransaction(total: number, count: number): number | null {
  if (!Number.isFinite(total) || !Number.isFinite(count) || count < 1) return null;
  return total / count;
}

export type SalesComparison =
  | { kind: "no-prior" }
  | { kind: "same"; difference: 0 }
  | { kind: "up"; difference: number }
  | { kind: "down"; difference: number };

/**
 * Compare today with the previous business day.
 *
 * `previousCount` decides whether a baseline exists at all. A day with no sales
 * has no comparable total, so the result is `no-prior` and no percentage is
 * produced (a percentage against zero is meaningless).
 */
export function compareSales(
  currentTotal: number,
  previousTotal: number,
  previousCount: number,
): SalesComparison {
  if (!Number.isFinite(previousCount) || previousCount < 1) return { kind: "no-prior" };
  const difference = Math.round((currentTotal - previousTotal) * 100) / 100;
  if (!Number.isFinite(difference) || difference === 0) return { kind: "same", difference: 0 };
  return difference > 0
    ? { kind: "up", difference }
    : { kind: "down", difference };
}

/** One sentence for the comparison, in the wording the Dashboard shows. */
export function comparisonText(comparison: SalesComparison): string {
  switch (comparison.kind) {
    case "no-prior":
      return "No prior sales";
    case "same":
      return "Same as yesterday";
    case "up":
      return `${formatPeso(comparison.difference)} more than yesterday`;
    case "down":
      return `${formatPeso(Math.abs(comparison.difference))} less than yesterday`;
  }
}

export type DayPoint = {
  /** Philippine calendar date, `2026-12-10`. */
  key: string;
  weekday: string;
  day: number;
  total: number;
  count: number;
  isToday: boolean;
};

/**
 * Seven consecutive business days, oldest first, including days with no sales as
 * zero rows. A day is never skipped: an empty day is data, not a gap.
 *
 * Sales outside `weekKeys` are ignored, so a stale row cannot inflate the strip.
 */
export function sevenDaySeries(
  sales: readonly SaleRow[],
  weekKeys: readonly string[],
  todayKey: string,
): DayPoint[] {
  const byDay = new Map<string, { total: number; count: number }>();
  for (const key of weekKeys) byDay.set(key, { total: 0, count: 0 });

  for (const sale of sales) {
    const instant = new Date(sale.saleDatetime);
    if (Number.isNaN(instant.getTime())) continue;
    const entry = byDay.get(businessDayKey(instant));
    if (!entry) continue;
    if (!Number.isFinite(sale.totalAmount)) continue;
    entry.total += sale.totalAmount;
    entry.count += 1;
  }

  return weekKeys.map((key) => {
    const entry = byDay.get(key) ?? { total: 0, count: 0 };
    return {
      key,
      weekday: weekdayShort(key),
      day: dayOfMonth(key),
      total: Math.round(entry.total * 100) / 100,
      count: entry.count,
      isToday: key === todayKey,
    };
  });
}

/** Sum and count for a set of sale rows (pure; mirrors `summarizeSales`). */
export function salesTotals(sales: readonly SaleRow[]): { total: number; count: number } {
  let total = 0;
  for (const sale of sales) {
    if (Number.isFinite(sale.totalAmount)) total += sale.totalAmount;
  }
  return { total: Math.round(total * 100) / 100, count: sales.length };
}

export type DashboardVisibility = {
  /** The Today's Sales block (owners, managers and cashiers). */
  sales: boolean;
  /** The three-state inventory summary and its status bar. */
  inventorySummary: boolean;
  /** Which activity the Dashboard may list, if any. */
  activity: "movements" | "sales" | "none";
};

/**
 * What this role may see on the Dashboard.
 *
 * Permission-based, not role-name-based: the same predicates the destinations
 * use. The inventory summary needs an inventory/report capability, so a Cashier
 * keeps the plain product and low-stock counts it already had and gains no
 * analytics. Activity follows the same rule — general stock movement history is
 * Owner/Manager/Inventory Staff (the RPC denies a Cashier), so a Cashier sees its
 * own sales instead and another role sees no sales activity at all.
 */
export function dashboardVisibility(role: Role): DashboardVisibility {
  return {
    sales: can(role, "sale.record") || can(role, "report.view"),
    inventorySummary: can(role, "report.view") || can(role, "stock.record"),
    activity: canReadInventoryHistory(role) ? "movements" : can(role, "sale.record") ? "sales" : "none",
  };
}
