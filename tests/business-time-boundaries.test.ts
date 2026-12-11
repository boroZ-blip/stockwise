import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { formatBusinessDateTime } from "@/lib/time/business-time";

/**
 * Wave 6, 6A-2 — the Philippine business date on the sale record and on the
 * receipt.
 *
 * Both screens used to print the first ten characters of the stored UTC
 * timestamp, so a sale recorded between 00:00 and 08:00 Manila showed the
 * previous day. These tests pin the boundary behaviour and the two call sites.
 */

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("Manila midnight boundary", () => {
  it("keeps the same date a second before midnight", () => {
    expect(formatBusinessDateTime("2026-12-10T15:59:00Z")).toBe("10 Dec 2026, 23:59");
  });

  it("rolls over exactly at midnight", () => {
    expect(formatBusinessDateTime("2026-12-10T16:00:00Z")).toBe("11 Dec 2026, 00:00");
  });

  it("shows the new date for an early morning sale", () => {
    expect(formatBusinessDateTime("2026-12-10T16:30:00Z")).toBe("11 Dec 2026, 00:30");
  });

  it("rolls the year over", () => {
    expect(formatBusinessDateTime("2026-12-31T16:00:00Z")).toBe("1 Jan 2027, 00:00");
  });

  it("keeps the last minute of the year on the old date", () => {
    expect(formatBusinessDateTime("2026-12-31T15:59:00Z")).toBe("31 Dec 2026, 23:59");
  });
});

describe("sale detail and receipt date rendering", () => {
  it("sale detail uses the business-time helper, not a UTC slice", () => {
    const source = read("src/app/reports/sales/[saleId]/page.tsx");
    expect(source).toContain("formatBusinessDateTime(sale.sale_datetime)");
    expect(source).not.toContain("sale_datetime).slice(0, 10)");
    expect(source).not.toContain(".slice(0, 10)");
  });

  it("the receipt uses the business-time helper, not a UTC slice", () => {
    const source = read("src/components/pos/receipt-view.tsx");
    expect(source).toContain("formatBusinessDateTime(sale.saleDatetime)");
    expect(source).not.toContain(".slice(0, 10)");
  });
});
