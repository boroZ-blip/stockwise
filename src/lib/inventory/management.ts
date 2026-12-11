/**
 * M2 product-management form model: validation, RPC parameter building, and
 * result mapping.
 *
 * Pure functions (no Supabase, no React), unit-tested directly. Rules mirror
 * the RPC's server-side validation (M2 design §3.4); the database remains
 * authoritative. No quantity field exists anywhere in this module: the
 * create/edit workflows never accept or submit one (D-8).
 */

export type ProductFormValues = {
  productName: string;
  brandName: string;
  variant: string;
  sellingPrice: string;
  cost: string;
  lowStockLevel: string;
  supplier: string;
};

/** The seven editable product fields the RPC accepts (no quantity, ever). */
export type ProductRpcInput = {
  productName: string;
  brandName: string | null;
  variant: string;
  sellingPrice: number | null;
  cost: number | null;
  lowStockLevel: number;
  supplier: string | null;
};

export type ProductFormErrors = Partial<Record<keyof ProductFormValues, string>>;

const MAX_TEXT = 120;
const MAX_MONEY = 99999999.99;

/**
 * Money as typed: an optional sign, then up to two decimals.
 *
 * DEF-02: the sign is accepted here so a negative value reaches the range check
 * and gets the range message. A format-only test used to reject `-5` first, so
 * "out of range" was unreachable for every negative amount.
 */
function parseMoney(value: string): number | null {
  if (!/^-?\d+(\.\d{1,2})?$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Mirror of the RPC validation: trim, emptiness, lengths, money range. */
export function validateProductForm(values: ProductFormValues): {
  errors: ProductFormErrors;
  input: ProductRpcInput | null;
} {
  const errors: ProductFormErrors = {};

  const productName = values.productName.trim();
  if (productName === "") errors.productName = "Product name is required.";
  else if (productName.length > MAX_TEXT) errors.productName = "Product name must be 120 characters or fewer.";

  const variant = values.variant.trim();
  if (variant === "") errors.variant = "Variant is required.";
  else if (variant.length > MAX_TEXT) errors.variant = "Variant must be 120 characters or fewer.";

  const brandName = values.brandName.trim();
  if (brandName !== "" && brandName.length > MAX_TEXT) errors.brandName = "Brand must be 120 characters or fewer.";

  const supplier = values.supplier.trim();
  if (supplier !== "" && supplier.length > MAX_TEXT) errors.supplier = "Supplier must be 120 characters or fewer.";

  let sellingPrice: number | null = null;
  const sellingRaw = values.sellingPrice.trim();
  if (sellingRaw !== "") {
    const parsed = parseMoney(sellingRaw);
    if (parsed === null) errors.sellingPrice = "Selling price must be a number with up to 2 decimals.";
    else if (parsed < 0 || parsed > MAX_MONEY) errors.sellingPrice = "Selling price is out of range.";
    else sellingPrice = parsed;
  }

  let cost: number | null = null;
  const costRaw = values.cost.trim();
  if (costRaw !== "") {
    const parsed = parseMoney(costRaw);
    if (parsed === null) errors.cost = "Cost must be a number with up to 2 decimals.";
    else if (parsed < 0 || parsed > MAX_MONEY) errors.cost = "Cost is out of range.";
    else cost = parsed;
  }

  let lowStockLevel: number | null = null;
  const levelRaw = values.lowStockLevel.trim();
  if (levelRaw === "") errors.lowStockLevel = "Low-stock level is required.";
  else if (!/^\d+$/.test(levelRaw)) errors.lowStockLevel = "Low-stock level must be a whole number of 0 or more.";
  else {
    lowStockLevel = Number(levelRaw);
    if (!Number.isSafeInteger(lowStockLevel)) errors.lowStockLevel = "Low-stock level is out of range.";
  }

  if (Object.keys(errors).length > 0 || lowStockLevel === null) {
    return { errors, input: null };
  }

  return {
    errors,
    input: {
      productName,
      brandName: brandName === "" ? null : brandName,
      variant,
      sellingPrice,
      cost,
      lowStockLevel,
      supplier: supplier === "" ? null : supplier,
    },
  };
}

/** RPC parameter names for create_product / update_product (no quantity key). */
export function toCreateParams(input: ProductRpcInput) {
  return {
    p_product_name: input.productName,
    p_brand_name: input.brandName,
    p_variant: input.variant,
    p_selling_price: input.sellingPrice,
    p_cost: input.cost,
    p_low_stock_level: input.lowStockLevel,
    p_supplier: input.supplier,
  };
}

export function toUpdateParams(input: ProductRpcInput, productId: string, expectedUpdatedAt: string) {
  return {
    ...toCreateParams(input),
    p_product_id: Number(productId),
    p_expected_updated_at: expectedUpdatedAt,
  };
}

export type MutationOutcome =
  | { type: "created"; productId: string }
  | { type: "updated" }
  | { type: "no-op" }
  | { type: "denied" }
  | { type: "stale" }
  | { type: "not-found" }
  | { type: "invalid"; message: string }
  | { type: "error" };

/**
 * Map a PostgREST RPC error to a user-safe outcome. Messages stay constant and
 * user-safe; raw PostgreSQL text is never rendered (M2.1 §3.2 error hygiene).
 */
export function mapMutationError(error: { code?: string; message?: string } | null): MutationOutcome {
  if (!error) return { type: "error" };
  if (error.code === "42501") return { type: "denied" };
  if (error.code === "40001") return { type: "stale" };
  if (error.code === "P0002") return { type: "not-found" };
  if (error.code === "22023") return { type: "invalid", message: "Some product information is invalid. Check the highlighted fields and try again." };
  return { type: "error" };
}
