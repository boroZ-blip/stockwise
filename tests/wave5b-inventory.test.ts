/**
 * Wave 5B — inventory: three stock states, level bar, filter and sort.
 *
 * The rules are pinned here rather than in the browser: a zero-unit product is
 * Out of stock (not Low stock), the threshold is never invented, the bar never
 * appears for a role that did not receive the threshold, filters use the same
 * classification as the pill, and every sort order ends in a tie-breaker.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ProductDetailCards } from "@/components/inventory/product-detail";
import { ProductList } from "@/components/inventory/product-list";
import { ProductStatus } from "@/components/inventory/product-status";
import {
  filterProductsByName,
  filterProductsByStock,
  sortProducts,
  stockLevelBar,
  stockStateFor,
  stockStateLabel,
  type ProductDetailRecord,
  type ProductSummary,
} from "@/lib/inventory/model";

function markup(element: Parameters<typeof renderToStaticMarkup>[0]): string {
  return renderToStaticMarkup(element);
}

function product(overrides: Partial<ProductSummary> = {}): ProductSummary {
  return {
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
    updatedAt: "2026-12-08T00:00:00Z",
    ...overrides,
  };
}

const DETAIL: ProductDetailRecord = { ...product(), cost: 800, supplier: "Supplier A" };

describe("stock classification", () => {
  it("treats zero sellable units as out of stock, even when the server flagged it low", () => {
    expect(stockStateFor({ sellableQuantity: 0, isLowStock: true })).toBe("out");
    expect(stockStateFor({ sellableQuantity: 0, isLowStock: false })).toBe("out");
    expect(stockStateFor({ sellableQuantity: -2, isLowStock: true })).toBe("out");
  });

  it("keeps the existing at-or-below-threshold rule for low stock", () => {
    expect(stockStateFor({ sellableQuantity: 5, isLowStock: true })).toBe("low");
    expect(stockStateFor({ sellableQuantity: 1, isLowStock: true })).toBe("low");
    expect(stockStateFor({ sellableQuantity: 6, isLowStock: false })).toBe("in");
  });

  it("labels every state in words", () => {
    expect(stockStateLabel("out")).toBe("Out of stock");
    expect(stockStateLabel("low")).toBe("Low stock");
    expect(stockStateLabel("in")).toBe("In stock");
  });
});

describe("stock level bar geometry", () => {
  it("marks the product's own threshold and never invents one", () => {
    const geometry = stockLevelBar({ sellableQuantity: 14, lowStockLevel: 2 });
    expect(geometry).not.toBeNull();
    expect(geometry?.thresholdRatio).toBeCloseTo(2 / 14);
    expect(geometry?.fillRatio).toBe(1);
  });

  it("puts the threshold at the halfway mark for a product at its limit", () => {
    const geometry = stockLevelBar({ sellableQuantity: 2, lowStockLevel: 2 });
    expect(geometry?.thresholdRatio).toBeCloseTo(0.5);
    expect(geometry?.fillRatio).toBeCloseTo(0.5);
  });

  it("draws an empty fill for zero stock without dividing by zero", () => {
    const geometry = stockLevelBar({ sellableQuantity: 0, lowStockLevel: 3 });
    expect(geometry?.fillRatio).toBe(0);
    expect(geometry?.thresholdRatio).toBeCloseTo(0.5);
  });

  it("returns no bar when the threshold is not in the role's projection", () => {
    expect(stockLevelBar({ sellableQuantity: 12, lowStockLevel: null })).toBeNull();
  });
});

describe("inventory filter", () => {
  const rows = [
    product({ productId: "5", productName: "Alpha", sellableQuantity: 0, isLowStock: true }),
    product({ productId: "9", productName: "Bravo", sellableQuantity: 3, isLowStock: true }),
    product({ productId: "10", productName: "Charlie", sellableQuantity: 4, isLowStock: false }),
  ];

  it("offers an explicit out-of-stock filter that excludes low stock", () => {
    expect(filterProductsByStock(rows, "out").map((row) => row.productId)).toEqual(["5"]);
    expect(filterProductsByStock(rows, "low").map((row) => row.productId)).toEqual(["9"]);
    expect(filterProductsByStock(rows, "in-stock").map((row) => row.productId)).toEqual(["10"]);
    expect(filterProductsByStock(rows, "all")).toHaveLength(3);
  });

  it("keeps name search and the stock filter composable", () => {
    const searched = filterProductsByName(rows, "ravo");
    expect(filterProductsByStock(searched, "low").map((row) => row.productId)).toEqual(["9"]);
  });
});

describe("inventory sorting", () => {
  it("sorts deterministically when quantities are equal", () => {
    const rows = [
      product({ productId: "10", productName: "Zulu", sellableQuantity: 4 }),
      product({ productId: "9", productName: "Alpha", sellableQuantity: 4 }),
      product({ productId: "7", productName: "Alpha", sellableQuantity: 4 }),
    ];

    expect(sortProducts(rows, "stock-asc").map((row) => row.productId)).toEqual(["7", "9", "10"]);
    expect(sortProducts(rows, "stock-desc").map((row) => row.productId)).toEqual(["7", "9", "10"]);
    expect(sortProducts(rows, "name").map((row) => row.productId)).toEqual(["7", "9", "10"]);
  });

  it("orders stock low to high and high to low", () => {
    const rows = [
      product({ productId: "1", productName: "A", sellableQuantity: 12 }),
      product({ productId: "2", productName: "B", sellableQuantity: 0 }),
      product({ productId: "3", productName: "C", sellableQuantity: 4 }),
    ];

    expect(sortProducts(rows, "stock-asc").map((row) => row.sellableQuantity)).toEqual([0, 4, 12]);
    expect(sortProducts(rows, "stock-desc").map((row) => row.sellableQuantity)).toEqual([12, 4, 0]);
  });

  it("leaves the server order untouched for the default sort", () => {
    const rows = [product({ productId: "9" }), product({ productId: "5" })];
    expect(sortProducts(rows, "default").map((row) => row.productId)).toEqual(["9", "5"]);
  });
});

describe("inventory surfaces", () => {
  it("shows Out of stock on a zero-unit row, not Low stock, with a bar", () => {
    const html = markup(
      createElement(ProductList, {
        products: [
          product({ productId: "5", productName: "Empty Widget", sellableQuantity: 0, isLowStock: true }),
          product({ productId: "9", productName: "Healthy Widget", sellableQuantity: 12 }),
        ],
      }),
    );

    expect(html).toContain("Out of stock");
    expect(html).toContain("Low stock"); // the filter chip
    expect(html).toContain('role="img"');
    expect(html).toContain("0 sellable");
    expect(html).toContain("Out of stock: 0 sellable, low-stock level 5");
  });

  it("offers the out-of-stock filter and a sort control", () => {
    const html = markup(createElement(ProductList, { products: [product()] }));

    expect(html).toContain("Out of stock");
    expect(html).toContain("Filter by stock level");
    expect(html).toContain("Sort");
    expect(html).toContain("Stock: low to high");
  });

  it("shows the bar and threshold on the detail card for a management role", () => {
    const html = markup(
      createElement(ProductDetailCards, {
        product: { ...DETAIL, sellableQuantity: 0, recordedQuantity: 0, isLowStock: true },
        showManagementFields: true,
        showFinancialFields: false,
      }),
    );

    expect(html).toContain("Out of stock");
    expect(html).not.toContain("Low stock");
    expect(html).toContain("Low-stock threshold");
    expect(html).toContain("low-stock level 5");
  });

  it("never draws the threshold or its bar for a Cashier", () => {
    const html = markup(
      createElement(ProductDetailCards, {
        product: { ...DETAIL, cost: null, supplier: null, lowStockLevel: null },
        showManagementFields: false,
        showFinancialFields: false,
      }),
    );

    expect(html).not.toContain("low-stock level");
    expect(html).not.toContain("Low-stock threshold");
    expect(html).not.toContain("Low-Stock Threshold");
    expect(html).toContain("Sellable stock is on-hand stock minus quarantined units.");
  });

  it("keeps a text label on every pill", () => {
    const html = markup(createElement(ProductStatus, { state: "out" }));
    expect(html).toContain("Out of stock");
  });
});
