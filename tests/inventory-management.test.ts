import { describe, expect, it } from "vitest";

import { can, type Role } from "@/lib/auth/roles";
import {
  mapMutationError,
  toCreateParams,
  toUpdateParams,
  validateProductForm,
} from "@/lib/inventory/management";
import {
  parseProductRpcPayload,
  toProductDetailRpc,
  toProductSummaryRpc,
} from "@/lib/inventory/model";

const VALID = {
  productName: "Vape Device X",
  brandName: "Brand A",
  variant: "Black",
  sellingPrice: "1250.50",
  cost: "800",
  lowStockLevel: "5",
  supplier: "Supplier A",
};

describe("product form validation", () => {
  it("accepts a complete valid form", () => {
    const { errors, input } = validateProductForm(VALID);
    expect(errors).toEqual({});
    expect(input).toMatchObject({
      productName: "Vape Device X",
      brandName: "Brand A",
      variant: "Black",
      sellingPrice: 1250.5,
      cost: 800,
      lowStockLevel: 5,
      supplier: "Supplier A",
    });
  });

  it("requires product name and variant", () => {
    const { errors, input } = validateProductForm({ ...VALID, productName: "  ", variant: "" });
    expect(input).toBeNull();
    expect(errors.productName).toBeTruthy();
    expect(errors.variant).toBeTruthy();
  });

  it("stores empty brand / supplier as null", () => {
    const { input } = validateProductForm({ ...VALID, brandName: "", supplier: "  " });
    expect(input?.brandName).toBeNull();
    expect(input?.supplier).toBeNull();
  });

  it("allows empty money fields as null", () => {
    const { input } = validateProductForm({ ...VALID, sellingPrice: "", cost: "" });
    expect(input?.sellingPrice).toBeNull();
    expect(input?.cost).toBeNull();
  });

  it("rejects money with more than two decimals", () => {
    const { errors, input } = validateProductForm({ ...VALID, sellingPrice: "10.123" });
    expect(input).toBeNull();
    expect(errors.sellingPrice).toBeTruthy();
  });

  it("reports a negative price as out of range, not as a decimals error (DEF-02)", () => {
    const { errors, input } = validateProductForm({ ...VALID, sellingPrice: "-5" });
    expect(input).toBeNull();
    expect(errors.sellingPrice).toBe("Selling price is out of range.");
  });

  it("reports a negative cost as out of range (DEF-02)", () => {
    const { errors } = validateProductForm({ ...VALID, cost: "-1" });
    expect(errors.cost).toBe("Cost is out of range.");
  });

  it("keeps the decimals message for a malformed price (DEF-02)", () => {
    expect(validateProductForm({ ...VALID, sellingPrice: "10.123" }).errors.sellingPrice).toBe(
      "Selling price must be a number with up to 2 decimals.",
    );
    expect(validateProductForm({ ...VALID, sellingPrice: "abc" }).errors.sellingPrice).toBe(
      "Selling price must be a number with up to 2 decimals.",
    );
  });

  it("rejects a negative low-stock level", () => {
    expect(validateProductForm({ ...VALID, lowStockLevel: "-3" }).errors.lowStockLevel).toBeTruthy();
  });

  it("rejects text over 120 characters", () => {
    const { errors } = validateProductForm({ ...VALID, productName: "x".repeat(121) });
    expect(errors.productName).toBeTruthy();
  });
});

describe("RPC parameter building", () => {
  it("create params never contain a quantity key", () => {
    const { input } = validateProductForm(VALID);
    const params = toCreateParams(input!);
    expect(params).not.toHaveProperty("p_recorded_quantity");
    expect(params).not.toHaveProperty("recorded_quantity");
    expect(Object.keys(params).sort()).toEqual([
      "p_brand_name", "p_cost", "p_low_stock_level", "p_product_name",
      "p_selling_price", "p_supplier", "p_variant",
    ]);
  });

  it("update params carry id + expected updated_at, still no quantity", () => {
    const { input } = validateProductForm(VALID);
    const params = toUpdateParams(input!, "42", "2026-12-06T00:00:00.000001Z");
    expect(params.p_product_id).toBe(42);
    expect(params.p_expected_updated_at).toBe("2026-12-06T00:00:00.000001Z");
    expect(params).not.toHaveProperty("p_recorded_quantity");
  });
});

describe("mutation error mapping", () => {
  it("maps 42501 to denied (Staff/Cashier rejection)", () => {
    expect(mapMutationError({ code: "42501" })).toEqual({ type: "denied" });
  });
  it("maps 40001 to stale", () => {
    expect(mapMutationError({ code: "40001" })).toEqual({ type: "stale" });
  });
  it("maps P0002 to not-found", () => {
    expect(mapMutationError({ code: "P0002" })).toEqual({ type: "not-found" });
  });
  it("maps 22023 to invalid with a user-safe message", () => {
    const outcome = mapMutationError({ code: "22023" });
    expect(outcome.type).toBe("invalid");
    if (outcome.type === "invalid") expect(outcome.message).not.toContain("22023");
  });
  it("maps unknown codes to a generic error", () => {
    expect(mapMutationError({ code: "XX000" })).toEqual({ type: "error" });
    expect(mapMutationError(null)).toEqual({ type: "error" });
  });
});

describe("product write permission gating (application layer)", () => {
  it("Owner and Manager hold the write gate; Staff and Cashier do not", () => {
    const gate = (role: Role) => can(role, "product.price.change");
    expect(gate("Owner")).toBe(true);
    expect(gate("Manager")).toBe(true);
    expect(gate("Inventory Staff")).toBe(false);
    expect(gate("Cashier")).toBe(false);
  });
});

describe("RPC payload parsing (M2.2 §2.5)", () => {
  const PAYLOAD = {
    product_id: 1,
    product_name: "Vape Device X",
    brand_name: "Brand A",
    variant: "Black",
    selling_price: 1250.5,
    recorded_quantity: 12,
    quarantined_quantity: 0,
    low_stock_level: 5,
    is_low_stock: false,
    cost: 800,
    supplier: "Supplier A",
    updated_at: "2026-12-06T00:00:00.000001Z",
  };

  it("parses a complete payload", () => {
    const parsed = parseProductRpcPayload(PAYLOAD);
    expect(parsed).not.toBeNull();
    expect(toProductSummaryRpc(parsed!)).toMatchObject({
      productId: "1", productName: "Vape Device X", lowStockLevel: 5,
      isLowStock: false, updatedAt: "2026-12-06T00:00:00.000001Z",
    });
    expect(toProductDetailRpc(parsed!).cost).toBe(800);
  });

  it("accepts role-nulls for restricted fields (Cashier projection)", () => {
    const parsed = parseProductRpcPayload({
      ...PAYLOAD, low_stock_level: null, cost: null, supplier: null,
    });
    expect(parsed).not.toBeNull();
    expect(parsed!.lowStockLevel).toBeNull();
    expect(parsed!.cost).toBeNull();
    // The badge is server-computed: Cashier still renders it.
    expect(parsed!.isLowStock).toBe(false);
  });

  it("rejects a payload with a missing key", () => {
    const rest = { ...PAYLOAD };
    delete (rest as Record<string, unknown>).updated_at;
    expect(parseProductRpcPayload(rest)).toBeNull();
  });

  it("rejects mistyped required values", () => {
    expect(parseProductRpcPayload({ ...PAYLOAD, recorded_quantity: "lots" })).toBeNull();
    expect(parseProductRpcPayload({ ...PAYLOAD, is_low_stock: "no" })).toBeNull();
    expect(parseProductRpcPayload({ ...PAYLOAD, product_name: "" })).toBeNull();
  });

  it("rejects non-objects", () => {
    expect(parseProductRpcPayload(null)).toBeNull();
    expect(parseProductRpcPayload([PAYLOAD])).toBeNull();
  });

  it("ignores unknown extra keys without rendering them", () => {
    const parsed = parseProductRpcPayload({ ...PAYLOAD, unexpected: "x" });
    expect(parsed).not.toBeNull();
    expect(parsed).not.toHaveProperty("unexpected");
  });
});
