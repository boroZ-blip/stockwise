/**
 * Wave 5B — Reports: Philippine-time period boundaries, the 365-day maximum,
 * the report structure, the ranking measure and the payment presentation.
 *
 * The boundary rules are the point of C1/C2, so they are pinned to exact UTC
 * instants: a Philippine day starts at `16:00Z` on the previous date. The page
 * tests use mocks only — no database is touched.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { MAX_REPORT_RANGE_DAYS, presetRange, resolveReportPeriod } from "@/lib/reports/period";
import { salesSeries } from "@/lib/reports/series";
import { summarizePaymentChange, type PaymentRow } from "@/lib/reports/queries";

const mocks = vi.hoisted(() => ({
  requireAccount: vi.fn(),
  listProducts: vi.fn(),
  listProductCosts: vi.fn(),
  listSalesBetween: vi.fn(),
  listPaymentSummaries: vi.fn(),
  listTopSellersForSales: vi.fn(),
  createClient: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  notFound: vi.fn(),
  redirect: vi.fn(),
  usePathname: () => "/reports",
}));

vi.mock("@/lib/auth/session", () => ({ requireAccount: mocks.requireAccount }));

vi.mock("@/lib/inventory/queries", () => ({
  listProducts: mocks.listProducts,
  listProductCosts: mocks.listProductCosts,
}));

vi.mock("@/lib/reports/queries", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/reports/queries")>();
  return {
    ...actual,
    listSalesBetween: mocks.listSalesBetween,
    listPaymentSummaries: mocks.listPaymentSummaries,
    listTopSellersForSales: mocks.listTopSellersForSales,
  };
});

vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));

const ReportsPage = (await import("@/app/reports/page")).default;

const SALES = [
  { saleId: "1", saleDatetime: "2026-12-06T02:00:00Z", totalAmount: 152, recordedBy: "u1" },
  { saleId: "2", saleDatetime: "2026-12-07T03:00:00Z", totalAmount: 100, recordedBy: "u1" },
];

const PRODUCT = {
  productId: "9",
  productName: "Widget",
  brandName: null,
  variant: "Std",
  sellingPrice: 10,
  recordedQuantity: 0,
  quarantinedQuantity: 0,
  sellableQuantity: 0,
  lowStockLevel: 3,
  isLowStock: true,
  updatedAt: "2026-12-08T00:00:00Z",
};

function prime() {
  mocks.listProducts.mockResolvedValue({ status: "ok", products: [PRODUCT] });
  mocks.listProductCosts.mockResolvedValue(null);
  mocks.listSalesBetween.mockResolvedValue({ status: "ok", sales: SALES });
  mocks.listPaymentSummaries.mockResolvedValue({
    status: "ok",
    summaries: [{ method: "cash", count: 2, charged: 252, received: 345 }],
    changes: [
      { method: "cash", count: 2, charged: 252, received: 345, changeGiven: 93, shortfall: 0 },
    ],
  });
  mocks.listTopSellersForSales.mockResolvedValue({
    status: "ok",
    sellers: [
      {
        productId: "9",
        productName: "Widget",
        variant: "Std",
        totalQuantity: 5,
        totalRevenue: 50,
        saleCount: 2,
      },
    ],
  });
}

function render(params: Record<string, string>): Promise<string> {
  return ReportsPage({ searchParams: Promise.resolve(params) }).then(renderToStaticMarkup);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAccount.mockResolvedValue({
    userId: "u1",
    fullName: "Owner",
    username: "owner",
    email: "owner@stock.test",
    role: "Owner",
    status: "active",
  });
  prime();
});

describe("period resolution in Philippine time", () => {
  it("starts a selected date at midnight Manila and ends before the next midnight", () => {
    const result = resolveReportPeriod("2026-12-06", "2026-12-06");
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.period.fromIso).toBe("2026-12-05T16:00:00.000Z");
    expect(result.period.toIso).toBe("2026-12-06T15:59:59.999Z");
    expect(result.period.dayCount).toBe(1);
  });

  it("treats a multi-day range as inclusive calendar days", () => {
    const result = resolveReportPeriod("2026-12-06", "2026-12-07");
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.period.fromIso).toBe("2026-12-05T16:00:00.000Z");
    expect(result.period.toIso).toBe("2026-12-07T15:59:59.999Z");
    expect(result.period.dayCount).toBe(2);
  });

  it("defaults to today without a range", () => {
    const result = resolveReportPeriod(undefined, undefined, new Date("2026-12-10T10:00:00Z"));
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.period.fromKey).toBe("2026-12-10");
    expect(result.period.toKey).toBe("2026-12-10");
  });

  it("rejects half a range, impossible dates and a reversed range", () => {
    expect(resolveReportPeriod("2026-12-06", undefined)).toEqual({
      status: "invalid",
      message: "Choose both a start date and an end date.",
    });
    expect(resolveReportPeriod("2026-02-31", "2026-03-02").status).toBe("invalid");
    expect(resolveReportPeriod("6/12/2026", "2026-12-07").status).toBe("invalid");
    expect(resolveReportPeriod("2026-12-07", "2026-12-06")).toEqual({
      status: "invalid",
      message: "The start date must be on or before the end date.",
    });
  });

  it("allows 365 days and rejects 366", () => {
    expect(MAX_REPORT_RANGE_DAYS).toBe(365);
    const allowed = resolveReportPeriod("2025-12-02", "2026-12-01");
    expect(allowed.status).toBe("ok");
    if (allowed.status === "ok") expect(allowed.period.dayCount).toBe(365);

    expect(resolveReportPeriod("2025-12-01", "2026-12-01")).toEqual({
      status: "invalid",
      message: "Reports cover at most 365 days. Choose a shorter range.",
    });
  });

  it("maps presets to Philippine calendar keys", () => {
    const now = new Date("2026-12-10T02:00:00Z");
    expect(presetRange("today", now)).toEqual({ from: "2026-12-10", to: "2026-12-10" });
    expect(presetRange("last-7", now)).toEqual({ from: "2026-12-04", to: "2026-12-10" });
    expect(presetRange("last-30", now)).toEqual({ from: "2026-11-11", to: "2026-12-10" });
  });
});

describe("sales series", () => {
  it("draws every day in the range, zeros included, on Philippine days", () => {
    const series = salesSeries(SALES, "2026-12-04", "2026-12-10");
    expect(series.grain).toBe("day");
    expect(series.points).toHaveLength(7);
    expect(series.points.map((point) => point.label)).toEqual([
      "Fri 4",
      "Sat 5",
      "Sun 6",
      "Mon 7",
      "Tue 8",
      "Wed 9",
      "Thu 10",
    ]);
    expect(series.total).toBe(252);
    expect(series.sellingPoints).toBe(2);
    expect(series.points[2].value).toBe(152);
    expect(series.points[0].value).toBe(0);
  });

  it("groups a long range by month and labels it", () => {
    // Wave 5C moved the monthly threshold past 91 days (a 15–91 day period is
    // drawn per week), so the range here is longer than the old 71-day example.
    // The intent of the test — a long range is grouped by month — is unchanged.
    const series = salesSeries(SALES, "2026-06-01", "2026-12-10");
    expect(series.grain).toBe("month");
    expect(series.points.map((point) => point.key)).toEqual([
      "2026-06",
      "2026-07",
      "2026-08",
      "2026-09",
      "2026-10",
      "2026-11",
      "2026-12",
    ]);
    expect(series.points[6].value).toBe(252);
    expect(series.total).toBe(252);
  });

  it("returns no points for an unreadable range", () => {
    const series = salesSeries(SALES, "nope", "2026-12-10");
    expect(series.points).toEqual([]);
    expect(series.total).toBe(0);
  });
});

describe("payment change presentation", () => {
  const rows: PaymentRow[] = [
    { saleId: "1", method: "cash", amountCharged: 26, amountReceived: 30 },
    { saleId: "2", method: "cash", amountCharged: 13, amountReceived: 20 },
    { saleId: "3", method: "cash", amountCharged: 50, amountReceived: 50 },
    { saleId: "4", method: "e-wallet", amountCharged: 40, amountReceived: 40 },
  ];

  it("sums change only where more was received than charged", () => {
    const [cash] = summarizePaymentChange(rows);
    expect(cash).toEqual({
      method: "cash",
      count: 3,
      charged: 89,
      received: 100,
      changeGiven: 11,
      shortfall: 0,
    });
  });

  it("does not let a shortfall cancel a change", () => {
    const [cash] = summarizePaymentChange([
      { saleId: "1", method: "cash", amountCharged: 50, amountReceived: 60 },
      { saleId: "2", method: "cash", amountCharged: 50, amountReceived: 40 },
    ]);
    expect(cash.changeGiven).toBe(10);
    expect(cash.shortfall).toBe(10);
    expect(cash.received - cash.charged).toBe(0);
  });

  it("reports a non-cash method with no change", () => {
    const [, wallet] = summarizePaymentChange(rows);
    expect(wallet.changeGiven).toBe(0);
    expect(wallet.shortfall).toBe(0);
  });
});

describe("reports page", () => {
  it("uses the selected Philippine range for every figure", async () => {
    const html = await render({ from: "2026-12-06", to: "2026-12-07" });

    expect(mocks.listSalesBetween).toHaveBeenCalledWith(
      "2026-12-05T16:00:00.000Z",
      "2026-12-07T15:59:59.999Z",
    );
    expect(html).toContain("6–7 Dec 2026");
    expect(html).toContain("Summary");
    expect(html).toContain("Sales activity");
    expect(html).toContain("Sales by day");
    expect(html).toContain("Product performance");
    expect(html).toContain("Payment information");
  });

  it("ranks by units and shows revenue as secondary information", async () => {
    const html = await render({ from: "2026-12-06", to: "2026-12-07" });

    expect(html).toContain("Ranked by units sold");
    expect(html).toContain("5 units");
    expect(html).toContain("₱50 revenue");
    expect(mocks.listTopSellersForSales).toHaveBeenCalledWith(["1", "2"]);
    expect(html).not.toContain("Daily Sales Report");
  });

  it("explains received versus charged as change", async () => {
    const html = await render({ from: "2026-12-06", to: "2026-12-07" });

    expect(html).toContain("Change given");
    expect(html).toContain("₱93");
    expect(html).toContain("not revenue");
  });

  it("rejects a range longer than 365 days before reading any sales", async () => {
    const html = await render({ from: "2025-12-01", to: "2026-12-01" });

    expect(html).toContain("Reports cover at most 365 days. Choose a shorter range.");
    expect(mocks.listSalesBetween).not.toHaveBeenCalled();
    expect(mocks.listPaymentSummaries).not.toHaveBeenCalled();
    expect(mocks.listTopSellersForSales).not.toHaveBeenCalled();
    expect(html).not.toContain("Sales activity");
    expect(html).not.toContain("Product performance");
  });

  it("does not prefill the To date, so a half range is rejected (DEF-04)", async () => {
    const html = await render({ from: "2026-12-06" });

    expect(html).toContain("Choose both a start date and an end date.");
    expect(mocks.listSalesBetween).not.toHaveBeenCalled();

    const toField = html.match(/<input[^>]*id="field-to"[^>]*>/)?.[0] ?? "";
    expect(toField).toContain('value=""');
  });

  it("keeps the dates the user chose in the fields (DEF-04)", async () => {
    const html = await render({ from: "2026-12-06", to: "2026-12-07" });

    expect(html).toContain('value="2026-12-06"');
    expect(html).toContain('value="2026-12-07"');
  });

  it("rejects a hand-edited reversed range with a clear message", async () => {
    const html = await render({ from: "2026-12-07", to: "2026-12-06" });
    expect(html).toContain("The start date must be on or before the end date.");
    expect(mocks.listSalesBetween).not.toHaveBeenCalled();
  });

  it("keeps the movement history and product list off this screen", async () => {
    const html = await render({ from: "2026-12-06", to: "2026-12-07" });

    expect(html).toContain("Related screens");
    expect(html).toContain('href="/inventory/movements"');
    expect(html).not.toContain("Stock Movement History");
    expect(html).not.toContain("Current Inventory Report");
  });
});
