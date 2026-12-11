import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ProductDetailCards } from "@/components/inventory/product-detail";
import { ProductList } from "@/components/inventory/product-list";
import { ProductStatus } from "@/components/inventory/product-status";
import { ROLES, can } from "@/lib/auth/roles";
import {
  filterProductsByName,
  formatPeso,
  formatQuantity,
  isLowStock,
  matchesProductName,
  productSubtitle,
  toProductDetail,
  toProductSummary,
  type ProductRow,
  type ProductSummary,
} from "@/lib/inventory/model";

const ROW: ProductRow = {
  product_id: 1,
  product_name: "Vape Device X",
  brand_name: "Brand A",
  variant: "Black",
  selling_price: 1250,
  cost: 800,
  recorded_quantity: 12,
  low_stock_level: 5,
  supplier: "Supplier A",
};

const SUMMARY: ProductSummary = {
  productId: "1",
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
};

function markup(element: ReactElement) {
  return renderToStaticMarkup(element);
}

describe("product row mapping", () => {
  it("maps the approved product columns", () => {
    expect(toProductSummary(ROW)).toEqual(SUMMARY);
  });

  it("keeps a missing price as null instead of zero", () => {
    expect(toProductSummary({ ...ROW, selling_price: null })?.sellingPrice).toBeNull();
  });

  it("treats an empty brand as absent", () => {
    expect(toProductSummary({ ...ROW, brand_name: "  " })?.brandName).toBeNull();
  });

  it("drops a row whose NOT NULL quantity is missing rather than inventing 0", () => {
    expect(toProductSummary({ ...ROW, recorded_quantity: null })).toBeNull();
    expect(toProductSummary({ ...ROW, low_stock_level: null })).toBeNull();
  });

  it("accepts numeric values delivered as strings", () => {
    const mapped = toProductSummary({
      ...ROW,
      selling_price: "1250.00",
      recorded_quantity: "12",
      low_stock_level: "5",
    });
    expect(mapped?.sellingPrice).toBe(1250);
    expect(mapped?.recordedQuantity).toBe(12);
  });

  it("adds cost and supplier only for the detail shape", () => {
    const detail = toProductDetail(ROW);
    expect(detail?.cost).toBe(800);
    expect(detail?.supplier).toBe("Supplier A");
    expect(toProductDetail({ ...ROW, supplier: "" })?.supplier).toBeNull();
  });
});

describe("low-stock rule (FR-046 / BR-02)", () => {
  it("is low at or below the product's own level", () => {
    expect(isLowStock(3, 5)).toBe(true);
    expect(isLowStock(5, 5)).toBe(true);
    expect(isLowStock(6, 5)).toBe(false);
    expect(isLowStock(0, 0)).toBe(true);
  });

  it("does not invent a low-stock state from non-finite values", () => {
    expect(isLowStock(Number.NaN, 5)).toBe(false);
    expect(isLowStock(5, Number.NaN)).toBe(false);
    expect(isLowStock(Number.POSITIVE_INFINITY, 5)).toBe(false);
  });
});

describe("product-name search", () => {
  it("matches case-insensitively and trims the query", () => {
    expect(matchesProductName("Vape Device X", "vape")).toBe(true);
    expect(matchesProductName("Vape Device X", "  DEVICE  ")).toBe(true);
  });

  it("matches everything for an empty query", () => {
    expect(matchesProductName("Vape Device X", "")).toBe(true);
    expect(matchesProductName("Vape Device X", "   ")).toBe(true);
  });

  it("does not match a name that lacks the term", () => {
    expect(matchesProductName("Vape Device X", "pod")).toBe(false);
  });

  it("matches the brand and the variant too (DEF-01)", () => {
    const products: ProductSummary[] = [
      SUMMARY,
      {
        ...SUMMARY,
        productId: "2",
        productName: "Replacement Pod",
        brandName: "Nova",
        variant: "1.2 ohm",
      },
    ];

    expect(filterProductsByName(products, "nova").map((p) => p.productId)).toEqual(["2"]);
    expect(filterProductsByName(products, "OHM").map((p) => p.productId)).toEqual(["2"]);
    expect(filterProductsByName(products, "brand a").map((p) => p.productId)).toEqual(["1"]);
  });

  it("does not match across a field boundary (DEF-01)", () => {
    const products: ProductSummary[] = [
      { ...SUMMARY, productName: "Alpha", brandName: "Beta", variant: "Gamma" },
    ];
    expect(filterProductsByName(products, "alpha beta")).toEqual([]);
  });

  it("filters the fetched set without reordering it", () => {
    const products: ProductSummary[] = [
      SUMMARY,
      { ...SUMMARY, productId: "2", productName: "Replacement Pod" },
      { ...SUMMARY, productId: "3", productName: "E-Liquid 30mL" },
    ];

    expect(filterProductsByName(products, "POD").map((p) => p.productId)).toEqual(["2"]);
    expect(filterProductsByName(products, "").map((p) => p.productId)).toEqual(["1", "2", "3"]);
    expect(filterProductsByName(products, "nothing")).toEqual([]);
  });
});

describe("display formatting", () => {
  it("formats pesos as drawn in the exports", () => {
    expect(formatPeso(1250)).toBe("₱1,250");
    expect(formatPeso(1250.5)).toBe("₱1,250.50");
    expect(formatPeso(0)).toBe("₱0");
  });

  it("never turns a missing value into a number", () => {
    expect(formatPeso(null)).toBe("—");
    expect(formatQuantity(null)).toBe("—");
    expect(formatQuantity(12)).toBe("12");
    expect(formatQuantity(0)).toBe("0");
  });

  it("joins brand and variant, or shows the variant alone", () => {
    expect(productSubtitle({ brandName: "Brand A", variant: "Black" })).toBe("Brand A • Black");
    expect(productSubtitle({ brandName: null, variant: "Black" })).toBe("Black");
  });
});

describe("rendered inventory surfaces", () => {
  it("renders the three stock pills with a text label, not colour alone", () => {
    const low = markup(createElement(ProductStatus, { state: "low" }));
    expect(low).toContain("Low stock");

    const healthy = markup(createElement(ProductStatus, { state: "in" }));
    expect(healthy).toContain("In stock");
    expect(healthy).not.toContain("Low stock");

    // Wave 5B: zero is its own state, never the amber threshold label.
    const out = markup(createElement(ProductStatus, { state: "out" }));
    expect(out).toContain("Out of stock");
    expect(out).not.toContain("Low stock");
  });

  it("lists real product values and links to the detail route", () => {
    const html = markup(createElement(ProductList, { products: [SUMMARY] }));

    expect(html).toContain("Vape Device X");
    expect(html).toContain("Brand A • Black");
    expect(html).toContain("₱1,250");
    expect(html).toContain("12 sellable");
    expect(html).toContain("Search products");
    expect(html).toContain('href="/inventory/1"');
    expect(html).not.toContain("Cost");
    expect(html).not.toContain("Supplier A");
  });

  it("shows the Owner cost and margin, the Manager only operational fields, and never a write control", () => {
    const product = { ...SUMMARY, cost: 800, supplier: "Supplier A" };

    // Owner (D2-1): operational fields plus cost and the derived margin.
    const owner = markup(
      createElement(ProductDetailCards, {
        product,
        showManagementFields: true,
        showFinancialFields: true,
      }),
    );
    expect(owner).toContain("Selling Price");
    expect(owner).toContain("Cost");
    expect(owner).toContain("Margin per Unit");
    expect(owner).toContain("Low-Stock Threshold");
    expect(owner).toContain("Supplier A");
    expect(owner).not.toContain("<button");
    expect(owner).not.toContain("Edit Product");

    // Manager (D2-1): keeps supplier and threshold, never cost or margin.
    const manager = markup(
      createElement(ProductDetailCards, {
        product,
        showManagementFields: true,
        showFinancialFields: false,
      }),
    );
    expect(manager).toContain("Selling Price");
    expect(manager).toContain("Low-Stock Threshold");
    expect(manager).toContain("Supplier A");
    expect(manager).not.toContain("Cost");
    expect(manager).not.toContain("Margin per Unit");

    const cashier = markup(
      createElement(ProductDetailCards, {
        product,
        showManagementFields: false,
        showFinancialFields: false,
      }),
    );
    expect(cashier).toContain("Selling Price");
    expect(cashier).toContain("12");
    expect(cashier).not.toContain("Cost");
    expect(cashier).not.toContain("Low-Stock Threshold");
    expect(cashier).not.toContain("Supplier A");
    expect(cashier).not.toContain("<button");
  });
});

describe("inventory read authorization", () => {
  it("allows every approved role to read products (product.view)", () => {
    for (const role of ROLES) {
      expect(can(role, "product.view")).toBe(true);
    }
  });

  it("keeps product maintenance away from the Cashier", () => {
    expect(can("Owner", "product.manage")).toBe(true);
    expect(can("Manager", "product.manage")).toBe(true);
    expect(can("Inventory Staff", "product.manage")).toBe(true);
    expect(can("Cashier", "product.manage")).toBe(false);
  });

  it("keeps price changes to Owner and Manager (FR-015 / BR-05)", () => {
    expect(can("Inventory Staff", "product.price.change")).toBe(false);
    expect(can("Cashier", "product.price.change")).toBe(false);
  });
});
