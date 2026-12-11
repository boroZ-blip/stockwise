import { describe, expect, it } from "vitest";

import { rankByQuantity, summarizeSales, type SaleLineRow, type SaleRow } from "@/lib/reports/queries";

// Wave 5A moved the "today" window from UTC midnight to the Philippine business
// day. The boundary itself is tested in `tests/wave5a-dashboard.test.ts`; this
// file keeps the pure aggregators.

describe("summarizeSales", () => {
  it("counts and totals sales", () => {
    const sales: SaleRow[] = [
      { saleId: "1", saleDatetime: "2026-12-06T08:00:00Z", totalAmount: 26, recordedBy: "u1" },
      { saleId: "2", saleDatetime: "2026-12-06T09:00:00Z", totalAmount: 13, recordedBy: "u1" },
    ];
    expect(summarizeSales(sales)).toEqual({ count: 2, total: 39 });
  });

  it("handles an empty day", () => {
    expect(summarizeSales([])).toEqual({ count: 0, total: 0 });
  });
});

describe("rankByQuantity", () => {
  it("aggregates per product and ranks by quantity then revenue", () => {
    const lines: SaleLineRow[] = [
      { productId: "7", quantity: 2, lineTotal: 26 },
      { productId: "9", quantity: 5, lineTotal: 50 },
      { productId: "7", quantity: 1, lineTotal: 13 },
    ];
    const ranked = rankByQuantity(lines);
    expect(ranked).toEqual([
      { productId: "9", totalQuantity: 5, totalRevenue: 50, saleCount: 1 },
      { productId: "7", totalQuantity: 3, totalRevenue: 39, saleCount: 2 },
    ]);
  });

  it("breaks quantity ties by revenue", () => {
    const lines: SaleLineRow[] = [
      { productId: "7", quantity: 2, lineTotal: 20 },
      { productId: "9", quantity: 2, lineTotal: 30 },
    ];
    expect(rankByQuantity(lines)[0].productId).toBe("9");
  });

  it("returns empty for no lines", () => {
    expect(rankByQuantity([])).toEqual([]);
  });
});
