/**
 * Wave 5B — POS: sticky cart summary, quantity steppers, add feedback
 * affordances and the unchanged checkout rules.
 *
 * The checkout itself is not re-tested here (POS-2 owns it): what is pinned is
 * that 5B added no new way to submit, no new total and no way for a stepper to
 * produce an invalid line.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CartPanel } from "@/components/pos/cart-panel";
import { CartSummaryBar } from "@/components/pos/cart-summary-bar";
import { ProductPicker, canAddProduct, filterPosProducts } from "@/components/pos/product-picker";
import {
  addToCart,
  cartTotal,
  isCartEligibleForPreview,
  quantityLimits,
  setLineQuantity,
  type CartLine,
} from "@/lib/pos/cart";
import type { ProductSummary } from "@/lib/inventory/model";

function markup(element: Parameters<typeof renderToStaticMarkup>[0]): string {
  return renderToStaticMarkup(element);
}

function product(overrides: Partial<ProductSummary> = {}): ProductSummary {
  return {
    productId: "7",
    productName: "Vape Device X",
    brandName: "Brand A",
    variant: "Black",
    sellingPrice: 38,
    recordedQuantity: 5,
    quarantinedQuantity: 0,
    sellableQuantity: 5,
    lowStockLevel: 2,
    isLowStock: false,
    updatedAt: "2026-12-08T00:00:00Z",
    ...overrides,
  };
}

const LINE: CartLine = {
  productId: "7",
  productName: "Vape Device X",
  variant: "Black",
  unitPrice: 38,
  quantity: 2,
};

describe("quantity stepper bounds", () => {
  it("never decreases below one", () => {
    expect(quantityLimits(1, 5)).toEqual({ canDecrease: false, canIncrease: true, atMaximum: false });
    expect(quantityLimits(2, 5).canDecrease).toBe(true);
  });

  it("never increases past the recorded sellable quantity", () => {
    expect(quantityLimits(4, 5).canIncrease).toBe(true);
    expect(quantityLimits(5, 5)).toEqual({ canDecrease: true, canIncrease: false, atMaximum: true });
  });

  it("disables the increase when availability is unknown", () => {
    const limits = quantityLimits(1, undefined);
    expect(limits.canIncrease).toBe(false);
    expect(limits.atMaximum).toBe(false);
  });
});

describe("cart panel steppers", () => {
  it("renders labelled minus and plus controls with the availability hint", () => {
    const html = markup(
      createElement(CartPanel, {
        lines: [LINE],
        availability: new Map([["7", 5]]),
        onQuantity: () => undefined,
        onRemove: () => undefined,
      }),
    );

    expect(html).toContain("Decrease quantity of Vape Device X");
    expect(html).toContain("Increase quantity of Vape Device X");
    expect(html).toContain("of 5");
    expect(html).toContain("Sale total");
    expect(html).toContain("₱76");
  });

  it("shows the maximum state at the availability limit", () => {
    const html = markup(
      createElement(CartPanel, {
        lines: [{ ...LINE, quantity: 5 }],
        availability: new Map([["7", 5]]),
        onQuantity: () => undefined,
        onRemove: () => undefined,
      }),
    );

    expect(html).toContain("Max 5");
  });

  it("stepping uses the existing cart rules and cannot exceed stock", () => {
    const lines = [LINE];
    const stepped = setLineQuantity(lines, "7", 3);
    expect(stepped[0].quantity).toBe(3);
    // The field validator still rejects a zero or fractional quantity.
    expect(setLineQuantity(lines, "7", 0)[0].quantity).toBe(2);
    expect(setLineQuantity(lines, "7", 1.5)[0].quantity).toBe(2);
  });
});

describe("sticky cart summary", () => {
  it("shows the count and total from the existing cart and stays above the navigation", () => {
    const html = markup(
      createElement(CartSummaryBar, {
        unitCount: 2,
        total: cartTotal([LINE]),
        canReview: true,
        onReview: () => undefined,
      }),
    );

    expect(html).toContain("2 units");
    expect(html).toContain("₱76");
    expect(html).toContain("Review");
    expect(html).toContain("sticky bottom-0");
    expect(html).toContain("lg:hidden");
    expect(html).toContain('aria-live="polite"');
    expect(html).not.toContain('disabled=""');
  });

  it("shows an honest empty state with review disabled", () => {
    const html = markup(
      createElement(CartSummaryBar, {
        unitCount: 0,
        total: 0,
        canReview: false,
        onReview: () => undefined,
      }),
    );

    expect(html).toContain("0 units");
    expect(html).toContain("₱0");
    expect(html).toContain('disabled=""');
  });

  it("blocks review when the cart is not eligible", () => {
    const html = markup(
      createElement(CartSummaryBar, {
        unitCount: 9,
        total: 342,
        canReview: false,
        onReview: () => undefined,
      }),
    );

    expect(html).toContain("disabled");
    expect(html).toContain("9 units");
  });

  it("uses one unit count and one total: the same figures the cart totals", () => {
    const lines = addToCart([LINE], {
      productId: "7",
      productName: "Vape Device X",
      variant: "Black",
      sellingPrice: 38,
      recordedQuantity: 5,
    });
    expect(lines[0].quantity).toBe(3);
    expect(cartTotal(lines)).toBe(114);
    expect(isCartEligibleForPreview(lines, new Map([["7", 5]]))).toBe(true);
  });
});

describe("add-to-cart feedback", () => {
  it("keeps a polite live region for the announcement", () => {
    const html = markup(createElement(ProductPicker, { products: [product()], onAdd: () => undefined }));
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
  });

  it("still refuses a zero-stock or unpriced product", () => {
    expect(canAddProduct(product({ sellableQuantity: 0 }))).toBe(false);
    expect(canAddProduct(product({ sellingPrice: null }))).toBe(false);
    expect(canAddProduct(product())).toBe(true);

    const html = markup(
      createElement(ProductPicker, {
        products: [product({ sellableQuantity: 0 })],
        onAdd: () => undefined,
      }),
    );
    expect(html).toContain("Out of stock — cannot be added to the cart.");
    expect(html).toContain("disabled");
  });

  it("keeps picker search behaviour unchanged", () => {
    expect(filterPosProducts([product()], "brand").map((row) => row.productId)).toEqual(["7"]);
    expect(filterPosProducts([product()], "zzz")).toHaveLength(0);
  });
});
