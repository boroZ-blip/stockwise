/**
 * Business time for Stockwise.
 *
 * The store trades on Philippine time (`Asia/Manila`, UTC+8) and the business
 * day starts at midnight there. Database timestamps stay in UTC — nothing here
 * changes storage — so every screen that says "today" must convert with these
 * helpers instead of reading the server clock or the browser clock.
 *
 * Why a module instead of `new Date().getHours()`:
 *  - a server component runs in the deployment's timezone (UTC on Vercel), so
 *    server-local hours and server-local midnights are the wrong day for a
 *    Philippine shop;
 *  - a client component runs in the viewer's timezone, which may be anything;
 *  - both would disagree with each other and with the SQL day boundary.
 *
 * The zone is resolved through `Intl` (no dependency, no hard-coded offset), and
 * the offset is read at the instant being converted, so this stays correct even
 * if the zone rules ever change.
 */

export const BUSINESS_TIME_ZONE = "Asia/Manila";

const DAY_MS = 86_400_000;

const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTH_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

const PARTS_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  timeZone: BUSINESS_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  timeZone: BUSINESS_TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export type BusinessParts = {
  year: number;
  month: number; // 1–12
  day: number; // 1–31
  hour: number; // 0–23, Philippine time
  minute: number;
  second: number;
};

function partValue(parts: Intl.DateTimeFormatPart[], type: Intl.DateTimeFormatPartTypes): number {
  const value = parts.find((part) => part.type === type)?.value;
  const parsed = value === undefined ? Number.NaN : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** The Philippine calendar fields for an instant (default: now). */
export function businessParts(instant: Date = new Date()): BusinessParts {
  const parts = PARTS_FORMATTER.formatToParts(instant);
  return {
    year: partValue(parts, "year"),
    month: partValue(parts, "month"),
    day: partValue(parts, "day"),
    hour: partValue(parts, "hour"),
    minute: partValue(parts, "minute"),
    second: partValue(parts, "second"),
  };
}

/**
 * Offset of the business zone at an instant, in milliseconds (UTC+8 = +28,800,000).
 *
 * Derived, not hard-coded: the wall-clock fields for the instant are compared
 * with the same fields read as UTC.
 */
function zoneOffsetMs(instant: Date): number {
  const parts = businessParts(instant);
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/**
 * Midnight in the business zone for a Philippine civil date, as a UTC instant.
 *
 * `dayOffset` shifts the civil date first, so month and year roll over through
 * `Date.UTC` without a manual carry.
 */
function businessMidnightMs(
  parts: Pick<BusinessParts, "year" | "month" | "day">,
  dayOffset: number,
): number {
  const civil = Date.UTC(parts.year, parts.month - 1, parts.day + dayOffset);
  let instant = civil - zoneOffsetMs(new Date(civil));
  // Re-read the offset at the resolved instant: this is exact for a zone whose
  // offset changes at midnight, and a no-op for Asia/Manila.
  const corrected = civil - zoneOffsetMs(new Date(instant));
  if (corrected !== instant) instant = corrected;
  return instant;
}

/** Start of the business day that contains `now`, optionally shifted by days. */
export function startOfBusinessDay(now: Date = new Date(), dayOffset = 0): Date {
  return new Date(businessMidnightMs(businessParts(now), dayOffset));
}

/** Start of the business day as an ISO timestamp (what the queries filter on). */
export function startOfBusinessDayIso(now: Date = new Date(), dayOffset = 0): string {
  return startOfBusinessDay(now, dayOffset).toISOString();
}

/** Last millisecond of the business day that contains `now`. */
export function endOfBusinessDayIso(now: Date = new Date()): string {
  return new Date(businessMidnightMs(businessParts(now), 1) - 1).toISOString();
}

/** `2026-12-10` for the business day that contains the instant. */
export function businessDayKey(instant: Date): string {
  const parts = businessParts(instant);
  const month = String(parts.month).padStart(2, "0");
  const day = String(parts.day).padStart(2, "0");
  return `${parts.year}-${month}-${day}`;
}

/**
 * `count` business-day keys, oldest first, ending with the day that contains
 * `now`. Used by the seven-day strip so the labels and the query window are the
 * same calendar.
 */
export function businessDayKeys(now: Date = new Date(), count = 7): string[] {
  const keys: string[] = [];
  for (let index = count - 1; index >= 0; index -= 1) {
    keys.push(businessDayKey(startOfBusinessDay(now, -index)));
  }
  return keys;
}

/** Greeting for the Philippine hour, not the server's or the browser's. */
export function greetingForBusinessTime(now: Date = new Date()): string {
  const { hour } = businessParts(now);
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function keyAsUtc(key: string): Date {
  return new Date(`${key}T00:00:00.000Z`);
}

/** `2026-12-08` → `Mon`. */
export function weekdayShort(key: string): string {
  return WEEKDAY_SHORT[keyAsUtc(key).getUTCDay()] ?? "";
}

/** `2026-12-08` → `8`. */
export function dayOfMonth(key: string): number {
  return keyAsUtc(key).getUTCDate();
}

/** `2026-12-08` → `8 Dec 2026` (a calendar date, never shifted by a timezone). */
export function formatBusinessDay(key: string): string {
  const date = keyAsUtc(key);
  if (Number.isNaN(date.getTime())) return key;
  return `${date.getUTCDate()} ${MONTH_SHORT[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** `2026-12-04` … `2026-12-10` → `4–10 Dec 2026`, or a full range across months. */
export function formatBusinessDayRange(startKey: string, endKey: string): string {
  if (startKey === endKey) return formatBusinessDay(startKey);
  const start = keyAsUtc(startKey);
  const end = keyAsUtc(endKey);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return `${startKey}–${endKey}`;
  const sameMonth =
    start.getUTCFullYear() === end.getUTCFullYear() && start.getUTCMonth() === end.getUTCMonth();
  if (sameMonth) {
    return `${start.getUTCDate()}–${end.getUTCDate()} ${MONTH_SHORT[end.getUTCMonth()]} ${end.getUTCFullYear()}`;
  }
  return `${formatBusinessDay(startKey)} – ${formatBusinessDay(endKey)}`;
}

// ---------------------------------------------------------------------------
// Calendar-date keys (Wave 5B).
//
// A Reports period arrives from the URL as two `YYYY-MM-DD` values. Those are
// Philippine calendar dates, not UTC instants, so they resolve to midnight and
// end-of-day in Asia/Manila — never `T00:00:00Z`, which is 08:00 in Manila.
// ---------------------------------------------------------------------------

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Parse a `YYYY-MM-DD` key into civil fields, or null when it is not a real date. */
export function parseBusinessDateKey(
  key: unknown,
): { year: number; month: number; day: number } | null {
  if (typeof key !== "string" || !DATE_KEY_PATTERN.test(key)) return null;
  const [year, month, day] = key.split("-").map(Number);
  const asUtc = Date.UTC(year, month - 1, day);
  const date = new Date(asUtc);
  // Rejects 2026-02-31 and 2026-13-01: the fields must round-trip.
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/** A real `YYYY-MM-DD` calendar date. */
export function isBusinessDateKey(value: unknown): value is string {
  return parseBusinessDateKey(value) !== null;
}

/** Midnight at the start of a Philippine calendar date, as a UTC ISO instant. */
export function businessDayStartIsoFromKey(key: string): string | null {
  const parts = parseBusinessDateKey(key);
  if (parts === null) return null;
  return new Date(businessMidnightMs(parts, 0)).toISOString();
}

/** Last millisecond of a Philippine calendar date, as a UTC ISO instant. */
export function businessDayEndIsoFromKey(key: string): string | null {
  const parts = parseBusinessDateKey(key);
  if (parts === null) return null;
  return new Date(businessMidnightMs(parts, 1) - 1).toISOString();
}

/** Shift a calendar date by whole days: `2026-12-31`, +1 → `2027-01-01`. */
export function addBusinessDaysToKey(key: string, days: number): string | null {
  const parts = parseBusinessDateKey(key);
  if (parts === null || !Number.isInteger(days)) return null;
  const shifted = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  const month = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const day = String(shifted.getUTCDate()).padStart(2, "0");
  return `${shifted.getUTCFullYear()}-${month}-${day}`;
}

/**
 * Calendar days covered by an inclusive date range: `2026-12-06`…`2026-12-07`
 * is 2 days. Returns NaN when either key is not a real date.
 */
export function businessDaySpanDays(startKey: string, endKey: string): number {
  const start = parseBusinessDateKey(startKey);
  const end = parseBusinessDateKey(endKey);
  if (start === null || end === null) return Number.NaN;
  const startMs = Date.UTC(start.year, start.month - 1, start.day);
  const endMs = Date.UTC(end.year, end.month - 1, end.day);
  return Math.round((endMs - startMs) / DAY_MS) + 1;
}

/** `2026-12-06` → `2026-12`. */
export function businessMonthKey(key: string): string | null {
  const parts = parseBusinessDateKey(key);
  if (parts === null) return null;
  return `${parts.year}-${String(parts.month).padStart(2, "0")}`;
}

/** `2026-12` → `Dec 2026`. */
export function formatBusinessMonth(monthKey: string): string {
  const date = keyAsUtc(`${monthKey}-01`);
  if (Number.isNaN(date.getTime())) return monthKey;
  return `${MONTH_SHORT[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** A stored UTC timestamp in Philippine time: `6 Dec 2026, 19:15`. */
export function formatBusinessDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return DATE_TIME_FORMATTER.format(date);
}

/** Milliseconds in one business day (used by callers that step a window). */
export const BUSINESS_DAY_MS = DAY_MS;
