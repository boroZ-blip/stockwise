/**
 * Phase 3 reversal request building and validation (FR-066–072).
 *
 * Pure functions (no Supabase, no React), unit-tested directly. Rules mirror
 * the `record_reversal` RPC's server-side validation; the database remains
 * authoritative. Totals are never trusted: the RPC re-derives the refundable
 * amount from payment.amount_charged.
 */

import {
  isDisposition,
  type ReversalCorrectionInput,
  type ReversalKind,
  type ReversalRequestInput,
  type ReversalResult,
} from "@/lib/reversals/model";

export type BuiltReversalRequest = {
  kind: ReversalKind;
  saleId: number | null;
  reason: string;
  lines: Array<{ line_id: number; quantity: number; disposition: string }>;
  refund: { amount: number; method_id: number; reference: string | null } | null;
  correction: {
    target_kind: string;
    target_id: number;
    field: string;
    new_value: string | number;
  } | null;
};

const MAX_REASON = 500;
const ID_PATTERN = /^\d{1,18}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseId(value: unknown): number | null {
  if (typeof value !== "string" || !ID_PATTERN.test(value)) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) ? n : null;
}

function parsePositiveInt(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) return null;
  return value;
}

function parseMoney(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  // Two decimal places, as the RPC stores numeric(.,2)-style amounts.
  if (Math.abs(value * 100 - Math.round(value * 100)) > 1e-9) return null;
  return value;
}

export type BuildResult =
  | { ok: true; request: BuiltReversalRequest; fingerprint: string }
  | { ok: false; message: string };

/**
 * Validate a reversal input and build the RPC payload plus a canonical
 * fingerprint. The fingerprint covers only client-derived fields, sorted by
 * line id, so an idempotent replay compares equal and any change is caught.
 */
export function buildReversalRequest(input: ReversalRequestInput): BuildResult {
  const reason = input.reason.trim();
  if (reason === "" || reason.length > MAX_REASON) {
    return { ok: false, message: "A reason of 500 characters or fewer is required." };
  }

  const saleId = input.saleId === null ? null : parseId(input.saleId);
  if (input.kind === "return" || input.kind === "cancellation") {
    if (saleId === null) {
      return { ok: false, message: "A sale is required." };
    }
  }

  const lines: BuiltReversalRequest["lines"] = [];
  const seen = new Set<number>();
  for (const line of input.lines) {
    const lineId = parseId(line.lineId);
    const quantity = parsePositiveInt(line.quantity);
    if (lineId === null || quantity === null || !isDisposition(line.disposition)) {
      return { ok: false, message: "Each return line needs a product line, a positive quantity and a disposition." };
    }
    if (seen.has(lineId)) {
      return { ok: false, message: "Each sale line can only appear once." };
    }
    seen.add(lineId);
    lines.push({ line_id: lineId, quantity, disposition: line.disposition });
  }
  lines.sort((a, b) => a.line_id - b.line_id);

  let refund: BuiltReversalRequest["refund"] = null;
  if (input.refund !== null) {
    const amount = parseMoney(input.refund.amount);
    const methodId = parsePositiveInt(input.refund.methodId);
    if (amount === null || amount <= 0 || methodId === null) {
      return { ok: false, message: "A refund needs a positive amount and a payment method." };
    }
    const reference =
      typeof input.refund.reference === "string" && input.refund.reference.trim() !== ""
        ? input.refund.reference.trim()
        : null;
    if (reference !== null && reference.length > 120) {
      return { ok: false, message: "A refund reference must be 120 characters or fewer." };
    }
    refund = { amount, method_id: methodId, reference };
  }

  let correction: BuiltReversalRequest["correction"] = null;
  if (input.correction !== null) {
    const c: ReversalCorrectionInput = input.correction;
    const targetId = parseId(c.targetId);
    if (targetId === null || c.field.trim() === "") {
      return { ok: false, message: "A correction needs a target and a field." };
    }
    correction = {
      target_kind: c.targetKind,
      target_id: targetId,
      field: c.field.trim(),
      new_value: c.newValue,
    };
  }

  if (input.kind === "return" && lines.length === 0 && refund === null) {
    return { ok: false, message: "A return needs at least one line or a refund." };
  }
  if (input.kind === "correction" && correction === null) {
    return { ok: false, message: "A correction needs a target and a corrected value." };
  }

  const request: BuiltReversalRequest = {
    kind: input.kind,
    saleId,
    reason,
    lines,
    refund,
    correction,
  };

  return { ok: true, request, fingerprint: canonicalFingerprint(request) };
}

/** Canonical JSON for the request: stable key order, sorted lines. */
export function canonicalFingerprint(request: BuiltReversalRequest): string {
  return JSON.stringify({
    kind: request.kind,
    sale_id: request.saleId,
    reason: request.reason,
    lines: request.lines.map((l) => ({
      line_id: l.line_id,
      quantity: l.quantity,
      disposition: l.disposition,
    })),
    refund: request.refund,
    correction: request.correction,
  });
}

export function parseClientReference(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/** Parse an RPC result fail-closed. */
export function parseReversalResult(value: unknown): ReversalResult | null {
  if (!isRecord(value)) return null;
  const kind = value.kind;
  if (kind !== "return" && kind !== "cancellation" && kind !== "correction") return null;
  const id = (v: unknown) => {
    if (v === null || v === undefined) return null;
    if (typeof v === "number" || typeof v === "string") return String(v);
    return undefined;
  };
  const returnRefundId = id(value.return_refund_id);
  const refundId = id(value.refund_id);
  const cancellationId = id(value.cancellation_id);
  const correctionId = id(value.correction_id);
  const authorizationId = id(value.authorization_id);
  if (
    returnRefundId === undefined || refundId === undefined ||
    cancellationId === undefined || correctionId === undefined ||
    authorizationId === undefined
  ) {
    return null;
  }
  return {
    reversalGroupId: stringOrNull(value.reversal_group_id),
    kind,
    returnRefundId,
    refundId,
    cancellationId,
    correctionId,
    authorizationId,
    idempotentReplay: value.idempotent_replay === true,
  };
}

export type ReversalErrorKind = "denied" | "invalid" | "conflict" | "not-found" | "error";

export function mapReversalError(error: { code?: string; message?: string } | null): {
  kind: ReversalErrorKind;
  message: string;
} {
  const code = error?.code;
  if (code === "42501") {
    return { kind: "denied", message: "You don't have permission to record this action." };
  }
  if (code === "P0002") {
    return { kind: "not-found", message: "That record could not be found." };
  }
  if (code === "40001") {
    return { kind: "conflict", message: error?.message ?? "This action was already recorded. Review the history." };
  }
  if (code === "22023") {
    return { kind: "invalid", message: error?.message ?? "Those details are not valid for this action." };
  }
  return { kind: "error", message: "The action could not be recorded. Check the connection and try again." };
}
