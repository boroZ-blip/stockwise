/**
 * Keyset pagination helpers (Wave 6, 6B-4 and 6B-5).
 *
 * A page cursor is `(at, id)`: the ordering timestamp and the numeric id that
 * breaks ties. Keyset paging is used instead of `range(offset, …)` because the
 * audit log and the movement history both grow at the newest end. With offset
 * paging, a row inserted while the reader is on page 2 shifts every later page
 * and the reader sees one row twice or misses one.
 *
 * Pure module: no Supabase, React or DOM access, so the encoding and the filter
 * string can be unit-tested directly.
 */

export type PageCursor = { at: string; id: string };

/**
 * Postgres renders a `timestamptz` as `2026-12-10T04:12:00.123456+00:00`.
 * A `+` in a query value is read as a space unless it is encoded, so the offset
 * is normalised to `Z` here. Microseconds are preserved; only the offset spelling
 * changes.
 */
export function normalizeInstant(value: string): string {
  const trimmed = value.trim();
  if (trimmed.endsWith("+00:00")) return `${trimmed.slice(0, -6)}Z`;
  if (trimmed.endsWith("-00:00")) return `${trimmed.slice(0, -6)}Z`;
  return trimmed;
}

/**
 * One cursor as a single token: `<instant>_<id>`.
 *
 * The token is returned unencoded. `URLSearchParams` (and PostgREST) encode the
 * value once when it becomes part of a query, so encoding here would produce a
 * double-encoded value (`%253A`) that no longer parses back to an instant.
 */
export function formatCursor(at: string, id: string | number): string {
  return `${normalizeInstant(at)}_${id}`;
}

/**
 * Parse a cursor, or return null.
 *
 * Rejects an empty value, a missing id, a non-numeric id and a timestamp that is
 * not a real ISO instant, so a hand-edited URL can only fall back to the first
 * page.
 */
export function parseCursor(value: string | null | undefined): PageCursor | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed === "") return null;

  const separator = trimmed.lastIndexOf("_");
  if (separator <= 0) return null;

  const rawAt = trimmed.slice(0, separator);
  const rawId = trimmed.slice(separator + 1);
  if (!/^\d{1,18}$/.test(rawId)) return null;

  let at: string;
  try {
    at = normalizeInstant(decodeURIComponent(rawAt));
  } catch {
    return null;
  }
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(at)) return null;
  if (Number.isNaN(Date.parse(at))) return null;

  return { at, id: String(Number(rawId)) };
}

/**
 * The PostgREST `or` filter that keeps only rows strictly older than the cursor
 * in `(column desc, idColumn desc)` order.
 *
 * The tuple form is not available through PostgREST, so the two branches are
 * written out: an earlier timestamp, or the same timestamp with a smaller id.
 */
export function keysetFilter(column: string, idColumn: string, cursor: PageCursor): string {
  return `${column}.lt.${cursor.at},and(${column}.eq.${cursor.at},${idColumn}.lt.${cursor.id})`;
}

/** A link that keeps the current filters and adds the next-page cursor. */
export function nextPageLink(
  basePath: string,
  params: Record<string, string | undefined>,
  cursor: PageCursor,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string" && value.trim() !== "") search.set(key, value);
  }
  search.set("before", formatCursor(cursor.at, cursor.id));
  return `${basePath}?${search.toString()}`;
}
