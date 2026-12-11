import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { StockMovement } from "@/lib/inventory/movements";
import type { ProductSummary } from "@/lib/inventory/model";
import type { Role } from "@/lib/auth/roles";
import {
  averageTransaction,
  comparisonText,
  compareSales,
  dashboardVisibility,
  sevenDaySeries,
  summarizeStock,
} from "@/lib/dashboard/summary";
import {
  businessDayKey,
  businessDayKeys,
  endOfBusinessDayIso,
  formatBusinessDateTime,
  formatBusinessDayRange,
  greetingForBusinessTime,
  startOfBusinessDayIso,
} from "@/lib/time/business-time";

/**
 * Wave 5A — business time, inventory summary, today's sales metrics, the
 * seven-day strip and recent activity.
 *
 * The boundary tests use fixed instants around Philippine midnight. The render
 * tests use the running clock only to place fixtures on the current business
 * day; no assertion depends on the wall-clock date.
 */

const mocks = vi.hoisted(() => ({
  requireAccount: vi.fn(),
  listProducts: vi.fn(),
  listSalesBetween: vi.fn(),
  listMovements: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  notFound: vi.fn(),
  redirect: vi.fn(),
  usePathname: () => "/dashboard",
}));

vi.mock("@/lib/auth/session", () => ({ requireAccount: mocks.requireAccount }));

vi.mock("@/lib/inventory/queries", () => ({ listProducts: mocks.listProducts }));

vi.mock("@/lib/inventory/movements", () => ({
  listMovements: mocks.listMovements,
  listProductMovements: vi.fn(),
}));

vi.mock("@/lib/reports/queries", () => ({
  listSalesBetween: mocks.listSalesBetween,
  listTodaySales: vi.fn(),
  summarizeSales: vi.fn(),
}));

const DashboardPage = (await import("@/app/dashboard/page")).default;

type TestRole = Role;

function account(role: TestRole) {
  return {
    userId: "00000000-0000-4000-8000-000000000001",
    fullName: "Test Account",
    username: "test",
    email: "test@example.com",
    role,
    status: "active" as const,
  };
}

function product(overrides: Partial<ProductSummary>): ProductSummary {
  return {
    productId: "1",
    productName: "Vape Device X",
    brandName: "Brand A",
    variant: "Black",
    sellingPrice: 50,
    recordedQuantity: 10,
    quarantinedQuantity: 0,
    sellableQuantity: 10,
    lowStockLevel: 2,
    isLowStock: false,
    updatedAt: "",
    ...overrides,
  };
}

function movement(overrides: Partial<StockMovement>): StockMovement {
  return {
    movementId: "1",
    productId: "1",
    productName: "Vape Device X",
    productVariant: "Black",
    movementType: "received",
    quantity: 5,
    movementDatetime: new Date().toISOString(),
    recordedBy: "00000000-0000-4000-8000-000000000001",
    recordedByLabel: "owner",
    reason: null,
    ...overrides,
  };
}

function sale(id: string, totalAmount: number, at: Date) {
  return {
    saleId: id,
    saleDatetime: at.toISOString(),
    totalAmount,
    recordedBy: "00000000-0000-4000-8000-000000000001",
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAccount.mockResolvedValue(account("Owner"));
  mocks.listProducts.mockResolvedValue({ status: "ok", products: [product({})] });
  mocks.listSalesBetween.mockResolvedValue({ status: "ok", sales: [] });
  mocks.listMovements.mockResolvedValue({ status: "ok", movements: [] });
});

describe("business time — Asia/Manila boundaries", () => {
  it("starts the business day at Philippine midnight, not UTC midnight", () => {
    // 10 Dec 2026 00:00 PHT === 09 Dec 2026 16:00 UTC.
    expect(startOfBusinessDayIso(new Date("2026-12-09T16:00:00.000Z"))).toBe(
      "2026-12-09T16:00:00.000Z",
    );
    // One millisecond earlier it is still 9 December in Manila.
    expect(startOfBusinessDayIso(new Date("2026-12-09T15:59:59.999Z"))).toBe(
      "2026-12-08T16:00:00.000Z",
    );
  });

  it("ends the business day one millisecond before the next Philippine midnight", () => {
    expect(endOfBusinessDayIso(new Date("2026-12-09T16:00:00.000Z"))).toBe(
      "2026-12-10T15:59:59.999Z",
    );
    expect(endOfBusinessDayIso(new Date("2026-12-10T15:59:59.999Z"))).toBe(
      "2026-12-10T15:59:59.999Z",
    );
  });

  it("maps a UTC instant to the Philippine calendar date", () => {
    expect(businessDayKey(new Date("2026-12-09T15:59:00Z"))).toBe("2026-12-09");
    expect(businessDayKey(new Date("2026-12-09T16:00:00Z"))).toBe("2026-12-10");
    expect(businessDayKey(new Date("2026-12-31T16:00:00Z"))).toBe("2027-01-01");
  });

  it("greets from Philippine hours, not the server's hours", () => {
    expect(greetingForBusinessTime(new Date("2026-12-09T23:30:00Z"))).toBe("Good morning"); // 07:30
    expect(greetingForBusinessTime(new Date("2026-12-10T03:59:00Z"))).toBe("Good morning"); // 11:59
    expect(greetingForBusinessTime(new Date("2026-12-10T04:00:00Z"))).toBe("Good afternoon"); // 12:00
    expect(greetingForBusinessTime(new Date("2026-12-10T09:59:00Z"))).toBe("Good afternoon"); // 17:59
    expect(greetingForBusinessTime(new Date("2026-12-10T10:00:00Z"))).toBe("Good evening"); // 18:00
    expect(greetingForBusinessTime(new Date("2026-12-10T16:00:00Z"))).toBe("Good morning"); // 00:00 next day
  });

  it("returns seven consecutive business-day keys ending with today", () => {
    const keys = businessDayKeys(new Date("2026-12-10T02:00:00Z"), 7);
    expect(keys).toHaveLength(7);
    expect(keys[0]).toBe("2026-12-04");
    expect(keys[6]).toBe("2026-12-10");
    expect(new Set(keys).size).toBe(7);
  });

  it("crosses a month boundary without skipping a day", () => {
    expect(businessDayKeys(new Date("2026-01-02T02:00:00Z"), 7)).toEqual([
      "2025-12-27",
      "2025-12-28",
      "2025-12-29",
      "2025-12-30",
      "2025-12-31",
      "2026-01-01",
      "2026-01-02",
    ]);
  });

  it("writes a range label for one month and across months", () => {
    expect(formatBusinessDayRange("2026-12-04", "2026-12-10")).toBe("4–10 Dec 2026");
    expect(formatBusinessDayRange("2025-12-28", "2026-01-02")).toBe("28 Dec 2025 – 2 Jan 2026");
    expect(formatBusinessDayRange("2026-12-10", "2026-12-10")).toBe("10 Dec 2026");
  });

  it("shows a stored UTC timestamp in Philippine time", () => {
    expect(formatBusinessDateTime("2026-12-06T19:15:00Z")).toBe("7 Dec 2026, 03:15");
    expect(formatBusinessDateTime("not-a-date")).toBe("not-a-date");
  });
});

describe("inventory summary", () => {
  it("classifies a zero-unit product as out of stock, not low stock", () => {
    const summary = summarizeStock([
      product({ productId: "1", sellableQuantity: 0, isLowStock: true }),
      product({ productId: "2", sellableQuantity: 0, isLowStock: false }),
      product({ productId: "3", sellableQuantity: 4, isLowStock: true }),
      product({ productId: "4", sellableQuantity: 12, isLowStock: false }),
    ]);

    expect(summary).toEqual({ total: 4, inStock: 1, low: 1, out: 2 });
    // The three states are exclusive, so they must add up to the total.
    expect(summary.inStock + summary.low + summary.out).toBe(summary.total);
  });

  it("treats an unreadable quantity as unavailable rather than sellable", () => {
    const summary = summarizeStock([
      product({ sellableQuantity: Number.NaN, isLowStock: false }),
      product({ sellableQuantity: 5, isLowStock: false }),
    ]);
    expect(summary.out).toBe(1);
    expect(summary.inStock).toBe(1);
  });

  it("returns zeros for an empty catalogue", () => {
    expect(summarizeStock([])).toEqual({ total: 0, inStock: 0, low: 0, out: 0 });
  });
});

describe("today's sales metrics", () => {
  it("returns no average when there is no transaction", () => {
    expect(averageTransaction(0, 0)).toBeNull();
    expect(averageTransaction(38, 0)).toBeNull();
    expect(averageTransaction(38, 2)).toBe(19);
    expect(averageTransaction(0, 1)).toBe(0);
  });

  it("reports no prior baseline instead of a percentage against zero", () => {
    const comparison = compareSales(252, 0, 0);
    expect(comparison).toEqual({ kind: "no-prior" });
    expect(comparisonText(comparison)).toBe("No prior sales");
  });

  it("compares with yesterday's total in pesos", () => {
    expect(compareSales(50, 30, 2)).toEqual({ kind: "up", difference: 20 });
    expect(comparisonText(compareSales(50, 30, 2))).toBe("₱20 more than yesterday");

    expect(compareSales(20, 45, 3)).toEqual({ kind: "down", difference: -25 });
    expect(comparisonText(compareSales(20, 45, 3))).toBe("₱25 less than yesterday");

    expect(comparisonText(compareSales(45, 45, 3))).toBe("Same as yesterday");
  });
});

describe("seven-day series", () => {
  const weekKeys = ["2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"];

  it("keeps zero-sale days as zero rows and places each sale on its Philippine day", () => {
    const sales = [
      { saleId: "1", saleDatetime: "2026-12-06T02:00:00Z", totalAmount: 25, recordedBy: "u" },
      // 7 Dec 23:59 PHT
      { saleId: "2", saleDatetime: "2026-12-07T15:59:00Z", totalAmount: 13, recordedBy: "u" },
      // 8 Dec 00:00 PHT — the next business day, not 7 December
      { saleId: "3", saleDatetime: "2026-12-07T16:00:00Z", totalAmount: 5, recordedBy: "u" },
    ];

    const series = sevenDaySeries(sales, weekKeys, "2026-12-10");

    expect(series).toHaveLength(7);
    expect(series.map((day) => day.total)).toEqual([0, 0, 25, 13, 5, 0, 0]);
    expect(series.map((day) => day.count)).toEqual([0, 0, 1, 1, 1, 0, 0]);
    expect(series[2].weekday).toBe("Sun");
    expect(series[6].isToday).toBe(true);
    expect(series[5].isToday).toBe(false);
  });

  it("ignores rows outside the window and unreadable timestamps", () => {
    const sales = [
      { saleId: "1", saleDatetime: "2026-11-30T02:00:00Z", totalAmount: 99, recordedBy: "u" },
      { saleId: "2", saleDatetime: "not-a-date", totalAmount: 99, recordedBy: "u" },
    ];
    const series = sevenDaySeries(sales, weekKeys, "2026-12-10");
    expect(series.reduce((sum, day) => sum + day.total, 0)).toBe(0);
  });

  it("adds up a day with several sales", () => {
    const sales = [
      { saleId: "1", saleDatetime: "2026-12-10T01:00:00Z", totalAmount: 13, recordedBy: "u" },
      { saleId: "2", saleDatetime: "2026-12-10T09:00:00Z", totalAmount: 25, recordedBy: "u" },
    ];
    const series = sevenDaySeries(sales, weekKeys, "2026-12-10");
    expect(series[series.length - 1]).toMatchObject({ total: 38, count: 2, isToday: true });
  });
});

describe("role visibility", () => {
  it("gives owners and managers the full summary and stock activity", () => {
    expect(dashboardVisibility("Owner")).toEqual({
      sales: true,
      inventorySummary: true,
      activity: "movements",
    });
    expect(dashboardVisibility("Manager")).toEqual({
      sales: true,
      inventorySummary: true,
      activity: "movements",
    });
  });

  it("gives a cashier sales and own sales activity, but no inventory analytics", () => {
    expect(dashboardVisibility("Cashier")).toEqual({
      sales: true,
      inventorySummary: false,
      activity: "sales",
    });
  });

  it("gives inventory staff the stock summary and no sales block", () => {
    expect(dashboardVisibility("Inventory Staff")).toEqual({
      sales: false,
      inventorySummary: true,
      activity: "movements",
    });
  });
});

describe("dashboard rendering", () => {
  it("shows the three stock states, the average and the seven-day strip", async () => {
    const now = new Date();
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    mocks.listProducts.mockResolvedValue({
      status: "ok",
      products: [
        product({ productId: "1", sellableQuantity: 0, isLowStock: true }),
        product({ productId: "2", sellableQuantity: 0, isLowStock: true }),
        product({ productId: "3", sellableQuantity: 3, isLowStock: true }),
        product({ productId: "4", sellableQuantity: 12, isLowStock: false }),
      ],
    });
    mocks.listSalesBetween.mockResolvedValue({
      status: "ok",
      sales: [sale("1", 13, now), sale("2", 25, now), sale("3", 20, yesterday)],
    });
    mocks.listMovements.mockResolvedValue({
      status: "ok",
      movements: [movement({ movementId: "9", movementType: "received", quantity: 5 })],
    });

    const html = renderToStaticMarkup(await DashboardPage());

    expect(html).toContain("In stock");
    expect(html).toContain("Low stock");
    expect(html).toContain("Out of stock");
    expect(html).toContain("4 products: 1 in stock, 1 low stock, 2 out of stock");
    expect(html).toContain("Average transaction");
    // `Money` draws the symbol and the digits in separate spans.
    expect(html).toContain(">19<");
    expect(html).toContain("₱18 more than yesterday");
    expect(html).toContain("Last 7 days");
    expect(html).toContain("Received");
    expect(html).toContain("Recent activity");
    expect(html).toContain("View all movements");
    expect(html).toContain("Philippine time");
  });

  it("keeps zero-sale days honest and shows an em dash for the average", async () => {
    mocks.listSalesBetween.mockResolvedValue({ status: "ok", sales: [] });

    const html = renderToStaticMarkup(await DashboardPage());

    expect(html).toContain("No transactions recorded today.");
    expect(html).toContain("No prior sales");
    expect(html).toContain("No sales recorded in the last 7 days.");
    expect(html).not.toContain("0%");
    // Five zero-day readings plus the average em dash: no invented value.
    expect(html).toContain("₱0");
  });

  it("gives a cashier no inventory analytics and its own sales activity", async () => {
    mocks.requireAccount.mockResolvedValue(account("Cashier"));

    const html = renderToStaticMarkup(await DashboardPage());

    expect(html).toContain("Here&#x27;s your shift at a glance");
    expect(html).toContain("Your sales today");
    expect(html).not.toContain("Out of stock");
    expect(html).not.toContain("In stock");
    expect(html).toContain("Low Sellable Stock");
    expect(html).toContain("No sales recorded today.");
    expect(mocks.listMovements).not.toHaveBeenCalled();
  });

  it("gives inventory staff the stock summary and no sales figures", async () => {
    mocks.requireAccount.mockResolvedValue(account("Inventory Staff"));

    const html = renderToStaticMarkup(await DashboardPage());

    expect(html).toContain("Here&#x27;s your stock at a glance");
    expect(html).toContain("Out of stock");
    expect(html).not.toContain("Transactions");
    expect(mocks.listSalesBetween).not.toHaveBeenCalled();
  });

  it("states an activity failure instead of showing an empty list", async () => {
    mocks.listMovements.mockResolvedValue({ status: "error" });

    const html = renderToStaticMarkup(await DashboardPage());

    expect(html).toContain("Activity could not be loaded");
    expect(html).not.toContain("No stock movements recorded yet.");
  });

  it("shows the empty activity state when nothing is recorded", async () => {
    const html = renderToStaticMarkup(await DashboardPage());
    expect(html).toContain("No stock movements recorded yet.");
  });
});
