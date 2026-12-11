/**
 * Stockwise AI — authorized fact gathering.
 *
 * Every read here uses the cookie-bound server client, so the database applies
 * the signed-in account's own RLS policies. The assistant never receives a
 * service-role client, never runs generated SQL, and never widens a projection
 * itself:
 *  - products come from `list_products()` (M2.2 role projection: cost, supplier
 *    and the raw low-stock level are null for roles that may not see them);
 *  - recorded product cost is fetched only for a role that holds `finance.view`
 *    (Owner only, D2-1) and only for the financial intent. The database already
 *    returns `null` costs to every other role, so this is belt-and-braces, not
 *    the only control: a Manager's fact set never contains a cost at all;
 *  - sales are read through the `sale` / `sale_line_item` policies, which are
 *    `can_read_sale` — Owner/Manager see all, a Cashier sees only their own;
 *  - movements and count sessions/lines use the Phase 1 (M-3) role-gated
 *    read RPCs (`list_stock_movements`, `list_inventory_counts`,
 *    `get_inventory_count`); Cashier is denied server-side, so the assistant
 *    never receives general movement/count data for a Cashier caller.
 *
 * The AI answers only with what this module returns, so a prompt cannot reach
 * data the role could not already read on its own screens.
 */

import { can, type Role } from "@/lib/auth/roles";
import { listProductCosts, listProducts } from "@/lib/inventory/queries";
import { listMovements, type StockMovement } from "@/lib/inventory/movements";
import { listTopSellers, summarizeSales, listTodaySales } from "@/lib/reports/queries";
import { createClient } from "@/lib/supabase/server";

export type ProductFact = {
  productId: string;
  name: string;
  brand: string | null;
  variant: string;
  /** Sellable quantity (available to sell). */
  quantity: number;
  /** Physical on-hand quantity. */
  onHandQuantity: number;
  /** Quarantined quantity (unavailable for sale). */
  quarantinedQuantity: number;
  /** Null when the role's projection withholds the raw threshold. */
  lowStockLevel: number | null;
  isLowStock: boolean;
  sellingPrice: number | null;
  cost: number | null;
  supplier: string | null;
};

export type SalesFacts =
  | {
      available: true;
      scope: "all" | "own";
      todayCount: number;
      todayTotal: number;
      topSellers: { name: string; variant: string | null; quantity: number; revenue: number; saleCount: number }[];
    }
  | { available: false; reason: "not-permitted" | "unavailable" };

export type CountDiffFact = {
  productId: string;
  systemQuantity: number | null;
  countedQuantity: number;
  difference: number | null;
};

export type AiFacts = {
  role: Role;
  products: { available: true; items: ProductFact[] } | { available: false };
  sales: SalesFacts;
  movements: { available: true; items: StockMovement[] } | { available: false };
  counts: { sessions: number; differences: CountDiffFact[]; available: boolean };
};

function finite(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** Movement types that FR-106 treats as unusual activity for review. */
export const UNUSUAL_MOVEMENT_TYPES = ["damaged", "missing", "adjustment"] as const;

function isCountDiff(value: unknown): value is CountDiffFact {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return row.product_id !== undefined && finite(row.counted_quantity) !== null;
}

/**
 * Gather every fact the assistant may use for this request.
 * `wantSales`/`wantMovements` avoid needless reads for intents that never use them.
 */
export async function collectFacts(
  role: Role,
  options: {
    wantSales: boolean;
    wantMovements: boolean;
    wantProducts?: boolean;
    /** D2-1: recorded costs, only ever requested for the Owner financial intent. */
    wantFinancials?: boolean;
  },
): Promise<AiFacts> {
  const wantProducts = options.wantProducts ?? true;
  const wantCosts = options.wantFinancials === true && can(role, "finance.view");

  const productsPromise = wantProducts ? listProducts() : Promise.resolve(null);
  const costsPromise = wantCosts ? listProductCosts() : Promise.resolve(null);
  const salesPromise = options.wantSales ? collectSales(role) : Promise.resolve<SalesFacts>({ available: false, reason: "not-permitted" });
  const movementsPromise = options.wantMovements ? listMovements(30) : Promise.resolve(null);
  const countsPromise = options.wantMovements ? collectCounts() : Promise.resolve({ sessions: 0, differences: [], available: false });

  const [productsResult, sales, movementsResult, counts, costs] = await Promise.all([
    productsPromise,
    salesPromise,
    movementsPromise,
    countsPromise,
    costsPromise,
  ]);

  const products: AiFacts["products"] =
    productsResult === null
      ? { available: false }
      : productsResult.status === "ok"
        ? {
            available: true,
            items: productsResult.products.map((p) => ({
              productId: p.productId,
              name: p.productName,
              brand: p.brandName,
              variant: p.variant,
              quantity: p.sellableQuantity,
              onHandQuantity: p.recordedQuantity,
              quarantinedQuantity: p.quarantinedQuantity,
              lowStockLevel: p.lowStockLevel,
              isLowStock: p.isLowStock,
              sellingPrice: p.sellingPrice,
              // D2-1: present only when this role was allowed to fetch it (Owner).
              cost: costs?.get(p.productId) ?? null,
              supplier: null,
            })),
          }
        : { available: false };

  const movements: AiFacts["movements"] =
    movementsResult === null
      ? { available: false }
      : movementsResult.status === "ok"
        ? { available: true, items: movementsResult.movements }
        : { available: false };

  return { role, products, sales, movements, counts };
}

/** Sales facts, already scoped by RLS. Never queried for Inventory Staff. */
async function collectSales(role: Role): Promise<SalesFacts> {
  if (role === "Inventory Staff") return { available: false, reason: "not-permitted" };

  const [todayResult, topResult] = await Promise.all([listTodaySales(), listTopSellers(5)]);
  if (todayResult.status !== "ok") return { available: false, reason: "unavailable" };

  const summary = summarizeSales(todayResult.sales);
  const topSellers =
    topResult.status === "ok"
      ? topResult.sellers.map((s) => ({
          name: s.productName,
          variant: s.variant,
          quantity: s.totalQuantity,
          revenue: s.totalRevenue,
          saleCount: s.saleCount,
        }))
      : [];

  return {
    available: true,
    scope: role === "Cashier" ? "own" : "all",
    todayCount: summary.count,
    todayTotal: summary.total,
    topSellers,
  };
}

/** Count sessions and recorded-vs-counted differences (FR-106). */
async function collectCounts(): Promise<{ sessions: number; differences: CountDiffFact[]; available: boolean }> {
  const supabase = await createClient();

  const listResult = await supabase.rpc("list_inventory_counts", { p_limit: 50 });
  if (listResult.error || !Array.isArray(listResult.data)) {
    return { sessions: 0, differences: [], available: false };
  }

  const counts = listResult.data as { count_id?: unknown }[];
  if (counts.length === 0) {
    return { sessions: 0, differences: [], available: true };
  }

  const latestId = typeof counts[0]?.count_id === "number" || typeof counts[0]?.count_id === "string"
    ? Number(counts[0].count_id)
    : null;
  if (latestId === null || Number.isNaN(latestId)) {
    return { sessions: counts.length, differences: [], available: false };
  }

  const detailResult = await supabase.rpc("get_inventory_count", { p_count_id: latestId });
  const lines = (detailResult.data as { lines?: unknown } | null)?.lines;
  if (detailResult.error || !Array.isArray(lines)) {
    return { sessions: counts.length, differences: [], available: false };
  }

  const differences: CountDiffFact[] = [];
  for (const row of lines) {
    if (!isCountDiff(row)) continue;
    const record = row as Record<string, unknown>;
    const productId = record.product_id;
    if (productId === undefined || productId === null) continue;
    const difference = finite(record.difference);
    if (difference === null || difference === 0) continue;
    differences.push({
      productId: String(productId),
      systemQuantity: finite(record.system_quantity),
      countedQuantity: Number(record.counted_quantity),
      difference,
    });
  }

  return { sessions: counts.length, differences, available: true };
}
