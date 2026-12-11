/**
 * Wave 5C — report series grouping.
 *
 * The chart has three grains now: day up to 14 days, week from 15 to 91 days and
 * month beyond that. The point of these tests is that the grain, the labels and
 * the totals are decided in one pure function, so a chart can never disagree with
 * the figures beside it and no peso is lost when days are added together.
 */
import { describe, expect, it } from "vitest";

import {
  DAILY_GRAIN_MAX_DAYS,
  WEEKLY_GRAIN_MAX_DAYS,
  salesSeries,
} from "@/lib/reports/series";

/** Manila time: `02:00Z` on 6 Dec is 10:00 on 6 December in the Philippines. */
const SALES = [
  { saleDatetime: "2026-12-06T02:00:00Z", totalAmount: 152 },
  { saleDatetime: "2026-12-07T03:00:00Z", totalAmount: 100 },
];

const sum = (values: readonly number[]) =>
  Math.round(values.reduce((total, value) => total + value, 0) * 100) / 100;

describe("grain thresholds", () => {
  it("states the two thresholds once", () => {
    expect(DAILY_GRAIN_MAX_DAYS).toBe(14);
    expect(WEEKLY_GRAIN_MAX_DAYS).toBe(91);
  });

  it("draws a 14-day period per day", () => {
    const series = salesSeries(SALES, "2026-12-01", "2026-12-14");
    expect(series.grain).toBe("day");
    expect(series.points).toHaveLength(14);
    // Every day appears, including the days with no sale.
    expect(series.points.map((point) => point.value)).toEqual([
      0, 0, 0, 0, 0, 152, 100, 0, 0, 0, 0, 0, 0, 0,
    ]);
    expect(series.points[5].label).toBe("Sun 6");
    expect(series.points[5].longLabel).toBe("Sun 6 Dec 2026");
    expect(series.total).toBe(252);
    expect(series.sellingPoints).toBe(2);
  });

  it("groups a 15-day period by week", () => {
    const series = salesSeries(SALES, "2026-12-01", "2026-12-15");
    expect(series.grain).toBe("week");
    expect(series.points).toHaveLength(3);
    expect(series.points.map((point) => point.label)).toEqual([
      "1–7 Dec",
      "8–14 Dec",
      "15 Dec",
    ]);
    expect(series.points.map((point) => point.value)).toEqual([252, 0, 0]);
    expect(series.points.map((point) => point.count)).toEqual([2, 0, 0]);
  });

  it("groups a 31-day period into five weeks", () => {
    const series = salesSeries(SALES, "2026-11-10", "2026-12-10");
    expect(series.grain).toBe("week");
    expect(series.points).toHaveLength(5);
    expect(series.points[0].label).toBe("10–16 Nov");
    expect(series.points[4].label).toBe("8–10 Dec");
    // 6 and 7 December fall in the fourth window (1–7 Dec).
    expect(series.points[3].value).toBe(252);
    expect(series.total).toBe(252);
  });

  it("keeps the daily grain for a single day", () => {
    const series = salesSeries(SALES, "2026-12-06", "2026-12-06");
    expect(series.grain).toBe("day");
    expect(series.points).toHaveLength(1);
    expect(series.points[0]).toMatchObject({ label: "Sun 6", value: 152, count: 1 });
  });
});

describe("month boundaries and labels", () => {
  it("labels a week that crosses a month on both sides", () => {
    const series = salesSeries(SALES, "2026-11-25", "2026-12-15");
    expect(series.grain).toBe("week");
    expect(series.points.map((point) => point.label)).toEqual([
      "25 Nov–1 Dec",
      "2–8 Dec",
      "9–15 Dec",
    ]);
    expect(series.points[0].longLabel).toBe("25 Nov 2026–1 Dec 2026");
  });

  it("marks the first bucket and every month change as a boundary", () => {
    const series = salesSeries(SALES, "2026-11-25", "2026-12-15");
    // Bucket 0 starts the period, bucket 1 starts December, bucket 2 is inside it.
    expect(series.points.map((point) => point.boundary)).toEqual([true, true, false]);
    // A boundary bucket carries its month for a crowded axis.
    expect(series.points[1].axis).toBe("2 Dec");
  });

  it("gives a repeated month name its year", () => {
    const series = salesSeries(SALES, "2025-12-11", "2026-12-10");
    expect(series.grain).toBe("month");
    // Thirteen months, from December 2025 to December 2026.
    expect(series.points).toHaveLength(13);
    expect(series.points[0].key).toBe("2025-12");
    expect(series.points[12].key).toBe("2026-12");
    // "Dec" appears twice, so both carry a year and cannot be confused.
    expect(series.points[0].axis).toBe("Dec ’25");
    expect(series.points[12].axis).toBe("Dec ’26");
    expect(series.points[12].label).toBe("Dec 2026");
    // A month that appears once stays short.
    expect(series.points[1].axis).toBe("Jan");
  });

  it("groups a 365-day period into months", () => {
    const series = salesSeries(SALES, "2025-12-11", "2026-12-10");
    expect(series.points.length).toBeLessThanOrEqual(13);
    expect(series.total).toBe(252);
  });
});

describe("totals are preserved exactly", () => {
  it("adds up to the same total in every grain", () => {
    const daily = salesSeries(SALES, "2026-11-25", "2026-12-08");
    const weekly = salesSeries(SALES, "2026-11-25", "2026-12-15");
    const monthly = salesSeries(SALES, "2025-12-11", "2026-12-10");

    expect(daily.total).toBe(252);
    expect(weekly.total).toBe(252);
    expect(monthly.total).toBe(252);
    expect(sum(daily.points.map((point) => point.value))).toBe(252);
    expect(sum(weekly.points.map((point) => point.value))).toBe(252);
    expect(sum(monthly.points.map((point) => point.value))).toBe(252);
  });

  it("counts every sale once when a short last week holds sales", () => {
    // 17 days: two full weeks and a three-day tail that holds both sales.
    const sales = [
      { saleDatetime: "2026-12-15T02:00:00Z", totalAmount: 40 }, // 15 Dec 10:00
      { saleDatetime: "2026-12-16T02:00:00Z", totalAmount: 2.5 }, // 16 Dec 10:00
    ];
    const series = salesSeries(sales, "2026-12-01", "2026-12-17");
    expect(series.grain).toBe("week");
    expect(series.points).toHaveLength(3);
    expect(series.points[2].label).toBe("15–17 Dec");
    expect(series.points[2].value).toBe(42.5);
    expect(series.points[2].count).toBe(2);
    expect(series.total).toBe(42.5);
  });

  it("rounds money to two decimals after adding", () => {
    const sales = [
      { saleDatetime: "2026-12-02T02:00:00Z", totalAmount: 0.1 },
      { saleDatetime: "2026-12-03T02:00:00Z", totalAmount: 0.2 },
    ];
    const series = salesSeries(sales, "2026-12-01", "2026-12-15");
    expect(series.total).toBe(0.3);
    expect(series.points[0].value).toBe(0.3);
  });

  it("keeps a quiet period as real zeros", () => {
    const series = salesSeries([], "2026-11-10", "2026-12-10");
    expect(series.grain).toBe("week");
    expect(series.points).toHaveLength(5);
    expect(series.points.every((point) => point.value === 0 && point.count === 0)).toBe(true);
    expect(series.sellingPoints).toBe(0);
    expect(series.total).toBe(0);
  });

  it("returns no points for an unreadable range", () => {
    const series = salesSeries(SALES, "nope", "2026-12-10");
    expect(series.points).toEqual([]);
    expect(series.total).toBe(0);
  });
});
