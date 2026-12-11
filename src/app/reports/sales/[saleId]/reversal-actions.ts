"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { permissionForKind, type ReversalKind, type ReversalOutcome } from "@/lib/reversals/model";
import {
  buildReversalRequest,
  mapReversalError,
  parseClientReference,
  parseReversalResult,
} from "@/lib/reversals/request";

/**
 * The values the user submitted. A rejected attempt hands them back so the
 * form can show them again for correction instead of losing them to the
 * automatic form reset (TC-SAL-08).
 */
export type ReversalDraft = {
  kind: string;
  refundAmount: string;
  refundReference: string;
  reason: string;
};

export type ReversalActionState =
  | { status: "idle" }
  | { status: "ok"; result: ReversalOutcome & { type: "ok" } }
  | {
      status: "denied" | "invalid" | "conflict" | "not-found" | "error";
      message: string;
      values?: ReversalDraft;
    };



function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

/**
 * Phase 3 reversal server actions (FR-066–072).
 *
 * The server re-checks the permission before the RPC; the RPC enforces the
 * same gate (plus grants, approvals, limits and idempotency) inside the
 * database. No direct table write exists on this path. The client-supplied
 * idempotency key is generated once per user attempt and reused on retry.
 */
export async function recordReversal(
  _prevState: ReversalActionState,
  formData: FormData,
): Promise<ReversalActionState> {
  const account = await requireAccount();

  const kind = field(formData, "kind") as ReversalKind;
  if (kind !== "return" && kind !== "cancellation" && kind !== "correction") {
    return { status: "invalid", message: "Some details are invalid. Review and try again." };
  }

  // Phase 3.1: delegated staff (Cashier / Inventory Staff) have no direct
  // permission but may act with a live Owner grant. The RPC enforces role
  // or grant, so the server action lets the RPC decide: Owner/Manager by
  // permission, anyone else only with has_action_grant. Direct RPC callers
  // without a grant still get 42501.
  const isDelegatedEligible =
    account.role === "Cashier" || account.role === "Inventory Staff";
  if (!can(account.role, permissionForKind(kind)) && !isDelegatedEligible) {
    return { status: "denied", message: "You don't have permission to record this action." };
  }

  const clientReference = parseClientReference(field(formData, "clientReference"));
  if (!clientReference) {
    return { status: "invalid", message: "This attempt is missing its reference. Start a new attempt." };
  }

  let rawLines: unknown;
  try {
    rawLines = JSON.parse(field(formData, "lines") || "[]");
  } catch {
    return { status: "invalid", message: "Some details are invalid. Review and try again." };
  }
  if (!Array.isArray(rawLines)) {
    return { status: "invalid", message: "Some details are invalid. Review and try again." };
  }

  const lines = rawLines.map((raw) => {
    const r = (raw ?? {}) as Record<string, unknown>;
    return {
      lineId: typeof r.lineId === "string" ? r.lineId : "",
      quantity: typeof r.quantity === "number" ? r.quantity : NaN,
      disposition: (r.disposition ?? "quarantine") as "restock" | "quarantine" | "damaged",
    };
  });

  const refundRaw = field(formData, "refundAmount");
  const refund = refundRaw.trim() === ""
    ? null
    : {
        amount: Number(refundRaw),
        methodId: Number(field(formData, "refundMethodId") || "0"),
        reference: field(formData, "refundReference") || null,
      };

  let correction = null;
  if (kind === "correction") {
    const targetId = field(formData, "correctionTarget");
    const newQty = Number(field(formData, "correctionValue"));
    if (!targetId || !Number.isInteger(newQty) || newQty <= 0) {
      return { status: "invalid", message: "A corrected quantity is required." };
    }
    correction = {
      targetKind: "sale_line" as const,
      targetId,
      field: "quantity",
      newValue: newQty,
    };
  }

  const built = buildReversalRequest({
    kind,
    saleId: field(formData, "saleId") || null,
    reason: field(formData, "reason"),
    lines,
    refund,
    correction,
  });
  if (!built.ok) {
    return { status: "invalid", message: built.message };
  }

  const supabase = await createClient();
  const payload = {
    kind: built.request.kind,
    sale_id: built.request.saleId,
    reason: built.request.reason,
    lines: built.request.lines,
    refund: built.request.refund,
    correction: built.request.correction,
  };
  const { data, error } = await supabase.rpc("record_reversal", {
    p_request: payload,
    p_client_reference: clientReference,
  });

  if (error) {
    const mapped = mapReversalError(error);
    return { status: mapped.kind, message: mapped.message };
  }

  const result = parseReversalResult(data);
  if (!result) {
    return { status: "error", message: "The result could not be verified. Check the connection and try again." };
  }

  revalidatePath("/reports");
  revalidatePath("/reports/reversals");
  revalidatePath("/inventory");
  revalidatePath("/inventory/movements");
  revalidatePath("/inventory/quarantine");
  revalidatePath("/more/authority/requests");
  // A redirect carries the confirmation across the refresh, so the success
  // message cannot be lost when the page re-renders.
  redirect(`/reports/sales/${built.request.saleId}/reversal?recorded=1`);
}

/**
 * Release quarantined units to sellable stock or write them off.
 * Owner/Manager only; the RPC enforces the same rule.
 */
export async function releaseQuarantine(
  _prevState: ReversalActionState,
  formData: FormData,
): Promise<ReversalActionState> {
  const account = await requireAccount();

  if (!can(account.role, "return.refund.record")) {
    return { status: "denied", message: "You don't have permission to release quarantined stock." };
  }

  const returnLineId = Number(field(formData, "returnLineId"));
  const disposition = field(formData, "disposition");
  const clientReference = parseClientReference(field(formData, "clientReference"));
  if (!Number.isInteger(returnLineId) || returnLineId <= 0 || !clientReference) {
    return { status: "invalid", message: "Some details are invalid. Review and try again." };
  }
  if (disposition !== "restock" && disposition !== "writeoff") {
    return { status: "invalid", message: "Choose restock or writeoff." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("release_quarantine", {
    p_return_line_id: returnLineId,
    p_disposition: disposition,
    p_client_reference: clientReference,
  });

  if (error) {
    const mapped = mapReversalError(error);
    return { status: mapped.kind, message: mapped.message };
  }

  revalidatePath("/reports");
  revalidatePath("/reports/reversals");
  revalidatePath("/inventory");
  revalidatePath("/inventory/quarantine");
  redirect("/inventory/quarantine?released=1");
}

/**
 * Single form entry point (Phase 3.1).
 *
 * The form has two submit buttons that differ only by `intent`. One action
 * decides the path from that value, so a button click can never race a React
 * state change and submit the wrong action.
 */
export async function submitReversal(
  prevState: ReversalActionState,
  formData: FormData,
): Promise<ReversalActionState> {
  const outcome =
    field(formData, "intent") === "request"
      ? await requestReversal(prevState, formData)
      : await recordReversal(prevState, formData);

  if (outcome.status === "idle" || outcome.status === "ok") return outcome;

  // A rejected attempt keeps the user's input: the form restores it on the
  // next render (TC-SAL-08 step 3). On success the action redirects instead.
  return {
    ...outcome,
    values: {
      kind: field(formData, "kind"),
      refundAmount: field(formData, "refundAmount"),
      refundReference: field(formData, "refundReference"),
      reason: field(formData, "reason"),
    },
  };
}

/**
 * Request an approval for a controlled reversal (FR-070).
 * Delegated staff use this for refund / cancellation / correction; the RPC
 * checks role or live grant and creates a pending authorization.
 */
export async function requestReversal(
  _prevState: ReversalActionState,
  formData: FormData,
): Promise<ReversalActionState> {
  const account = await requireAccount();
  const kind = field(formData, "kind") as ReversalKind;
  if (kind !== "return" && kind !== "cancellation" && kind !== "correction") {
    return { status: "invalid", message: "Some details are invalid. Review and try again." };
  }
  if (!account.role) {
    return { status: "denied", message: "You don't have permission to request this action." };
  }
  let rawLines: unknown;
  try {
    rawLines = JSON.parse(field(formData, "lines") || "[]");
  } catch {
    return { status: "invalid", message: "Some details are invalid. Review and try again." };
  }
  if (!Array.isArray(rawLines)) {
    return { status: "invalid", message: "Some details are invalid. Review and try again." };
  }
  const lines = rawLines.map((raw) => {
    const r = (raw ?? {}) as Record<string, unknown>;
    return {
      lineId: typeof r.lineId === "string" ? r.lineId : "",
      quantity: typeof r.quantity === "number" ? r.quantity : NaN,
      disposition: (r.disposition ?? "quarantine") as "restock" | "quarantine" | "damaged",
    };
  });
  const refundRaw = field(formData, "refundAmount");
  const refund = refundRaw.trim() === ""
    ? null
    : {
        amount: Number(refundRaw),
        methodId: Number(field(formData, "refundMethodId") || "0"),
        reference: field(formData, "refundReference") || null,
      };
  let correction = null;
  if (kind === "correction") {
    const targetId = field(formData, "correctionTarget");
    const newQty = Number(field(formData, "correctionValue"));
    if (!targetId || !Number.isInteger(newQty) || newQty <= 0) {
      return { status: "invalid", message: "A corrected quantity is required." };
    }
    correction = {
      targetKind: "sale_line" as const,
      targetId,
      field: "quantity",
      newValue: newQty,
    };
  }
  const built = buildReversalRequest({
    kind,
    saleId: field(formData, "saleId") || null,
    reason: field(formData, "reason"),
    lines,
    refund,
    correction,
  });
  if (!built.ok) {
    return { status: "invalid", message: built.message };
  }
  const supabase = await createClient();
  const payload = {
    kind: built.request.kind,
    sale_id: built.request.saleId,
    reason: built.request.reason,
    lines: built.request.lines,
    refund: built.request.refund,
    correction: built.request.correction,
  };
  const { error } = await supabase.rpc("request_reversal", { p_request: payload });
  if (error) {
    const mapped = mapReversalError(error);
    return { status: mapped.kind, message: mapped.message };
  }
  revalidatePath("/more/authority/requests");
  revalidatePath("/reports/reversals");
  redirect("/more/authority/requests?requested=1");
}

/** Approve a pending reversal request (Owner/Manager only). */
export async function approveReversal(
  _prevState: ReversalActionState,
  formData: FormData,
): Promise<ReversalActionState> {
  const account = await requireAccount();
  if (!can(account.role, "return.refund.record") && !can(account.role, "transaction.cancel")) {
    return { status: "denied", message: "Only the Owner or Manager can approve reversal requests." };
  }
  const authorizationId = Number(field(formData, "authorizationId"));
  if (!Number.isInteger(authorizationId) || authorizationId <= 0) {
    return { status: "invalid", message: "Choose a request to approve." };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("approve_reversal", { p_authorization_id: authorizationId });
  if (error) {
    const mapped = mapReversalError(error);
    return { status: mapped.kind, message: mapped.message };
  }
  const result = parseReversalResult(data);
  if (!result) {
    return { status: "error", message: "The approval result could not be verified." };
  }
  revalidatePath("/more/authority/requests");
  revalidatePath("/reports/reversals");
  revalidatePath("/inventory");
  revalidatePath("/inventory/quarantine");
  redirect("/more/authority/requests?approved=1");
}

/** Reject a pending reversal request (Owner/Manager only). */
export async function rejectReversal(
  _prevState: ReversalActionState,
  formData: FormData,
): Promise<ReversalActionState> {
  const account = await requireAccount();
  if (!can(account.role, "return.refund.record") && !can(account.role, "transaction.cancel")) {
    return { status: "denied", message: "Only the Owner or Manager can reject reversal requests." };
  }
  const authorizationId = Number(field(formData, "authorizationId"));
  if (!Number.isInteger(authorizationId) || authorizationId <= 0) {
    return { status: "invalid", message: "Choose a request to reject." };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("reject_reversal", { p_authorization_id: authorizationId });
  if (error) {
    const mapped = mapReversalError(error);
    return { status: mapped.kind, message: mapped.message };
  }
  revalidatePath("/more/authority/requests");
  revalidatePath("/reports/reversals");
  redirect("/more/authority/requests?rejected=1");
}

// NOTE: a "use server" module may export async functions only. The idle state
// constant stays module-private; exporting it broke every form submit with
// "A 'use server' file can only export async functions, found object".
