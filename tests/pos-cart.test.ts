import { describe, expect, it } from "vitest";

import {
  addToCart,
  cartTotal,
  emptyCart,
  findInsufficientLines,
  isCartEligibleForPreview,
  isValidCartQuantity,
  lineTotal,
  parseCartQuantity,
  removeFromCart,
  setLineQuantity,
  type CartProductInput,
} from "@/lib/pos/cart";
import { filterPosProducts } from "@/components/pos/product-picker";

const PRODUCT_A: CartProductInput = {
  productId: "7",
  productName: "Vape Device X",
  variant: "Black",
  sellingPrice: 1250,
  recordedQuantity: 12,
};

const PRODUCT_B: CartProductInput = {
  productId: "9",
  productName: "Pod Kit Y",
  variant: "Silver",
  sellingPrice: 875.5,
  recordedQuantity: 3,
};

function availability(map: Record<string, number>): Map<string, number> {
  return new Map(Object.entries(map));
}

describe("cart additions", () => {
  it("adds a product with quantity one and the captured price", () => {
    const lines = addToCart(emptyCart(), PRODUCT_A);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      productId: "7",
      unitPrice: 1250,
      quantity: 1,
    });
  });

  it("updates the existing line on duplicate selection instead of duplicating", () => {
    let lines = addToCart(emptyCart(), PRODUCT_A);
    lines = addToCart(lines, PRODUCT_A);
    lines = addToCart(lines, PRODUCT_A, 2);
    expect(lines).toHaveLength(1);
    expect(lines[0].quantity).toBe(4);
  });

  it("does not reprice an existing line when the product price changed", () => {
    let lines = addToCart(emptyCart(), PRODUCT_A);
    const repriced = { ...PRODUCT_A, sellingPrice: 2000 };
    lines = addToCart(lines, repriced);
    expect(lines).toHaveLength(1);
    expect(lines[0].unitPrice).toBe(1250);
    expect(lines[0].quantity).toBe(2);
  });

  it("ignores a product with no recorded price", () => {
    const unpriced = { ...PRODUCT_A, sellingPrice: null };
    expect(addToCart(emptyCart(), unpriced)).toEqual([]);
  });

  it("ignores an invalid quantity", () => {
    expect(addToCart(emptyCart(), PRODUCT_A, 0)).toEqual([]);
    expect(addToCart(emptyCart(), PRODUCT_A, 1.5)).toEqual([]);
  });
});

describe("cart quantity changes and removal", () => {
  it("changes a line quantity", () => {
    const lines = setLineQuantity(addToCart(emptyCart(), PRODUCT_A), "7", 5);
    expect(lines[0].quantity).toBe(5);
  });

  it("leaves the cart unchanged on an invalid quantity change", () => {
    const before = addToCart(emptyCart(), PRODUCT_A);
    expect(setLineQuantity(before, "7", 0)).toEqual(before);
    expect(setLineQuantity(before, "7", -2)).toEqual(before);
    expect(setLineQuantity(before, "7", 2.5)).toEqual(before);
  });

  it("removes a line", () => {
    let lines = addToCart(emptyCart(), PRODUCT_A);
    lines = addToCart(lines, PRODUCT_B);
    lines = removeFromCart(lines, "7");
    expect(lines).toHaveLength(1);
    expect(lines[0].productId).toBe("9");
  });

  it("removing an unknown product changes nothing", () => {
    const before = addToCart(emptyCart(), PRODUCT_A);
    expect(removeFromCart(before, "999")).toEqual(before);
  });
});

describe("quantity validation", () => {
  it("accepts only positive integers", () => {
    expect(isValidCartQuantity(1)).toBe(true);
    expect(isValidCartQuantity(0)).toBe(false);
    expect(isValidCartQuantity(-1)).toBe(false);
    expect(isValidCartQuantity(1.5)).toBe(false);
    expect(isValidCartQuantity("3")).toBe(false);
    expect(isValidCartQuantity(null)).toBe(false);
    expect(isValidCartQuantity(Number.NaN)).toBe(false);
  });

  it("parses raw input strictly", () => {
    expect(parseCartQuantity("3")).toBe(3);
    expect(parseCartQuantity(3)).toBe(3);
    expect(parseCartQuantity("")).toBeNull();
    expect(parseCartQuantity("2.5")).toBeNull();
    expect(parseCartQuantity("lots")).toBeNull();
    expect(parseCartQuantity(null)).toBeNull();
  });
});

describe("totals", () => {
  it("computes line and grand totals from captured prices", () => {
    let lines = addToCart(emptyCart(), PRODUCT_A, 2);
    lines = addToCart(lines, PRODUCT_B, 3);
    expect(lineTotal(lines[0])).toBe(2500);
    expect(cartTotal(lines)).toBe(2500 + 875.5 * 3);
  });

  it("totals an empty cart as zero", () => {
    expect(cartTotal(emptyCart())).toBe(0);
  });
});

describe("stock validation and preview eligibility", () => {
  it("detects a line exceeding available quantity at the boundary", () => {
    const lines = addToCart(emptyCart(), PRODUCT_A, 12);
    expect(findInsufficientLines(lines, availability({ "7": 12 }))).toEqual([]);
    expect(findInsufficientLines(lines, availability({ "7": 11 }))).toHaveLength(1);
  });

  it("treats a product missing from availability as unavailable", () => {
    const lines = addToCart(emptyCart(), PRODUCT_A);
    expect(findInsufficientLines(lines, availability({}))).toHaveLength(1);
  });

  it("eligible only with lines, valid quantities, and no insufficient stock", () => {
    let lines = addToCart(emptyCart(), PRODUCT_A, 2);
    expect(isCartEligibleForPreview(lines, availability({ "7": 12 }))).toBe(true);
    expect(isCartEligibleForPreview(lines, availability({ "7": 1 }))).toBe(false);
    lines = addToCart(lines, PRODUCT_B);
    expect(isCartEligibleForPreview(lines, availability({ "7": 12, "9": 3 }))).toBe(true);
    expect(isCartEligibleForPreview(lines, availability({ "7": 12, "9": 0 }))).toBe(false);
  });

  it("an empty cart is never eligible", () => {
    expect(isCartEligibleForPreview(emptyCart(), availability({}))).toBe(false);
  });
});

describe("POS product search", () => {
  const PRODUCTS = [
    {
      productId: "7",
      productName: "Vape Device X",
      brandName: "Brand A",
      variant: "Black",
      sellingPrice: 1250,
      recordedQuantity: 12,
      quarantinedQuantity: 0,
      sellableQuantity: 12,
      lowStockLevel: 5,
      isLowStock: false,
      updatedAt: "",
    },
    {
      productId: "9",
      productName: "Pod Kit Y",
      brandName: "Brand B",
      variant: "Silver",
      sellingPrice: 875,
      recordedQuantity: 3,
      quarantinedQuantity: 0,
      sellableQuantity: 3,
      lowStockLevel: 1,
      isLowStock: false,
      updatedAt: "",
    },
  ];

  it("matches name, brand, and variant case-insensitively", () => {
    expect(filterPosProducts(PRODUCTS, "vape")).toHaveLength(1);
    expect(filterPosProducts(PRODUCTS, "brand b")).toHaveLength(1);
    expect(filterPosProducts(PRODUCTS, "SILVER")).toHaveLength(1);
    expect(filterPosProducts(PRODUCTS, "")).toHaveLength(2);
    expect(filterPosProducts(PRODUCTS, "nope")).toHaveLength(0);
  });
});
