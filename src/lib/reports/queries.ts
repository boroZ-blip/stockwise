/**
 * Sale read queries for the Dashboard and Reports screens.
 *
 * Product figures come from the approved `list_products()` RPC path
 * (src/lib/inventory/queries.ts); this module covers only the sale side.
 * `sale`, `sale_line_item`, `payment` and `receipt` carry direct SELECT
 * grants whose RLS policies scope rows to what the caller may read
 * (Owner/Manager: all sales; Cashier: own sales — `can_read_sale`).
 * Product names for top-sellers resolve through `get_product()` (the M2
 * RPC path), never the revoked product table.
 *
 * Aggregators are pure so the figures are unit-testable without a database.
 */

import { createClient } from "@/lib/supabase/server";
import { endOfBusinessDayIso, startOfBusinessDayIso } from "@/lib/time/business-time";

export type SaleRow = {
  saleId: string;
  saleDatetime: string;
  totalAmount: number;
  recordedBy: string;
};

export type SalesResult =
  | { status: "ok"; sales: SaleRow[] }
  | { status: "error" };

export type SaleLineRow = {
  productId: string;
  quantity: number;
  lineTotal: number;
};

export type SaleLineResult =
  | { status: "ok"; lines: SaleLineRow[] }
  | { status: "error" };

export type TopSeller = {
  productId: string;
  productName: string;
  variant: string | null;
  totalQuantity: number;
  totalRevenue: number;
  saleCount: number;
};

function finiteNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function toSaleRow(row: Record<string, unknown>): SaleRow | null {
  const saleId = row.sale_id;
  if (typeof saleId !== "number" && typeof saleId !== "string") return null;
  if (typeof row.sale_datetime !== "string" || row.sale_datetime.trim() === "") return null;
  const total = finiteNumber(row.total_amount);
  if (total === null) return null;
  if (typeof row.recorded_by !== "string" || row.recorded_by.trim() === "") return null;
  return {
    saleId: String(saleId),
    saleDatetime: row.sale_datetime,
    totalAmount: total,
    recordedBy: row.recorded_by,
  };
}

/** Sales recorded since `since` (ISO string), newest first. RLS-scoped. */
export async function listSalesSince(since: string): Promise<SalesResult> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sale")
    .select("sale_id, sale_datetime, total_amount, recorded_by")
    .gte("sale_datetime", since)
    .order("sale_datetime", { ascending: false })
    .order("sale_id", { ascending: false });
  if (error || !Array.isArray(data)) return { status: "error" };
  const sales = data
    .map((row) => toSaleRow(row as Record<string, unknown>))
    .filter((row): row is SaleRow => row !== null);
  if (sales.length !== data.length) return { status: "error" };
  return { status: "ok", sales };
}

/**
 * Today's sales on the **Philippine business day** (midnight to midnight in
 * Asia/Manila), RLS-scoped to the caller.
 *
 * Wave 5A: the boundary was UTC midnight, which is 08:00 in Manila, so an early
 * morning sale fell out of "today". Storage is unchanged; only the window is.
 * Both bounds are inclusive, so no row at the edges is dropped.
 */
export async function listTodaySales(now = new Date()): Promise<SalesResult> {
  return listSalesBetween(startOfBusinessDayIso(now), endOfBusinessDayIso(now));
}

/** Aggregate count + total for a set of sales (pure). */
export function summarizeSales(sales: readonly SaleRow[]): {
  count: number;
  total: number;
} {
  return {
    count: sales.length,
    total: sales.reduce((sum, sale) => sum + sale.totalAmount, 0),
  };
}

function toSaleLineRow(row: Record<string, unknown>): SaleLineRow | null {
  const productId = row.product_id;
  if (typeof productId !== "number" && typeof productId !== "string") return null;
  const quantity = finiteNumber(row.quantity);
  const lineTotal = finiteNumber(row.line_total);
  if (quantity === null || lineTotal === null || quantity <= 0) return null;
  return { productId: String(productId), quantity, lineTotal };
}

/**
 * Sale line items the caller may read (RLS-scoped).
 *
 * `saleIds` narrows the read to one report period (Wave 5B). An empty array is a
 * real answer — the period had no sales — so it returns no lines instead of
 * reading every line the caller can see.
 */
export async function listSaleLines(saleIds?: readonly string[]): Promise<SaleLineResult> {
  if (saleIds !== undefined && saleIds.length === 0) return { status: "ok", lines: [] };
  const supabase = await createClient();
  let query = supabase
    .from("sale_line_item")
    .select("product_id, quantity, line_total, sale_id");
  if (saleIds !== undefined) query = query.in("sale_id", [...saleIds]);
  const { data, error } = await query.order("sale_id", { ascending: false });
  if (error || !Array.isArray(data)) return { status: "error" };
  const lines = data
    .map((row) => toSaleLineRow(row as Record<string, unknown>))
    .filter((row): row is SaleLineRow => row !== null);
  if (lines.length !== data.length) return { status: "error" };
  return { status: "ok", lines };
}

/** Rank lines by total quantity (pure, before product-name resolution). */
export function rankByQuantity(
  lines: readonly SaleLineRow[],
): Array<{
  productId: string;
  totalQuantity: number;
  totalRevenue: number;
  saleCount: number;
}> {
  const byProduct = new Map<
    string,
    { productId: string; totalQuantity: number; totalRevenue: number; saleCount: number }
  >();
  for (const line of lines) {
    const entry = byProduct.get(line.productId) ?? {
      productId: line.productId,
      totalQuantity: 0,
      totalRevenue: 0,
      saleCount: 0,
    };
    entry.totalQuantity += line.quantity;
    entry.totalRevenue += line.lineTotal;
    entry.saleCount += 1;
    byProduct.set(line.productId, entry);
  }
  return [...byProduct.values()].sort(
    (a, b) =>
      b.totalQuantity - a.totalQuantity ||
      b.totalRevenue - a.totalRevenue ||
      a.productId.localeCompare(b.productId),
  );
}

/**
 * Sales inside an inclusive [from, to] ISO range, newest first (FR-064/065).
 * Both bounds are required ISO strings; the range is validated by the caller
 * and the query itself is RLS-scoped.
 */
export async function listSalesBetween(fromIso: string, toIso: string): Promise<SalesResult> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sale")
    .select("sale_id, sale_datetime, total_amount, recorded_by")
    .gte("sale_datetime", fromIso)
    .lte("sale_datetime", toIso)
    .order("sale_datetime", { ascending: false })
    .order("sale_id", { ascending: false });
  if (error || !Array.isArray(data)) return { status: "error" };
  const sales = data
    .map((row) => toSaleRow(row as Record<string, unknown>))
    .filter((row): row is SaleRow => row !== null);
  if (sales.length !== data.length) return { status: "error" };
  return { status: "ok", sales };
}

export type PaymentSummary = {
  method: string;
  count: number;
  charged: number;
  received: number;
};

/**
 * What the difference between received and charged money actually is
 * (Wave 5B, R-F5).
 *
 * The approved payment model stores one payment per sale with a server-derived
 * `amount_charged` (the sale total) and the cashier-entered `amount_received`.
 * Change is **display-only** and is never stored (POS2-P3), so it is recomputed
 * here from those two columns per row:
 *  - `changeGiven` sums the rows where the customer handed over more than the
 *    total (the only case that is change);
 *  - `shortfall` sums the rows where less was received than charged. The model
 *    has no underpayment rule, so this is reported as a data fact, never as an
 *    approved outcome.
 * Summing the two separately matters: a positive and a negative row must not
 * cancel each other out and hide both.
 */
export type PaymentChange = {
  method: string;
  count: number;
  charged: number;
  received: number;
  changeGiven: number;
  shortfall: number;
};

export type PaymentSummaryResult =
  | { status: "ok"; summaries: PaymentSummary[]; changes: PaymentChange[] }
  | { status: "error" };

/**
 * Per-payment-method: sale count, total charged, total received (FR-076).
 * Pure grouping is exported as `summarizeSalesByMethod` for tests.
 */
export type PaymentRow = {
  saleId: string;
  method: string;
  amountCharged: number;
  amountReceived: number;
};

export function summarizeSalesByMethod(rows: readonly PaymentRow[]): PaymentSummary[] {
  const byMethod = new Map<string, { count: number; charged: number; received: number }>();
  for (const row of rows) {
    const entry = byMethod.get(row.method) ?? { count: 0, charged: 0, received: 0 };
    entry.count += 1;
    entry.charged += row.amountCharged;
    entry.received += row.amountReceived;
    byMethod.set(row.method, entry);
  }
  return [...byMethod.entries()]
    .map(([method, totals]) => ({ method, ...totals }))
    .sort((a, b) => b.charged - a.charged || a.method.localeCompare(b.method));
}

/** Change and shortfall per method, computed row by row (see `PaymentChange`). */
export function summarizePaymentChange(rows: readonly PaymentRow[]): PaymentChange[] {
  const byMethod = new Map<string, PaymentChange>();
  for (const row of rows) {
    const entry =
      byMethod.get(row.method) ??
      ({ method: row.method, count: 0, charged: 0, received: 0, changeGiven: 0, shortfall: 0 } as PaymentChange);
    entry.count += 1;
    entry.charged += row.amountCharged;
    entry.received += row.amountReceived;
    const difference = row.amountReceived - row.amountCharged;
    if (difference > 0) entry.changeGiven += difference;
    if (difference < 0) entry.shortfall += -difference;
    byMethod.set(row.method, entry);
  }
  return [...byMethod.values()]
    .map((entry) => ({
      ...entry,
      charged: Math.round(entry.charged * 100) / 100,
      received: Math.round(entry.received * 100) / 100,
      changeGiven: Math.round(entry.changeGiven * 100) / 100,
      shortfall: Math.round(entry.shortfall * 100) / 100,
    }))
    .sort((a, b) => b.charged - a.charged || a.method.localeCompare(b.method));
}

/**
 * Payment rows (joined with the method name) for the given sales, RLS-scoped.
 * Payment-method names come from the readable `payment_method` list; sales
 * without a resolvable method fail closed.
 */
export async function listPaymentSummaries(
  saleIds: readonly string[],
): Promise<PaymentSummaryResult> {
  if (saleIds.length === 0) return { status: "ok", summaries: [], changes: [] };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("payment")
    .select("sale_id, payment_method_id, amount_charged, amount_received")
    .in("sale_id", saleIds);
  if (error || !Array.isArray(data)) return { status: "error" };

  const { data: methods } = await supabase
    .from("payment_method")
    .select("payment_method_id, method_name");
  const methodNames = new Map<string, string>();
  if (Array.isArray(methods)) {
    for (const row of methods as { payment_method_id: number | string; method_name: string }[]) {
      methodNames.set(String(row.payment_method_id), row.method_name);
    }
  }

  const rows: PaymentRow[] = [];
  for (const raw of data as Record<string, unknown>[]) {
    const method = methodNames.get(String(raw.payment_method_id));
    const charged = finiteNumber(raw.amount_charged);
    const received = finiteNumber(raw.amount_received);
    if (!method || charged === null || received === null) return { status: "error" };
    const saleId = raw.sale_id;
    if (typeof saleId !== "number" && typeof saleId !== "string") return { status: "error" };
    rows.push({
      saleId: String(saleId),
      method,
      amountCharged: charged,
      amountReceived: received,
    });
  }
  return {
    status: "ok",
    summaries: summarizeSalesByMethod(rows),
    changes: summarizePaymentChange(rows),
  };
}

export type ClosingSummary = {
  count: number;
  total: number;
  byMethod: readonly PaymentSummary[];
};

/** Closing summary composition: totals + payment breakdown (pure). */
export function buildClosingSummary(
  sales: readonly SaleRow[],
  payments: readonly PaymentSummary[],
): ClosingSummary {
  const summary = summarizeSales(sales);
  return { count: summary.count, total: summary.total, byMethod: payments };
}

export type TopSellerResult =
  | { status: "ok"; sellers: TopSeller[] }
  | { status: "error" };

/**
 * Top-selling products with display names resolved via `get_product()`.
 * Fails closed: any unresolvable product returns `{ status: "error" }`.
 *
 * All-time ranking, used by the assistant. The Reports screen uses
 * `listTopSellersForSales()` so its ranking covers the period it displays.
 */
export async function listTopSellers(limit = 5): Promise<TopSellerResult> {
  return listTopSellersForSales(undefined, limit);
}

/**
 * Top-selling products **inside one set of sales** (Wave 5B, R-F4).
 *
 * `saleIds` are the sale ids of the displayed period. The ranking measure is the
 * same one everywhere — units sold, then revenue, then product id — so the rank,
 * the sort order and the primary figure always agree.
 */
export async function listTopSellersForSales(
  saleIds: readonly string[] | undefined,
  limit = 5,
): Promise<TopSellerResult> {
  const result = await listSaleLines(saleIds);
  if (result.status === "error") return result;
  const ranked = rankByQuantity(result.lines).slice(0, limit);
  if (ranked.length === 0) return { status: "ok", sellers: [] };

  const supabase = await createClient();
  const sellers: TopSeller[] = [];
  for (const entry of ranked) {
    const { data, error } = await supabase.rpc("get_product", {
      p_product_id: Number(entry.productId),
    });
    const payload = data as {
      product_name?: unknown;
      variant?: unknown;
    } | null;
    if (
      error ||
      !payload ||
      typeof payload.product_name !== "string" ||
      payload.product_name.trim() === ""
    ) {
      return { status: "error" };
    }
    sellers.push({
      ...entry,
      productName: payload.product_name,
      variant: typeof payload.variant === "string" ? payload.variant : null,
    });
  }
  return { status: "ok", sellers };
}
