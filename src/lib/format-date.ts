/**
 * Readable dates for record rows (SW-UIX-12, SW-UIX-13).
 *
 * The stored values are ISO timestamps (`2026-12-10T08:00:00Z`). The screens show
 * a day, a short month and the year instead of the raw string. Only the date part
 * is read, so the label does not shift with the viewer's timezone; an unreadable
 * value is returned exactly as stored rather than as a wrong date.
 */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** `2026-12-10T08:00:00Z` → `10 Dec 2026`. */
export function formatDayMonthYear(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  const [, year, month, day] = match;
  const monthIndex = Number(month) - 1;
  if (monthIndex < 0 || monthIndex > 11) return value;
  return `${Number(day)} ${MONTHS[monthIndex]} ${year}`;
}

/** `2026-12-10T08:42:00Z` → `10 Dec 2026, 08:42`. Date only when no time exists. */
export function formatDayMonthYearTime(value: string): string {
  const label = formatDayMonthYear(value);
  const time = /T(\d{2}:\d{2})/.exec(value);
  return time ? `${label}, ${time[1]}` : label;
}
