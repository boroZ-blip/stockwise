/**
 * Inventory count + adjustment form model (Figma I06/I07/I08; FR-033, FR-034,
 * FR-038, FR-042, FR-018).
 *
 * Pure functions (no Supabase, no React), unit-tested directly. Rules mirror
 * the `record_inventory_count` / `request_adjustment` / `approve_adjustment`
 * RPCs' server-side validation; the database remains authoritative.
 *
 * `reconcileCount` is the corrected D7 algorithm (§10.2) shared by the
 * approval path and by the tests:
 *   S = snapshot at count, C = counted, K = current at approval
 *   P = K - S (post-count movements, derived from quantities)
 *   D = C - S (adjustment movement quantity)
 *   new_recorded = C + P (= K + D)
 * A negative result is stale/phantom: the RPC rejects it and requires a
 * recount; this pure function throws the same signal for tests.
 */

export type CountLineInput = {
  productId: number;
  countedQuantity: number;
};

export type CountFormErrors = {
  lines?: string;
  countDate?: string;
  clientReference?: string;
};

export type CountSuccess = {
  countId: string;
  idempotentReplay: boolean;
};

export type CountOutcome =
  | { type: "ok"; result: CountSuccess }
  | { type: "denied" }
  | { type: "conflict" }
  | { type: "invalid"; message: string }
  | { type: "error" };

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validate submitted count lines (unique product, counted >= 0 integer).
 * Lines arrive as { productId, countedRaw } straight from the form.
 */
export function validateCountLines(
  lines: readonly { productId: number; countedRaw: string }[],
): { errors: CountFormErrors; input: CountLineInput[] | null } {
  const errors: CountFormErrors = {};
  const seen = new Set<number>();
  const input: CountLineInput[] = [];

  for (const line of lines) {
    if (!Number.isSafeInteger(line.productId) || line.productId <= 0) {
      errors.lines = "Every line needs a product.";
      return { errors, input: null };
    }
    if (seen.has(line.productId)) {
      errors.lines = "Each product can only appear once in a count.";
      return { errors, input: null };
    }
    seen.add(line.productId);
    const raw = line.countedRaw.trim();
    if (raw === "") continue; // blank = not counted in this session
    if (!/^\d+$/.test(raw)) {
      errors.lines = "Counted quantities must be whole numbers of 0 or more.";
      return { errors, input: null };
    }
    const countedQuantity = Number(raw);
    if (!Number.isSafeInteger(countedQuantity) || countedQuantity < 0) {
      errors.lines = "Counted quantities must be whole numbers of 0 or more.";
      return { errors, input: null };
    }
    input.push({ productId: line.productId, countedQuantity });
  }

  if (input.length === 0) {
    errors.lines = "Enter a counted quantity for at least one product.";
    return { errors, input: null };
  }
  return { errors, input };
}

export function validateCountDate(raw: string): { error: string | null; value: string | null } {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return { error: "Count date is required.", value: null };
  }
  if (!DATE_PATTERN.test(trimmed)) {
    return { error: "Count date must be a valid date.", value: null };
  }
  const parsed = new Date(`${trimmed}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== trimmed) {
    return { error: "Count date must be a valid date.", value: null };
  }
  return { error: null, value: trimmed };
}

/** RPC parameter names for record_inventory_count. */
export function toCountParams(
  countDate: string,
  lines: readonly CountLineInput[],
  clientReference: string,
) {
  return {
    p_count_date: countDate,
    p_lines: lines.map((line) => ({
      product_id: line.productId,
      counted_quantity: line.countedQuantity,
    })),
    p_client_reference: clientReference,
  };
}

/** Fail-closed parse of the RPC success payload. */
export function parseCountResult(value: unknown): CountSuccess | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const countId = record.count_id;
  if (typeof countId !== "number" && typeof countId !== "string") return null;
  if (typeof record.idempotent_replay !== "boolean") return null;
  return { countId: String(countId), idempotentReplay: record.idempotent_replay };
}

/** Map a PostgREST RPC error to a user-safe outcome. */
export function mapCountError(
  error: { code?: string; message?: string } | null,
): CountOutcome {
  if (!error) return { type: "error" };
  if (error.code === "42501") return { type: "denied" };
  if (error.code === "40001") return { type: "conflict" };
  if (error.code === "22023") {
    return {
      type: "invalid",
      message:
        "That count could not be recorded. Check the entered quantities and try again.",
    };
  }
  return { type: "error" };
}

/** A client-generated idempotency UUID for one count attempt. */
export function newCountReference(): string {
  return crypto.randomUUID();
}

// ---------------------------------------------------------------------------
// Adjustment request / approval validators (FR-042 reason is mandatory).
// ---------------------------------------------------------------------------

export function validateAdjustmentReason(raw: string): {
  error: string | null;
  value: string | null;
} {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return { error: "A reason is required for an inventory adjustment.", value: null };
  }
  if (trimmed.length > 500) {
    return { error: "Reason must be 500 characters or fewer.", value: null };
  }
  return { error: null, value: trimmed };
}

// ---------------------------------------------------------------------------
// Corrected D7 reconciliation (pure; mirrors approve_adjustment).
// ---------------------------------------------------------------------------

export type ReconcileResult = { delta: number; resulting: number };

export class StaleCountError extends Error {
  readonly errcode = "22023" as const;
  constructor() {
    super("Count is stale or physically impossible — recount required.");
    this.name = "StaleCountError";
  }
}

/**
 * reconcileCount(S, C, K): S = snapshot at count, C = counted,
 * K = current recorded quantity at approval.
 * Returns the signed adjustment delta (D = C - S) and the resulting recorded
 * quantity (C + P where P = K - S). Throws StaleCountError when the result
 * would be negative (phantom stock — recount required).
 */
export function reconcileCount(
  snapshot: number,
  counted: number,
  current: number,
): ReconcileResult {
  for (const value of [snapshot, counted, current]) {
    if (!Number.isSafeInteger(value)) {
      throw new StaleCountError();
    }
  }
  const postCountNet = current - snapshot;
  const delta = counted - snapshot;
  const resulting = counted + postCountNet;
  if (resulting < 0) {
    throw new StaleCountError();
  }
  return { delta, resulting };
}
