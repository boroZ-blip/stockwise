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
  /** Null for Cashier: the raw threshold is not in their read projection. */
  lowStockLevel: number | null;
  /** Server-computed low-stock badge (M2.2 §2.3). */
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
 * FR-046 / BR-02: a product is low in stock when its recorded quantity is at or
 * below its own configured level. No buffer, threshold or recommendation is
 * added.
 *
 * A non-finite value returns `false` rather than pretending the product is
 * either in stock or low: the caller renders the quantity as unknown instead.
 */
export function isLowStock(recordedQuantity: number, lowStockLevel: number): boolean {
  if (!Number.isFinite(recordedQuantity) || !Number.isFinite(lowStockLevel)) return false;
  return recordedQuantity <= lowStockLevel;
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
 * Local filtering over the already-fetched product set.
 *
 * The store keeps roughly 30–50 products (RDR §1.3.1), so filtering in memory
 * avoids a request per keystroke without changing which records are eligible:
 * the server query is already RLS-scoped to what this account may read.
 */
export function filterProductsByName<T extends { productName: string }>(
  products: readonly T[],
  query: string,
): T[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return [...products];
  return products.filter((product) => product.productName.toLowerCase().includes(needle));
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
    lowStockLevel,
    isLowStock: isLowStock(recordedQuantity, lowStockLevel),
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
    "recorded_quantity", "low_stock_level", "is_low_stock", "cost", "supplier",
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
    lowStockLevel,
    isLowStock: value.is_low_stock,
    cost,
    supplier: typeof supplier === "string" ? nonEmpty(supplier) : null,
    updatedAt: value.updated_at,
  };
}

export function toProductSummaryRpc(payload: ProductRpcPayload): ProductSummary {
  const { productId, productName, brandName, variant, sellingPrice, recordedQuantity, lowStockLevel, isLowStock, updatedAt } = payload;
  return { productId, productName, brandName, variant, sellingPrice, recordedQuantity, lowStockLevel, isLowStock, updatedAt };
}

export function toProductDetailRpc(payload: ProductRpcPayload): ProductDetailRecord {
  return { ...toProductSummaryRpc(payload), cost: payload.cost, supplier: payload.supplier };
}
