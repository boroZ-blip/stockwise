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

/** Start of the current UTC day (inclusive lower bound for "today"). */
export function startOfTodayUtc(now = new Date()): string {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  ).toISOString();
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

/** Today's sales (UTC day boundary), RLS-scoped to the caller. */
export async function listTodaySales(now = new Date()): Promise<SalesResult> {
  return listSalesSince(startOfTodayUtc(now));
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

/** Every sale line item the caller may read (RLS-scoped). */
export async function listSaleLines(): Promise<SaleLineResult> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sale_line_item")
    .select("product_id, quantity, line_total, sale_id")
    .order("sale_id", { ascending: false });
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
 * Top-selling products with display names resolved via `get_product()`.
 * Fails closed: any unresolvable product returns `{ status: "error" }`.
 */
export async function listTopSellers(limit = 5): Promise<
  { status: "ok"; sellers: TopSeller[] } | { status: "error" }
> {
  const result = await listSaleLines();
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
