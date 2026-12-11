/**
 * Report series (Wave 5B, regrouped in Wave 5C).
 *
 * One rule, stated once, in three steps:
 *
 *  - a period of **14 days or fewer** is drawn per Philippine business day;
 *  - a period of **15 to 91 days** is drawn per week (the week starts on the
 *    period's first day, so no peso is lost at either end);
 *  - a longer period is drawn per month, which is also where a repeated month
 *    name needs its year to stay unambiguous.
 *
 * Every bucket is a total of the sale rows the report already read, so a chart
 * can never disagree with the figures beside it, and a bucket with no sales is a
 * real zero rather than a missing bar. Grouping is pure addition: the sum of the
 * buckets is the sum of the sales, whatever the grain.
 *
 * Pure: no Supabase, React or DOM.
 */

import {
  addBusinessDaysToKey,
  businessDayKey,
  businessDaySpanDays,
  businessMonthKey,
  dayOfMonth,
  formatBusinessMonth,
  weekdayShort,
} from "@/lib/time/business-time";

export type SalePointInput = { saleDatetime: string; totalAmount: number };

/** Which bucket one point represents. */
export type ReportGrain = "day" | "week" | "month";

export type ReportPoint = {
  /** Day key (`2026-12-06`), week start day key, or month key (`2026-12`). */
  key: string;
  /** Full axis label: `Sun 6`, `1–7 Dec` or `Dec 2026`. */
  label: string;
  /** Narrow axis text for a crowded axis: `6`, `1 Dec` or `Dec`. */
  axis: string;
  /** Longer label for the accessible sentence: `Sun 6 Dec`, `1–7 Dec 2026`. */
  longLabel: string;
  /**
   * True for the first bucket and for the bucket that starts a new month. On a
   * crowded axis only these points print a label, which is what marks the month
   * boundaries on a weekly or monthly chart.
   */
  boundary: boolean;
  value: number;
  count: number;
};

export type ReportSeries = {
  grain: ReportGrain;
  points: ReportPoint[];
  total: number;
  /** Buckets in the period that recorded at least one sale. */
  sellingPoints: number;
};

/** Daily buckets up to this length; weekly up to the second value; monthly after. */
export const DAILY_GRAIN_MAX_DAYS = 14;
export const WEEKLY_GRAIN_MAX_DAYS = 91;

const DAYS_PER_WEEK = 7;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function toBuckets(
  sales: readonly SalePointInput[],
  keyOf: (sale: SalePointInput) => string | null,
): Map<string, { value: number; count: number }> {
  const buckets = new Map<string, { value: number; count: number }>();
  for (const sale of sales) {
    const key = keyOf(sale);
    if (key === null) continue;
    const entry = buckets.get(key) ?? { value: 0, count: 0 };
    entry.value += sale.totalAmount;
    entry.count += 1;
    buckets.set(key, entry);
  }
  return buckets;
}

function saleDayKey(sale: SalePointInput): string | null {
  const date = new Date(sale.saleDatetime);
  if (Number.isNaN(date.getTime())) return null;
  return businessDayKey(date);
}

function saleMonthKey(sale: SalePointInput): string | null {
  const dayKey = saleDayKey(sale);
  return dayKey === null ? null : businessMonthKey(dayKey);
}

/** `Dec` from `Dec 2026`; no new time helper is introduced for one split. */
function monthShort(monthKey: string): string {
  return formatBusinessMonth(monthKey)?.split(" ")[0] ?? monthKey;
}

/** `2026` from `Dec 2026`. */
function monthYear(monthKey: string): string {
  return formatBusinessMonth(monthKey)?.split(" ")[1] ?? "";
}

function sumPoints(points: readonly ReportPoint[]): number {
  return round2(points.reduce((sum, point) => sum + point.value, 0));
}

function sellingCount(points: readonly ReportPoint[]): number {
  return points.filter((point) => point.count > 0).length;
}

/** One point per calendar day, including the days with no sales. */
function dayPoints(
  sales: readonly SalePointInput[],
  fromKey: string,
  dayCount: number,
): ReportPoint[] {
  const buckets = toBuckets(sales, saleDayKey);
  const points: ReportPoint[] = [];

  for (let index = 0; index < dayCount; index += 1) {
    const key = addBusinessDaysToKey(fromKey, index);
    if (key === null) continue;
    const bucket = buckets.get(key) ?? { value: 0, count: 0 };
    const weekday = weekdayShort(key);
    const day = dayOfMonth(key);
    const month = businessMonthKey(key) ?? "";
    points.push({
      key,
      label: `${weekday} ${day}`,
      axis: String(day),
      longLabel: `${weekday} ${day} ${monthShort(month)} ${monthYear(month)}`.trim(),
      boundary: index === 0 || dayOfMonth(key) === 1,
      value: round2(bucket.value),
      count: bucket.count,
    });
  }

  return points;
}

/**
 * One point per seven-day window, starting on the period's first day. The last
 * window is short when the period does not divide by seven, so every day in the
 * period falls in exactly one bucket and the totals stay exact.
 */
function weekPoints(
  sales: readonly SalePointInput[],
  fromKey: string,
  dayCount: number,
): ReportPoint[] {
  const dayBuckets = toBuckets(sales, saleDayKey);
  const points: ReportPoint[] = [];
  let previousStartMonth: string | null = null;

  for (let offset = 0; offset < dayCount; offset += DAYS_PER_WEEK) {
    const lastOffset = Math.min(offset + DAYS_PER_WEEK - 1, dayCount - 1);
    const startKey = addBusinessDaysToKey(fromKey, offset);
    if (startKey === null) continue;
    const endKey = addBusinessDaysToKey(fromKey, lastOffset) ?? startKey;

    let value = 0;
    let count = 0;
    for (let day = offset; day <= lastOffset; day += 1) {
      const key = addBusinessDaysToKey(fromKey, day);
      if (key === null) continue;
      const bucket = dayBuckets.get(key);
      if (!bucket) continue;
      value += bucket.value;
      count += bucket.count;
    }

    const startMonth = businessMonthKey(startKey) ?? "";
    const endMonth = businessMonthKey(endKey) ?? "";
    const sameMonth = startMonth === endMonth;
    const startDay = dayOfMonth(startKey);
    const endDay = dayOfMonth(endKey);

    // A short last window (`15 Dec` on a 15-day range) is named as one day, not
    // as the range `15–15 Dec`.
    const singleDay = startDay === endDay && sameMonth;
    const label = singleDay
      ? `${startDay} ${monthShort(startMonth)}`
      : sameMonth
        ? `${startDay}–${endDay} ${monthShort(startMonth)}`
        : `${startDay} ${monthShort(startMonth)}–${endDay} ${monthShort(endMonth)}`;
    const longLabel = singleDay
      ? `${startDay} ${monthShort(startMonth)} ${monthYear(startMonth)}`.trim()
      : sameMonth
        ? `${startDay}–${endDay} ${monthShort(startMonth)} ${monthYear(startMonth)}`.trim()
        : `${startDay} ${monthShort(startMonth)} ${monthYear(startMonth)}–${endDay} ${monthShort(endMonth)} ${monthYear(endMonth)}`
            .replace(/\s+/g, " ")
            .trim();

    points.push({
      key: startKey,
      label,
      // A boundary week carries the month, so a crowded axis still reads as a
      // timeline instead of a run of bare day numbers.
      axis: `${startDay} ${monthShort(startMonth)}`,
      longLabel,
      boundary: previousStartMonth === null || startMonth !== previousStartMonth,
      value: round2(value),
      count,
    });
    previousStartMonth = startMonth;
  }

  return points;
}

/** One point per month touched by the period, partial first and last included. */
function monthPoints(
  sales: readonly SalePointInput[],
  fromKey: string,
  toKey: string,
): ReportPoint[] {
  const buckets = toBuckets(sales, saleMonthKey);
  const startMonth = businessMonthKey(fromKey);
  const endMonth = businessMonthKey(toKey);
  if (startMonth === null || endMonth === null) return [];

  const months: string[] = [];
  let cursorDay = `${startMonth}-01`;
  let month = startMonth;
  // Bounded by the 365-day cap plus two partial months; the guard stops a bad
  // key from looping forever.
  for (let guard = 0; guard < 400; guard += 1) {
    months.push(month);
    if (month >= endMonth) break;
    cursorDay = addBusinessDaysToKey(cursorDay, 32) ?? cursorDay;
    const next = businessMonthKey(cursorDay);
    if (next === null || next === month) break;
    month = next;
  }

  // A month name that appears twice (a range that crosses a year) is printed with
  // its year, so "Dec" never stands for two different months.
  const repeats = new Map<string, number>();
  for (const key of months) {
    const short = monthShort(key);
    repeats.set(short, (repeats.get(short) ?? 0) + 1);
  }

  return months.map((key) => {
    const bucket = buckets.get(key) ?? { value: 0, count: 0 };
    const short = monthShort(key);
    const year = monthYear(key);
    const repeated = (repeats.get(short) ?? 0) > 1;
    return {
      key,
      label: formatBusinessMonth(key) ?? key,
      axis: repeated ? `${short} ’${year.slice(-2)}` : short,
      longLabel: formatBusinessMonth(key) ?? key,
      boundary: true,
      value: round2(bucket.value),
      count: bucket.count,
    };
  });
}

/**
 * Build the series for an inclusive period.
 *
 * The grain follows the length of the period only; the caller states the grain
 * in the caption so a reader is never asked to infer it from the bars.
 */
export function salesSeries(
  sales: readonly SalePointInput[],
  fromKey: string,
  toKey: string,
): ReportSeries {
  const dayCount = businessDaySpanDays(fromKey, toKey);
  if (!Number.isFinite(dayCount) || dayCount < 1) {
    return { grain: "day", points: [], total: 0, sellingPoints: 0 };
  }

  if (dayCount <= DAILY_GRAIN_MAX_DAYS) {
    const points = dayPoints(sales, fromKey, dayCount);
    return { grain: "day", points, total: sumPoints(points), sellingPoints: sellingCount(points) };
  }

  if (dayCount <= WEEKLY_GRAIN_MAX_DAYS) {
    const points = weekPoints(sales, fromKey, dayCount);
    return { grain: "week", points, total: sumPoints(points), sellingPoints: sellingCount(points) };
  }

  const points = monthPoints(sales, fromKey, toKey);
  return { grain: "month", points, total: sumPoints(points), sellingPoints: sellingCount(points) };
}
