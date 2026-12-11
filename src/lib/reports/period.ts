/**
 * Reports period resolution (Wave 5B).
 *
 * The Reports period arrives from the URL as two `YYYY-MM-DD` values. They are
 * **Philippine calendar dates**, so each resolves to midnight and to one
 * millisecond before the next midnight in `Asia/Manila` — not to
 * `T00:00:00Z`, which is 08:00 in Manila and silently shifted the window by a
 * working morning.
 *
 * The range is inclusive at both ends, in whole calendar days: 6–7 December is
 * two days. A period longer than 365 days is rejected here, on the server, before
 * any query runs, so a hand-edited URL cannot bypass the approved maximum.
 *
 * Pure: no Supabase, React or DOM, so every rule is unit-testable.
 */

import {
  addBusinessDaysToKey,
  businessDayEndIsoFromKey,
  businessDayKey,
  businessDaySpanDays,
  businessDayStartIsoFromKey,
  isBusinessDateKey,
} from "@/lib/time/business-time";

/** Approved maximum for one report period (calendar days, inclusive). */
export const MAX_REPORT_RANGE_DAYS = 365;

export type ReportPeriod = {
  fromKey: string;
  toKey: string;
  /** Inclusive start: midnight Philippine time, as a UTC ISO instant. */
  fromIso: string;
  /** Inclusive end: the last millisecond of the Philippine day, UTC ISO. */
  toIso: string;
  /** Calendar days covered, inclusive. */
  dayCount: number;
};

export type PeriodResolution =
  | { status: "ok"; period: ReportPeriod }
  | { status: "invalid"; message: string };

function clean(value: string | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function toPeriod(fromKey: string, toKey: string): PeriodResolution {
  const fromIso = businessDayStartIsoFromKey(fromKey);
  const toIso = businessDayEndIsoFromKey(toKey);
  const dayCount = businessDaySpanDays(fromKey, toKey);
  if (fromIso === null || toIso === null || !Number.isFinite(dayCount) || dayCount < 1) {
    return { status: "invalid", message: "Enter the start and end dates as calendar dates." };
  }
  return { status: "ok", period: { fromKey, toKey, fromIso, toIso, dayCount } };
}

/**
 * Resolve the `from`/`to` query parameters into one inclusive business period.
 *
 *  - neither given → today (the Philippine business day);
 *  - one given → invalid, because half a range cannot be reported on;
 *  - reversed → invalid;
 *  - longer than 365 days → invalid, with the maximum stated;
 *  - otherwise → the period, with both bounds at Philippine midnight.
 */
export function resolveReportPeriod(
  from?: string,
  to?: string,
  now: Date = new Date(),
): PeriodResolution {
  const fromKey = clean(from);
  const toKey = clean(to);

  if (fromKey === null && toKey === null) {
    const today = businessDayKey(now);
    return toPeriod(today, today);
  }
  if (fromKey === null || toKey === null) {
    return { status: "invalid", message: "Choose both a start date and an end date." };
  }
  if (!isBusinessDateKey(fromKey) || !isBusinessDateKey(toKey)) {
    return { status: "invalid", message: "Enter the start and end dates as calendar dates." };
  }

  const dayCount = businessDaySpanDays(fromKey, toKey);
  if (dayCount < 1) {
    return { status: "invalid", message: "The start date must be on or before the end date." };
  }
  if (dayCount > MAX_REPORT_RANGE_DAYS) {
    return {
      status: "invalid",
      message: `Reports cover at most ${MAX_REPORT_RANGE_DAYS} days. Choose a shorter range.`,
    };
  }
  return toPeriod(fromKey, toKey);
}

export type PeriodPreset = "today" | "last-7" | "last-30";

export const PERIOD_PRESETS: readonly { id: PeriodPreset; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "last-7", label: "Last 7 days" },
  { id: "last-30", label: "Last 30 days" },
];

/** Preset ranges as Philippine calendar keys, for the quick-range links. */
export function presetRange(
  preset: PeriodPreset,
  now: Date = new Date(),
): { from: string; to: string } {
  const toKey = businessDayKey(now);
  const back = preset === "last-7" ? 6 : preset === "last-30" ? 29 : 0;
  const fromKey = back === 0 ? toKey : (addBusinessDaysToKey(toKey, -back) ?? toKey);
  return { from: fromKey, to: toKey };
}

/** `/reports?from=…&to=…`, or `/reports` for today. */
export function presetHref(preset: PeriodPreset, now: Date = new Date()): string {
  const range = presetRange(preset, now);
  return `/reports?from=${range.from}&to=${range.to}`;
}
