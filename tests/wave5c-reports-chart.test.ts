/**
 * Wave 5C — the Reports chart states its own grouping.
 *
 * A reader must never have to infer whether a column is a day, a week or a
 * month, and the same period must still show the same total. These tests render
 * the real page with mocked reads (no database is touched).
 */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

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
  mocks.listProducts.mockResolvedValue({ status: "ok", products: [] });
  mocks.listProductCosts.mockResolvedValue(null);
  mocks.listSalesBetween.mockResolvedValue({ status: "ok", sales: SALES });
  mocks.listPaymentSummaries.mockResolvedValue({ status: "ok", summaries: [], changes: [] });
  mocks.listTopSellersForSales.mockResolvedValue({ status: "ok", sellers: [] });
});

describe("chart grouping is stated", () => {
  it("keeps a short period per day and does not claim a grouping", async () => {
    const html = await render({ from: "2026-12-04", to: "2026-12-10" });

    expect(html).toContain("Sales by day");
    expect(html).toContain("2 of 7 days had sales");
    expect(html).not.toContain("grouped by");
  });

  it("groups a 31-day period by week and says so", async () => {
    const html = await render({ from: "2026-11-10", to: "2026-12-10" });

    expect(html).toContain("Sales by week");
    expect(html).toContain("grouped by week");
    // Both sales fall in the same week (1–7 Dec), so one of five weeks sold.
    expect(html).toContain("1 of 5 weeks had sales");
    expect(html).toContain("bars scaled to the busiest week");
    expect(html).not.toContain("Sales by day");
  });

  it("groups a 365-day period by month and says so", async () => {
    const html = await render({ from: "2025-12-11", to: "2026-12-10" });

    expect(html).toContain("Sales by month");
    expect(html).toContain("grouped by month");
    expect(html).toContain("₱252");
  });
});

describe("chart accessibility survives the grouping", () => {
  it("keeps one spoken sentence per bucket", async () => {
    const html = await render({ from: "2026-11-10", to: "2026-12-10" });

    // The week that holds both sales, in full, for a screen reader.
    expect(html).toContain("1–7 Dec 2026: ₱252, 2 sales");
    // And a quiet week is still announced as zero, not omitted.
    expect(html).toContain("10–16 Nov 2026: ₱0, 0 sales");
    expect(html).toContain("8–10 Dec 2026: ₱0, 0 sales");
    expect((html.match(/class="sr-only"/g) ?? []).length).toBeGreaterThanOrEqual(5);
  });

  it("states the range in the caption so the buckets stay verifiable", async () => {
    const html = await render({ from: "2026-11-10", to: "2026-12-10" });
    expect(html).toContain("Showing");
    expect(html).toContain("31 days");
  });
});
