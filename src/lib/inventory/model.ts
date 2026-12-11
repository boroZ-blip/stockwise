/**
 * Pure Inventory helpers.
 *
 * Nothing here touches Supabase, React or the DOM, so the rules the inventory
 * screens rely on can be unit-tested directly.
 *
 * Sources:
 *  - FR-031 current recorded quantity; FR-044..046 per-product low-stock level
 *    compared "at or below" (BR-02).
 *  - FR-023 product name, brand, variant, selling price, cost, quantity,
 *    supplier; FR-024 one record per variant (BR-01).
 *  - ERD 4.12 Product (`recorded_quantity` and `low_stock_level` are NOT NULL).
 */

/**
 * The fields the list needs, as returned by the `list_products()` RPC
 * (M2.2 §2.3: all twelve keys, role-based nulls). `isLowStock` is computed in
 * the database so Cashier never receives the raw threshold; `updatedAt` is an
 * opaque concurrency token carried as a string, never parsed into a Date.
 */
export type ProductSummary = {
  productId: string;
  productName: string;
  brandName: string | null;
  variant: string;
  sellingPrice: number | null;
  recordedQuantity: number;
  /** Units held from returns (Phase 3); never sellable. */
  quarantinedQuantity: number;
  /** recordedQuantity - quarantinedQuantity (Phase 3.1). */
  sellableQuantity: number;
  /** Null for Cashier: the raw threshold is not in their read projection. */
  lowStockLevel: number | null;
  /** Server-computed low-stock badge on sellable stock (Phase 3.1). */
  isLowStock: boolean;
  /** Optimistic-concurrency token for update_product (D-11). */
  updatedAt: string;
};

/** The fields the detail screen may show (cost/supplier are Owner/Manager only). */
export type ProductDetailRecord = ProductSummary & {
  cost: number | null;
  supplier: string | null;
};

/**
 * A row as PostgREST returns it. `numeric` values arrive as JSON numbers, but
 * strings are accepted too so a driver change cannot silently drop a price.
 */
export type ProductRow = {
  product_id: number | string | null;
  product_name: string | null;
  brand_name: string | null;
  variant: string | null;
  selling_price: number | string | null;
  cost: number | string | null;
  recorded_quantity: number | string | null;
  quarantined_quantity?: number | string | null;
  low_stock_level: number | string | null;
  supplier: string | null;
};

function toFiniteNumber(value: number | string | null | undefined): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function nonEmpty(value: string | null | undefined): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

/**
 * FR-046 / BR-02: a product is low in stock when its sellable quantity is at or
 * below its own configured level. No buffer, threshold or recommendation is
 * added.
 *
 * Phase 3.1: low-stock uses sellable quantity (recorded - quarantined), so
 * quarantined units do not hide a shortage. On-hand (recorded) stays the
 * basis for inventory counts, adjustments and non-sale movements, which
 * measure physical stock.
 *
 * A non-finite value returns `false` rather than pretending the product is
 * either in stock or low: the caller renders the quantity as unknown instead.
 */
export function isLowStock(sellableQuantity: number, lowStockLevel: number): boolean {
  if (!Number.isFinite(sellableQuantity) || !Number.isFinite(lowStockLevel)) return false;
  return sellableQuantity <= lowStockLevel;
}

/** Sellable quantity: on-hand minus quarantined (never below zero). */
export function sellableQuantity(recordedQuantity: number, quarantinedQuantity: number): number {
  if (!Number.isFinite(recordedQuantity) || !Number.isFinite(quarantinedQuantity)) return 0;
  return Math.max(0, recordedQuantity - quarantinedQuantity);
}

/** "Brand • Variant", or the variant alone when no brand is recorded. */
export function productSubtitle(product: Pick<ProductSummary, "brandName" | "variant">): string {
  return [nonEmpty(product.brandName), product.variant].filter(Boolean).join(" • ");
}

/** Case-insensitive product-name matching. Empty query matches everything. */
export function matchesProductName(productName: string, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (needle === "") return true;
  return productName.toLowerCase().includes(needle);
}

/**
 * The three stock states (Wave 5B).
 *
 * `out` and `low` are different problems: an empty product cannot be sold at
 * all. Before this, both were drawn as the server's `is_low_stock` flag, so a
 * product at zero looked identical to a product sitting at its own threshold.
 *
 * The rule is unchanged where it matters: `low` is still "at or below the
 * product's own threshold" (FR-046 / BR-02), and `out` is sellable quantity at
 * or below zero. Quarantined units were already removed from sellable stock.
 */
export type StockState = "out" | "low" | "in";

/** Classify one product without inventing a new threshold. */
export function stockStateFor(product: {
  sellableQuantity: number;
  isLowStock: boolean;
}): StockState {
  if (!Number.isFinite(product.sellableQuantity) || product.sellableQuantity <= 0) return "out";
  return product.isLowStock ? "low" : "in";
}

/** The visible label for a state, so colour is never the only signal. */
export function stockStateLabel(state: StockState): string {
  if (state === "out") return "Out of stock";
  if (state === "low") return "Low stock";
  return "In stock";
}

/**
 * Stock-level bar geometry, relative to the product's own threshold.
 *
 * The scale is twice the threshold (or the sellable quantity when that is
 * larger), so the threshold tick sits at the halfway mark for a product at its
 * limit and the fill reads as "how much stock is left above the line". No
 * percentage is printed anywhere: the bar is a proportion of an internal scale,
 * not a claim about capacity, and capacity is not recorded for a product.
 *
 * Returns null when the threshold is not in this role's projection (Cashier), so
 * the bar can never reveal a level the database withheld.
 */
export function stockLevelBar(product: {
  sellableQuantity: number;
  lowStockLevel: number | null;
}): { fillRatio: number; thresholdRatio: number } | null {
  const threshold = product.lowStockLevel;
  if (threshold === null || !Number.isFinite(threshold) || threshold < 0) return null;
  const sellable = Number.isFinite(product.sellableQuantity)
    ? Math.max(0, product.sellableQuantity)
    : 0;
  const scale = Math.max(threshold * 2, sellable, 1);
  return {
    fillRatio: Math.min(1, sellable / scale),
    thresholdRatio: Math.min(1, threshold / scale),
  };
}

/** Stock-state filters offered above the inventory list (SW-UIX-15 + Wave 5B). */
export type StockFilter = "all" | "out" | "low" | "in-stock";

export const STOCK_FILTERS: readonly { id: StockFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "out", label: "Out of stock" },
  { id: "low", label: "Low stock" },
  { id: "in-stock", label: "In stock" },
];

/**
 * Client-side stock filter over the already-loaded product set.
 *
 * "Low stock" is the server-computed `isLowStock` flag (sellable quantity at or
 * below the product's own level) and "Out of stock" is sellable quantity at or
 * below zero, so the filter uses exactly the rule the status pill shows. No
 * record is fetched, and no role sees a product it did not already receive.
 */
export function filterProductsByStock<T extends { isLowStock: boolean; sellableQuantity: number }>(
  products: readonly T[],
  filter: StockFilter,
): T[] {
  if (filter === "all") return [...products];
  const target: StockState = filter === "in-stock" ? "in" : filter;
  return products.filter((product) => stockStateFor(product) === target);
}

/** Sort orders for the inventory list (Wave 5B). */
export type ProductSort = "default" | "name" | "stock-asc" | "stock-desc";

export const PRODUCT_SORTS: readonly { id: ProductSort; label: string }[] = [
  { id: "default", label: "Default" },
  { id: "name", label: "Name A–Z" },
  { id: "stock-asc", label: "Stock: low to high" },
  { id: "stock-desc", label: "Stock: high to low" },
];

function compareProductId(a: string, b: string): number {
  const left = Number(a);
  const right = Number(b);
  if (Number.isFinite(left) && Number.isFinite(right) && left !== right) return left - right;
  return a.localeCompare(b);
}

function compareName(a: string, b: string): number {
  return a.localeCompare(b, "en", { sensitivity: "base" });
}

/**
 * Deterministic sort. Every order ends with the product id, so two products with
 * the same name or the same quantity always render in the same place instead of
 * following the RPC's incidental order (or the browser's sort stability).
 */
export function sortProducts<T extends { productId: string; productName: string; sellableQuantity: number }>(
  products: readonly T[],
  sort: ProductSort,
): T[] {
  const sorted = [...products];
  const byIdentity = (a: T, b: T) =>
    compareName(a.productName, b.productName) || compareProductId(a.productId, b.productId);

  switch (sort) {
    case "name":
      return sorted.sort(byIdentity);
    case "stock-asc":
      return sorted.sort(
        (a, b) => a.sellableQuantity - b.sellableQuantity || byIdentity(a, b),
      );
    case "stock-desc":
      return sorted.sort(
        (a, b) => b.sellableQuantity - a.sellableQuantity || byIdentity(a, b),
      );
    default:
      return sorted;
  }
}

/**
 * Local filtering over the already-fetched product set.
 *
 * The store keeps roughly 30–50 products (RDR §1.3.1), so filtering in memory
 * avoids a request per keystroke without changing which records are eligible:
 * the server query is already RLS-scoped to what this account may read.
 *
 * DEF-01: the approved search filters by product name, brand **and** variant
 * (INVENTORY_READINESS_ASSESSMENT §3, item 3), case-insensitively. Each field is
 * tested on its own, so a query never matches across a field boundary.
 */
export function filterProductsByName<
  T extends { productName: string; brandName?: string | null; variant?: string | null },
>(products: readonly T[], query: string): T[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return [...products];
  return products.filter((product) =>
    [product.productName, product.brandName, product.variant].some(
      (field) => typeof field === "string" && field.toLowerCase().includes(needle),
    ),
  );
}

function groupDigits(plain: string): string {
  return plain.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * Pesos as the approved exports draw them: "₱1,250" when whole, "₱1,250.50"
 * when cents exist. A missing price renders as an em dash, never as zero.
 */
export function formatPeso(amount: number | null): string {
  if (amount === null || !Number.isFinite(amount)) return "—";

  const rounded = Math.round(amount * 100) / 100;
  const negative = rounded < 0;
  const absolute = Math.abs(rounded);
  const hasCents = Math.round(absolute * 100) % 100 !== 0;
  const [whole, cents] = absolute.toFixed(hasCents ? 2 : 0).split(".");

  return `${negative ? "-" : ""}₱${groupDigits(whole)}${cents ? `.${cents}` : ""}`;
}

/** Quantities as integers with grouping; a missing value is never shown as 0. */
export function formatQuantity(quantity: number | null): string {
  if (quantity === null || !Number.isFinite(quantity)) return "—";
  const rounded = Math.round(quantity);
  return `${rounded < 0 ? "-" : ""}${groupDigits(String(Math.abs(rounded)))}`;
}

/** Map a row to the list shape, or reject it rather than fabricate a quantity. */
export function toProductSummary(row: ProductRow): ProductSummary | null {
  const productName = nonEmpty(row.product_name);
  const variant = nonEmpty(row.variant);
  const recordedQuantity = toFiniteNumber(row.recorded_quantity);
  const quarantinedQuantity = toFiniteNumber(row.quarantined_quantity ?? 0) ?? 0;
  const lowStockLevel = toFiniteNumber(row.low_stock_level);

  if (productName === null || variant === null) return null;
  // Both columns are NOT NULL in the approved schema; a row without them is not
  // displayed instead of being coerced to a misleading zero.
  if (recordedQuantity === null || lowStockLevel === null) return null;
  if (row.product_id === null || row.product_id === undefined) return null;

  return {
    productId: String(row.product_id),
    productName,
    brandName: nonEmpty(row.brand_name),
    variant,
    sellingPrice: toFiniteNumber(row.selling_price),
    recordedQuantity,
    quarantinedQuantity,
    sellableQuantity: sellableQuantity(recordedQuantity, quarantinedQuantity),
    lowStockLevel,
    isLowStock: isLowStock(sellableQuantity(recordedQuantity, quarantinedQuantity), lowStockLevel),
    updatedAt: "",
  };
}

export function toProductDetail(row: ProductRow): ProductDetailRecord | null {
  const summary = toProductSummary(row);
  if (!summary) return null;

  return {
    ...summary,
    cost: toFiniteNumber(row.cost),
    supplier: nonEmpty(row.supplier),
  };
}

// ---------------------------------------------------------------------------
// M2.2 RPC payload parsing (fail-closed).
//
// Every RPC payload is treated as untrusted: all twelve documented keys must
// be present with the correct types, otherwise the product is rejected (null)
// instead of being half-rendered. Unknown extra keys are ignored.
// updated_at stays an opaque string.
// ---------------------------------------------------------------------------

export type ProductRpcPayload = {
  productId: string;
  productName: string;
  brandName: string | null;
  variant: string;
  sellingPrice: number | null;
  recordedQuantity: number;
  quarantinedQuantity: number;
  lowStockLevel: number | null;
  isLowStock: boolean;
  cost: number | null;
  supplier: string | null;
  updatedAt: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Prices accept number | string | null (driver-tolerant), like M1. */
function rpcNumber(value: unknown): number | null | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

/** Parse one RPC product object, or reject it (null) on any contract breach. */
export function parseProductRpcPayload(value: unknown): ProductRpcPayload | null {
  if (!isRecord(value)) return null;
  for (const key of [
    "product_id", "product_name", "brand_name", "variant", "selling_price",
    "recorded_quantity", "quarantined_quantity", "low_stock_level", "is_low_stock", "cost", "supplier",
    "updated_at",
  ]) {
    if (!(key in value)) return null;
  }

  const productId = value.product_id;
  if (typeof productId !== "number" && typeof productId !== "string") return null;
  if (typeof value.product_name !== "string" || value.product_name.trim() === "") return null;
  if (typeof value.variant !== "string" || value.variant.trim() === "") return null;
  if (typeof value.is_low_stock !== "boolean") return null;
  if (typeof value.updated_at !== "string" || value.updated_at.trim() === "") return null;

  const recordedQuantity = rpcNumber(value.recorded_quantity);
  if (recordedQuantity === null || recordedQuantity === undefined) return null;
  const quarantinedQuantity = rpcNumber(value.quarantined_quantity);
  if (quarantinedQuantity === null || quarantinedQuantity === undefined) return null;

  const sellingPrice = rpcNumber(value.selling_price);
  const lowStockLevel = rpcNumber(value.low_stock_level);
  const cost = rpcNumber(value.cost);
  if (sellingPrice === undefined || lowStockLevel === undefined || cost === undefined) return null;

  const brandName = value.brand_name;
  const supplier = value.supplier;
  if (brandName !== null && typeof brandName !== "string") return null;
  if (supplier !== null && typeof supplier !== "string") return null;

  return {
    productId: String(productId),
    productName: value.product_name,
    brandName: typeof brandName === "string" ? nonEmpty(brandName) : null,
    variant: value.variant,
    sellingPrice,
    recordedQuantity,
    quarantinedQuantity,
    lowStockLevel,
    isLowStock: value.is_low_stock,
    cost,
    supplier: typeof supplier === "string" ? nonEmpty(supplier) : null,
    updatedAt: value.updated_at,
  };
}

export function toProductSummaryRpc(payload: ProductRpcPayload): ProductSummary {
  const { productId, productName, brandName, variant, sellingPrice, recordedQuantity, quarantinedQuantity, lowStockLevel, isLowStock, updatedAt } = payload;
  return { productId, productName, brandName, variant, sellingPrice, recordedQuantity, quarantinedQuantity, sellableQuantity: sellableQuantity(recordedQuantity, quarantinedQuantity), lowStockLevel, isLowStock, updatedAt };
}

export function toProductDetailRpc(payload: ProductRpcPayload): ProductDetailRecord {
  return { ...toProductSummaryRpc(payload), cost: payload.cost, supplier: payload.supplier };
}
