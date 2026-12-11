/**
 * Phase 3 reversal model (FR-066–072; approved Stage 1.1 final decisions).
 *
 * Pure types and constants shared by the server actions, the pages and the
 * tests. No Supabase or React access. The database remains authoritative;
 * these types mirror the RPC contracts fail-closed.
 *
 * Approved decisions: per-line disposition (restock / quarantine / damaged,
 * quarantine default); refund ceiling = payment.amount_charged minus prior
 * refunds (never amount_received, which is tender); cancellation only when
 * no return or refund exists; corrections never rewrite money; FR-070 gate
 * (Owner/Manager by role, anyone else only with a live Owner grant).
 */

import type { Permission } from "@/lib/auth/roles";

export const REVERSAL_KINDS = ["return", "cancellation", "correction"] as const;
export type ReversalKind = (typeof REVERSAL_KINDS)[number];

export const DISPOSITIONS = ["restock", "quarantine", "damaged"] as const;
export type Disposition = (typeof DISPOSITIONS)[number];

export const GRANT_SCOPES = ["cancellation", "return", "refund", "correction"] as const;
export type GrantScope = (typeof GRANT_SCOPES)[number];

export const CORRECTION_TARGET_KINDS = ["sale_line", "payment", "movement"] as const;
export type CorrectionTargetKind = (typeof CORRECTION_TARGET_KINDS)[number];

export type ReversalLineInput = {
  lineId: string;
  quantity: number;
  disposition: Disposition;
};

export type ReversalRefundInput = {
  amount: number;
  methodId: number;
  reference?: string | null;
};

export type ReversalCorrectionInput = {
  targetKind: CorrectionTargetKind;
  targetId: string;
  field: string;
  newValue: string | number;
};

export type ReversalRequestInput = {
  kind: ReversalKind;
  saleId: string | null;
  reason: string;
  lines: ReversalLineInput[];
  refund: ReversalRefundInput | null;
  correction: ReversalCorrectionInput | null;
};

export type ReversalResult = {
  reversalGroupId: string | null;
  kind: ReversalKind;
  returnRefundId: string | null;
  refundId: string | null;
  cancellationId: string | null;
  correctionId: string | null;
  authorizationId: string | null;
  idempotentReplay: boolean;
};

export type ReversalOutcome =
  | { type: "ok"; result: ReversalResult }
  | { type: "denied" }
  | { type: "not-found" }
  | { type: "conflict"; message: string }
  | { type: "invalid"; message: string }
  | { type: "error" };

/** Which permission a reversal kind needs (presentation only). */
export function permissionForKind(kind: ReversalKind): Permission {
  switch (kind) {
    case "return":
      return "return.refund.record";
    case "cancellation":
      return "transaction.cancel";
    case "correction":
      return "transaction.correct";
  }
}

/** Which grant scope a reversal kind needs (FR-070). */
export function scopeForKind(kind: ReversalKind): GrantScope {
  switch (kind) {
    case "return":
      return "return";
    case "cancellation":
      return "cancellation";
    case "correction":
      return "correction";
  }
}

export type SaleLineView = {
  lineId: string;
  productId: string;
  productName: string;
  variant: string | null;
  quantity: number;
  unitPrice: number;
  remainingQuantity: number;
};

export type SaleReversalView = {
  saleId: string;
  saleDatetime: string;
  totalAmount: number;
  paymentMethodId: number;
  lines: SaleLineView[];
};

export type ReversalSummary = {
  saleId: string;
  amountCharged: number;
  refundedTotal: number;
  refundableRemaining: number;
  hasCancellation: boolean;
  hasReversal: boolean;
};

export type ReversalHistoryRow = {
  kind: "return_refund" | "cancellation" | "correction";
  id: string;
  saleId: string | null;
  requestType: string | null;
  status: string | null;
  amount: number | null;
  reason: string | null;
  recordedBy: string | null;
  recordedAt: string | null;
};

export type GrantView = {
  grantId: string;
  userId: string;
  username: string;
  actionScope: string;
  grantedBy: string;
  grantedAt: string;
  expiresAt: string;
  revokedAt: string | null;
  note: string | null;
};

export function isDisposition(value: unknown): value is Disposition {
  return typeof value === "string" && (DISPOSITIONS as readonly string[]).includes(value);
}

export function isGrantScope(value: unknown): value is GrantScope {
  return typeof value === "string" && (GRANT_SCOPES as readonly string[]).includes(value);
}
