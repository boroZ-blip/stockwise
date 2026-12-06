/**
 * M3 stock-movement read model (read-only).
 *
 * Movement history is readable by every active account under the existing
 * `stock_movement_select_active_account` RLS policy (all four roles), so the
 * reads use the cookie-bound server client exactly like the M1 product reads
 * did. No write path, no dedicated migration, and no new write function is
 * introduced here — the adjustment/count workflow awaits the unresolved design
 * decisions documented in M3_STOCK_MOVEMENT_READINESS.md (U-1…U-5).
 */

import { createClient } from "@/lib/supabase/server";

export const MOVEMENT_TYPES = [
  "received",
  "damaged",
  "missing",
  "adjustment",
  "sale",
] as const;

export type MovementType = (typeof MOVEMENT_TYPES)[number];

/**
 * One history row. `quantity` is the stored integer as-is: no sign convention
 * is applied or invented by this read layer (readiness note U-1). The
 * sensitive `supplier` / `purchase_cost` / `reference_number` columns are
 * deliberately **not** selected: U-5 is unresolved, and this milestone keeps
 * them out of the read surface entirely rather than gating them in React only.
 */
export type StockMovement = {
  movementId: string;
  productId: string;
  productName: string;
  productVariant: string | null;
  movementType: MovementType;
  quantity: number;
  movementDatetime: string;
  recordedBy: string;
  /** Recorder display label where RLS permits resolving it (best-effort). */
  recordedByLabel: string;
  reason: string | null;
};

export type MovementListResult =
  | { status: "ok"; movements: StockMovement[] }
  | { status: "error" };

type MovementRow = {
  movement_id: number | string | null;
  product_id: number | string | null;
  movement_type: string | null;
  quantity: number | string | null;
  movement_datetime: string | null;
  recorded_by: string | null;
  reason: string | null;
  // PostgREST returns the joined product as an array; some drivers as an
  // object. Both shapes are normalized to the first entry.
  product:
    | { product_name: string | null; variant: string | null }
    | { product_name: string | null; variant: string | null }[]
    | null;
};

function joinedProduct(
  row: MovementRow,
): { product_name: string | null; variant: string | null } | null {
  if (Array.isArray(row.product)) return row.product[0] ?? null;
  return row.product;
}

function finiteNumber(value: number | string | null | undefined): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** Fail-closed row mapper: any malformed row is rejected, never coerced. */
export function toStockMovement(row: MovementRow): StockMovement | null {
  if (row.movement_id === null || row.movement_id === undefined) return null;
  if (row.product_id === null || row.product_id === undefined) return null;
  if (!MOVEMENT_TYPES.includes(row.movement_type as MovementType)) return null;

  const quantity = finiteNumber(row.quantity);
  const product = joinedProduct(row);
  const productName = product?.product_name;
  if (quantity === null) return null;
  if (typeof productName !== "string" || productName.trim() === "") return null;
  if (typeof row.movement_datetime !== "string" || row.movement_datetime.trim() === "") return null;
  if (typeof row.recorded_by !== "string" || row.recorded_by.trim() === "") return null;

  const variant = product?.variant;

  return {
    movementId: String(row.movement_id),
    productId: String(row.product_id),
    productName,
    productVariant: typeof variant === "string" && variant.trim() !== "" ? variant : null,
    movementType: row.movement_type as MovementType,
    quantity,
    movementDatetime: row.movement_datetime,
    recordedBy: row.recorded_by,
    recordedByLabel: "Recorded user",
    reason: typeof row.reason === "string" && row.reason.trim() !== "" ? row.reason : null,
  };
}

/**
 * Plain movement columns only — no embedded `product(...)` join.
 *
 * M2 Phase C revoked direct SELECT on `public.product` from `authenticated`,
 * so a PostgREST embed (`product(product_name, variant)`) fails with 42501
 * "permission denied for table product" even though the movement rows
 * themselves are readable. Product names/variants are instead resolved
 * through the approved `get_product()` SECURITY DEFINER RPC (same RPC path
 * as product detail), which enforces per-role projection server-side.
 */
const MOVEMENT_SELECT =
  "movement_id, product_id, movement_type, quantity, movement_datetime, recorded_by, reason";

type MovementBaseRow = Omit<MovementRow, "product">;

/** Resolve product display fields for the given movement rows via RPC. */
async function resolveProductNames(
  supabase: Awaited<ReturnType<typeof createClient>>,
  rows: MovementBaseRow[],
): Promise<Map<string, { product_name: string; variant: string | null }> | null> {
  const ids = [...new Set(rows.map((r) => String(r.product_id)))];
  const names = new Map<string, { product_name: string; variant: string | null }>();
  const results = await Promise.all(
    ids.map((id) => supabase.rpc("get_product", { p_product_id: Number(id) })),
  );
  for (let i = 0; i < ids.length; i++) {
    const res = results[i];
    const data = res?.data as {
      product_name?: unknown;
      variant?: unknown;
    } | null | undefined;
    if (res?.error || !data || typeof data.product_name !== "string" || data.product_name.trim() === "") {
      return null;
    }
    names.set(ids[i], {
      product_name: data.product_name,
      variant: typeof data.variant === "string" ? data.variant : null,
    });
  }
  return names;
}

async function fetchMovements(
  supabase: Awaited<ReturnType<typeof createClient>>,
  query: (from: ReturnType<typeof supabase.from>) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<MovementListResult> {
  const { data, error } = await query(supabase.from("stock_movement"));
  if (error || !Array.isArray(data)) return { status: "error" };
  const rows = data as MovementBaseRow[];
  const names = await resolveProductNames(supabase, rows);
  if (!names) return { status: "error" };
  const movements = rows
    .map((row) => toStockMovement({ ...row, product: names.get(String(row.product_id)) ?? null }))
    .filter((m): m is StockMovement => m !== null);
  if (movements.length !== rows.length) return { status: "error" };
  await attachRecorderLabels(supabase, movements);
  return { status: "ok", movements };
}

/**
 * Attach recorder display labels from one batched user_account lookup.
 * RLS governs which accounts resolve (`user_account_select_self` / `_managed`);
 * unresolved recorders keep the generic "Recorded user" label — attribution
 * degrades gracefully instead of failing the list. Never gates the result.
 */
async function attachRecorderLabels(
  supabase: Awaited<ReturnType<typeof createClient>>,
  movements: StockMovement[],
): Promise<void> {
  const ids = [...new Set(movements.map((m) => m.recordedBy))];
  if (ids.length === 0) return;

  const { data } = await supabase
    .from("user_account")
    .select("user_id, username")
    .in("user_id", ids);

  if (!Array.isArray(data)) return;
  const labels = new Map<string, string>();
  for (const row of data) {
    const id = (row as { user_id?: unknown }).user_id;
    const username = (row as { username?: unknown }).username;
    if (typeof id === "string" && typeof username === "string" && username.trim() !== "") {
      labels.set(id, username);
    }
  }
  for (const movement of movements) {
    const label = labels.get(movement.recordedBy);
    if (label) movement.recordedByLabel = label;
  }
}

/** Newest-first movement history across products, RLS-scoped to the caller. */
export async function listMovements(limit = 100): Promise<MovementListResult> {
  const supabase = await createClient();
  return fetchMovements(supabase, (from) =>
    from
      .select(MOVEMENT_SELECT)
      .order("movement_datetime", { ascending: false })
      .order("movement_id", { ascending: false })
      .limit(limit) as unknown as PromiseLike<{ data: unknown; error: unknown }>,
  );
}

/** Movement history for one product, newest-first. */
export async function listProductMovements(productId: string): Promise<MovementListResult> {
  const supabase = await createClient();
  return fetchMovements(supabase, (from) =>
    from
      .select(MOVEMENT_SELECT)
      .eq("product_id", productId)
      .order("movement_datetime", { ascending: false })
      .order("movement_id", { ascending: false }) as unknown as PromiseLike<{
      data: unknown;
      error: unknown;
    }>,
  );
}
