import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { buildDailyClosing, closingChanges } from "@/lib/reports/closing";
import {
  businessDayEndIsoFromKey,
  businessDayStartIsoFromKey,
  formatBusinessDay,
} from "@/lib/time/business-time";

/**
 * Wave 6, 6B-2 — the daily closing summary (FR-065, FR-084).
 *
 * The important rules are financial: change must never look like revenue, a
 * shortfall must never cancel a change row, and the per-method totals must add
 * up to the day total. A pure composer makes those testable without a database.
 */

const sales = [
  { saleId: "1", saleDatetime: "2026-12-10T02:00:00Z", totalAmount: 26, recordedBy: "u" },
  { saleId: "2", saleDatetime: "2026-12-10T03:00:00Z", totalAmount: 10, recordedBy: "u" },
];

const changes = [
  {
    method: "cash",
    count: 2,
    charged: 36,
    received: 100,
    changeGiven: 64,
    shortfall: 0,
  },
  {
    method: "e-wallet",
    count: 1,
    charged: 50,
    received: 45,
    changeGiven: 0,
    shortfall: 5,
  },
];

describe("buildDailyClosing", () => {
  it("totals the methods and keeps the transaction count separate", () => {
    const closing = buildDailyClosing({ dayKey: "2026-12-10", sales, changes });
    expect(closing.transactionCount).toBe(2);
    expect(closing.charged).toBe(86);
    expect(closing.received).toBe(145);
    expect(closing.changeGiven).toBe(64);
    expect(closing.shortfall).toBe(5);
  });

  it("never nets a shortfall against change", () => {
    const closing = buildDailyClosing({ dayKey: "2026-12-10", sales, changes });
    expect(closing.changeGiven).toBe(64);
    expect(closing.shortfall).toBe(5);
    expect(closing.received - closing.changeGiven).toBe(81);
  });

  it("rounds money to two decimals", () => {
    const closing = buildDailyClosing({
      dayKey: "2026-12-10",
      sales,
      changes: [
        { method: "cash", count: 1, charged: 0.1, received: 0.2, changeGiven: 0.1, shortfall: 0 },
        { method: "cash", count: 1, charged: 0.2, received: 0.2, changeGiven: 0, shortfall: 0 },
      ],
    });
    expect(closing.charged).toBe(0.3);
  });

  it("returns zeros for a day with no sales and no payments", () => {
    const closing = buildDailyClosing({ dayKey: "2026-12-10", sales: [], changes: [] });
    expect(closing).toEqual({
      dayKey: "2026-12-10",
      transactionCount: 0,
      charged: 0,
      received: 0,
      changeGiven: 0,
      shortfall: 0,
      methods: [],
    });
  });

  it("keeps the method rows the reporter produced, unmerged and unrounded again", () => {
    const rows = closingChanges([
      { saleId: "1", method: "cash", amountCharged: 26, amountReceived: 100 },
      { saleId: "2", method: "cash", amountCharged: 10, amountReceived: 10 },
      { saleId: "3", method: "e-wallet", amountCharged: 50, amountReceived: 50 },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.method === "cash")).toMatchObject({
      count: 2,
      charged: 36,
      received: 110,
      changeGiven: 74,
    });
  });
});

describe("business day window", () => {
  it("uses Manila midnight to midnight, including the early morning", () => {
    expect(businessDayStartIsoFromKey("2026-12-10")).toBe("2026-12-09T16:00:00.000Z");
    expect(businessDayEndIsoFromKey("2026-12-10")).toBe("2026-12-10T15:59:59.999Z");
  });

  it("resolves a month and a year boundary", () => {
    expect(businessDayStartIsoFromKey("2026-12-31")).toBe("2026-12-30T16:00:00.000Z");
    expect(businessDayEndIsoFromKey("2026-12-31")).toBe("2026-12-31T15:59:59.999Z");
    expect(businessDayStartIsoFromKey("2027-01-01")).toBe("2026-12-31T16:00:00.000Z");
    expect(formatBusinessDay("2027-01-01")).toBe("1 Jan 2027");
  });

  it("rejects a date that is not a real calendar date", () => {
    expect(businessDayStartIsoFromKey("2026-02-31")).toBeNull();
    expect(businessDayEndIsoFromKey("2026-13-01")).toBeNull();
  });
});

describe("closing summary screen", () => {
  const source = readFileSync(join(process.cwd(), "src/app/reports/closing/page.tsx"), "utf8");

  it("states that no cash count exists", () => {
    expect(source).toContain("does not reconcile");
    expect(source).toContain("No physical cash count is recorded");
  });

  it("states that received is not revenue and change is not a discount", () => {
    expect(source).toContain("It is not revenue");
    expect(source).toContain("It is not a discount");
  });

  it("stays behind the existing reports permission", () => {
    expect(source).toContain('can(account.role, "report.view")');
  });

  it("reads the day through the business-time helpers, never a UTC midnight", () => {
    expect(source).toContain("businessDayStartIsoFromKey");
    expect(source).toContain("businessDayEndIsoFromKey");
    expect(source).not.toContain("T00:00:00Z");
  });

  it("collects no cash count and writes nothing", () => {
    expect(source).not.toContain(".insert(");
    expect(source).not.toContain(".update(");
    expect(source).not.toContain("counted_cash");
  });
});

// The page is a server component; only its source and the composer are asserted
// here. Rendering it would require Supabase mocks that add nothing to these rules.
