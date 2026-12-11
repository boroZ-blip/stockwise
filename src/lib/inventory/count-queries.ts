/**
 * Inventory count + adjustment read queries.
 *
 * Phase 1 (M-3): count reads go through the role-gated SECURITY DEFINER
 * RPCs `list_inventory_counts()` / `get_inventory_count()`
 * (Owner/Manager/Inventory Staff; Cashier denied server-side with 42501).
 * Direct table SELECT was revoked — no `from("inventory_count")` or
 * `from("count_line")` client read remains. `authorization` and
 * `inventory_adjustment` are Owner/Manager-only in RLS, so the adjustment
 * request list goes through the `list_adjustment_requests()` SECURITY
 * DEFINER RPC (staff see their own, Owner/Manager see all).
 * Product names always resolve through the `get_product()` RPC because the
 * product table itself is revoked (M2 Phase C).
 */

import { createClient } from "@/lib/supabase/server";

export type CountSummary = {
  countId: string;
  countDate: string;
  countDatetime: string | null;
  recordedBy: string;
  lines: number;
};

export type CountDetailLine = {
  countLineId: string;
  productId: string;
  productName: string;
  productVariant: string | null;
  systemQuantity: number;
  countedQuantity: number;
  difference: number;
};

export type CountDetail = {
  countId: string;
  countDate: string;
  countDatetime: string | null;
  recordedBy: string;
  lines: CountDetailLine[];
};

export type AdjustmentRequest = {
  authorizationId: string;
  countLineId: string;
  countId: string;
  countDate: string;
  productId: string;
  productName: string;
  productVariant: string | null;
  systemQuantity: number;
  countedQuantity: number;
  difference: number;
  reason: string | null;
  status: string;
  requestDatetime: string;
  decisionDatetime: string | null;
  requestedBy: string | null;
};

type CountRow = {
  count_id: number | string | null;
  count_date: string | null;
  count_datetime?: string | null;
  recorded_by: string | null;
  count_line?: { count_line_id: number | string }[] | null;
};

type CountLineRow = {
  count_line_id: number | string | null;
  count_id: number | string | null;
  product_id: number | string | null;
  system_quantity: number | string | null;
  counted_quantity: number | string | null;
  difference: number | string | null;
};

function finiteNumber(value: number | string | null | undefined): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

async function resolveProductNames(
  supabase: Awaited<ReturnType<typeof createClient>>,
  productIds: string[],
): Promise<Map<string, { product_name: string; variant: string | null }> | null> {
  const names = new Map<string, { product_name: string; variant: string | null }>();
  const results = await Promise.all(
    productIds.map((id) => supabase.rpc("get_product", { p_product_id: Number(id) })),
  );
  for (let i = 0; i < productIds.length; i++) {
    const res = results[i];
    const data = res?.data as { product_name?: unknown; variant?: unknown } | null | undefined;
    if (res?.error || !data || typeof data.product_name !== "string" || data.product_name.trim() === "") {
      return null;
    }
    names.set(productIds[i], {
      product_name: data.product_name,
      variant: typeof data.variant === "string" ? data.variant : null,
    });
  }
  return names;
}

/** Recent inventory counts, newest first (role-gated RPC). */
export async function listInventoryCounts(
  limit = 20,
): Promise<{ status: "ok"; counts: CountSummary[] } | { status: "error" }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_inventory_counts", { p_limit: limit });
  if (error || !Array.isArray(data)) return { status: "error" };

  const counts: CountSummary[] = [];
  for (const row of data as CountRow[]) {
    if (row.count_id === null || row.count_id === undefined) return { status: "error" };
    if (typeof row.count_date !== "string" || row.count_date.trim() === "") return { status: "error" };
    if (typeof row.recorded_by !== "string" || row.recorded_by.trim() === "") return { status: "error" };
    const lines = finiteNumber((row as { line_count?: unknown }).line_count as number | string | null);
    if (lines === null) return { status: "error" };
    counts.push({
      countId: String(row.count_id),
      countDate: row.count_date,
      countDatetime: typeof row.count_datetime === "string" ? row.count_datetime : null,
      recordedBy: row.recorded_by,
      lines,
    });
  }
  return { status: "ok", counts };
}

/** One count with its discrepancy lines (I07, via `get_inventory_count`). */
export async function getCountDetail(
  countId: string,
): Promise<
  { status: "ok"; count: CountDetail } | { status: "not-found" } | { status: "error" }
> {
  const supabase = await createClient();
  const { data: countData, error: countError } = await supabase.rpc("get_inventory_count", {
    p_count_id: Number(countId),
  });
  if (countError) return { status: "error" };
  if (!countData) return { status: "not-found" };

  const payload = countData as { lines?: unknown } & CountRow;
  const header = payload;
  if (header.count_id === null || header.count_id === undefined) return { status: "error" };
  if (typeof header.count_date !== "string" || typeof header.recorded_by !== "string") {
    return { status: "error" };
  }
  if (!Array.isArray(payload.lines)) return { status: "error" };
  const rows = payload.lines as CountLineRow[];
  const productIds = [...new Set(rows.map((r) => String(r.product_id)))];
  const names = await resolveProductNames(supabase, productIds);
  if (!names) return { status: "error" };

  const lines: CountDetailLine[] = [];
  for (const row of rows) {
    const system = finiteNumber(row.system_quantity);
    const counted = finiteNumber(row.counted_quantity);
    const difference = finiteNumber(row.difference);
    if (
      row.count_line_id === null || row.count_line_id === undefined ||
      row.product_id === null || row.product_id === undefined ||
      system === null || counted === null || difference === null
    ) {
      return { status: "error" };
    }
    const product = names.get(String(row.product_id));
    if (!product) return { status: "error" };
    lines.push({
      countLineId: String(row.count_line_id),
      productId: String(row.product_id),
      productName: product.product_name,
      productVariant: product.variant,
      systemQuantity: system,
      countedQuantity: counted,
      difference,
    });
  }

  return {
    status: "ok",
    count: {
      countId: String(header.count_id),
      countDate: header.count_date,
      countDatetime: typeof header.count_datetime === "string" ? header.count_datetime : null,
      recordedBy: header.recorded_by,
      lines,
    },
  };
}

/** Adjustment requests visible to the caller via the read RPC. */
export async function listAdjustmentRequests(): Promise<
  { status: "ok"; requests: AdjustmentRequest[] } | { status: "error" }
> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_adjustment_requests");
  if (error || !Array.isArray(data)) return { status: "error" };

  const requests: AdjustmentRequest[] = [];
  for (const row of data as Record<string, unknown>[]) {
    const ids = [row.authorization_id, row.count_line_id, row.count_id];
    if (ids.some((v) => typeof v !== "number" && typeof v !== "string")) return { status: "error" };
    if (typeof row.count_date !== "string" || row.count_date.trim() === "") return { status: "error" };
    if (typeof row.product_name !== "string" || row.product_name.trim() === "") return { status: "error" };
    if (typeof row.status !== "string" || row.status.trim() === "") return { status: "error" };
    if (typeof row.request_datetime !== "string" || row.request_datetime.trim() === "") {
      return { status: "error" };
    }
    const system = finiteNumber(row.system_quantity as number | string | null);
    const counted = finiteNumber(row.counted_quantity as number | string | null);
    const difference = finiteNumber(row.difference as number | string | null);
    if (system === null || counted === null || difference === null) return { status: "error" };
    requests.push({
      authorizationId: String(row.authorization_id),
      countLineId: String(row.count_line_id),
      countId: String(row.count_id),
      countDate: row.count_date,
      productId: String(row.product_id),
      productName: row.product_name,
      productVariant: typeof row.product_variant === "string" ? row.product_variant : null,
      systemQuantity: system,
      countedQuantity: counted,
      difference,
      reason: typeof row.reason === "string" ? row.reason : null,
      status: row.status,
      requestDatetime: row.request_datetime,
      decisionDatetime:
        typeof row.decision_datetime === "string" ? row.decision_datetime : null,
      requestedBy: typeof row.requested_by === "string" ? row.requested_by : null,
    });
  }
  return { status: "ok", requests };
}
