/**
 * Inventory read queries (M2.2 read-RPC path).
 *
 * Reads go through the `list_products()` / `get_product()` SECURITY DEFINER
 * functions so the database enforces the per-role projection (M2.2 §2.3):
 * restricted fields are null-provisional at the API boundary, not merely
 * hidden in React. No direct-table read remains here; the cookie-bound server
 * client is used, and no service-role client exists in this module.
 *
 * Payloads are treated as untrusted and validated fail-closed (model.ts):
 * any contract breach returns `{ status: "error" }`, never a partial product.
 */

import { createClient } from "@/lib/supabase/server";
import {
  parseProductRpcPayload,
  toProductDetailRpc,
  toProductSummaryRpc,
  type ProductDetailRecord,
  type ProductSummary,
} from "@/lib/inventory/model";

export type ProductListResult =
  | { status: "ok"; products: ProductSummary[] }
  | { status: "error" };

export type ProductDetailResult =
  | { status: "ok"; product: ProductDetailRecord }
  | { status: "not-found" }
  | { status: "error" };

/** Every product this account may read, in the RPC's deterministic order. */
export async function listProducts(): Promise<ProductListResult> {
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("list_products");

  if (error || !Array.isArray(data)) return { status: "error" };

  const products = data
    .map(parseProductRpcPayload)
    .filter((payload): payload is NonNullable<typeof payload> => payload !== null)
    .map(toProductSummaryRpc);

  // Fail closed: a payload element the RPC returned but we cannot interpret
  // means the response no longer matches the contract — do not render a
  // silently incomplete inventory.
  if (products.length !== data.length) return { status: "error" };

  return { status: "ok", products };
}

/**
 * Recorded product costs, for the Owner-only financial path (D2-1).
 *
 * `list_products()` returns `cost` only to an Owner; every other caller —
 * including the Manager — receives `null`, so this cannot become a side door.
 * Returns `null` when the RPC fails so the caller can say "unavailable" rather
 * than silently implying that no cost is recorded.
 */
export async function listProductCosts(): Promise<Map<string, number> | null> {
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("list_products");

  if (error || !Array.isArray(data)) return null;

  const costs = new Map<string, number>();
  for (const row of data) {
    if (typeof row !== "object" || row === null) return null;
    const record = row as Record<string, unknown>;
    const id = record.product_id;
    if (typeof id !== "number" && typeof id !== "string") return null;
    const raw = record.cost;
    if (typeof raw === "number" && Number.isFinite(raw)) {
      costs.set(String(id), raw);
    } else if (typeof raw === "string" && raw.trim() !== "" && Number.isFinite(Number(raw))) {
      costs.set(String(id), Number(raw));
    }
  }
  return costs;
}

/** One product by id via `get_product()`. `P0002` maps to not-found. */
export async function getProduct(productId: string): Promise<ProductDetailResult> {
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("get_product", {
    p_product_id: Number(productId),
  });

  if (error) {
    return { status: error.code === "P0002" ? "not-found" : "error" };
  }
  if (data === null || data === undefined) return { status: "not-found" };

  const payload = parseProductRpcPayload(data);
  if (payload === null) return { status: "error" };

  return { status: "ok", product: toProductDetailRpc(payload) };
}
