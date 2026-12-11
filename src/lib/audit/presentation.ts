/**
 * Audit before-and-after presentation (Wave 6, 6B-3 / FR-098).
 *
 * `audit_log` already stores `changed_fields`, `old_values` and `new_values`
 * (migration `20261206090000_m2_product_management_phase_a.sql`). The screen used
 * to show the field names only; this module turns the stored payload into one
 * readable row per field.
 *
 * Rules:
 *  - the order is the stored `changed_fields` order, never a sort;
 *  - a missing or null value is shown as an em dash, not as the word "null";
 *  - long values are capped, so one large payload cannot destroy the layout;
 *  - a small set of sensitive key names is never rendered, even though no current
 *    write path stores them. The list is a guard rail for future writes.
 *
 * Pure module: no Supabase, React or DOM access, so masking is unit-testable.
 */

export type AuditFieldRow = { field: string; before: string; after: string };

const MAX_VALUE_CHARS = 200;
const HIDDEN = "Hidden";

/**
 * Key names that must never be printed back. Matched case-insensitively on the
 * field name. Kept deliberately short and specific: a broad pattern would hide
 * ordinary business fields such as `reason`.
 */
const MASKED_KEYS = [
  "password",
  "passwd",
  "token",
  "token_hash",
  "secret",
  "hash",
  "api_key",
  "apikey",
  "service_role",
  "account_number",
];

export function isMaskedField(field: string): boolean {
  const name = field.toLowerCase();
  return MASKED_KEYS.some((key) => name === key || name.includes(key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** One stored value as a short, plain string. */
export function formatAuditValue(value: unknown): string {
  if (value === null || value === undefined) return "—";

  let text: string;
  if (typeof value === "string") {
    text = value.trim();
    if (text === "") return "—";
  } else if (typeof value === "number") {
    if (!Number.isFinite(value)) return "—";
    text = String(value);
  } else if (typeof value === "boolean") {
    text = value ? "Yes" : "No";
  } else {
    try {
      text = JSON.stringify(value);
    } catch {
      return "—";
    }
    if (text === undefined || text === "") return "—";
  }

  return text.length > MAX_VALUE_CHARS ? `${text.slice(0, MAX_VALUE_CHARS)}…` : text;
}

/**
 * One row per changed field, in the stored order.
 *
 * Malformed payloads (not an object) yield an empty list, so the caller can fall
 * back to the field chips instead of rendering an empty table.
 */
export function auditFieldRows(
  changedFields: readonly string[] | null | undefined,
  oldValues: unknown,
  newValues: unknown,
): AuditFieldRow[] {
  if (!Array.isArray(changedFields) || changedFields.length === 0) return [];

  const before = isRecord(oldValues) ? oldValues : {};
  const after = isRecord(newValues) ? newValues : {};

  return changedFields
    .filter((field): field is string => typeof field === "string" && field.trim() !== "")
    .map((field) => {
      if (isMaskedField(field)) return { field, before: HIDDEN, after: HIDDEN };
      return {
        field,
        before: formatAuditValue(before[field]),
        after: formatAuditValue(after[field]),
      };
    });
}

/** True when the row carries any before/after payload at all. */
export function hasAuditValues(oldValues: unknown, newValues: unknown): boolean {
  return oldValues !== null && oldValues !== undefined
    ? true
    : newValues !== null && newValues !== undefined;
}
