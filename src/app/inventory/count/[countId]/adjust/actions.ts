"use server";

import { revalidatePath } from "next/cache";

import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { validateAdjustmentReason } from "@/lib/inventory/count";

export type AdjustActionState = {
  status: "idle" | "invalid" | "denied" | "conflict" | "error";
  message?: string;
};

const IDLE: AdjustActionState = { status: "idle" };

/**
 * Request an inventory adjustment (FR-038, FR-042) — `stock.count` gate.
 * The reason is mandatory and is carried to the approval transaction.
 */
export async function requestAdjustment(
  countId: string,
  _prevState: AdjustActionState,
  formData: FormData,
): Promise<AdjustActionState> {
  const account = await requireAccount();

  if (!can(account.role, "stock.count")) {
    return {
      ...IDLE,
      status: "denied",
      message: "You don't have permission to request inventory adjustments.",
    };
  }

  const countLineIdRaw = (formData.get("countLineId") as string | null) ?? "";
  const reasonRaw = (formData.get("reason") as string | null) ?? "";

  if (!/^\d{1,18}$/.test(countLineIdRaw.trim())) {
    return { status: "invalid", message: "Choose a count line to adjust." };
  }
  const { error, value: reason } = validateAdjustmentReason(reasonRaw);
  if (error !== null || reason === null) {
    return { status: "invalid", message: error ?? undefined };
  }

  const supabase = await createClient();
  const { error: rpcError } = await supabase.rpc("request_adjustment", {
    p_count_line_id: Number(countLineIdRaw),
    p_reason: reason,
  });

  if (rpcError) {
    if (rpcError.code === "42501") {
      return {
        status: "denied",
        message: "You don't have permission to request inventory adjustments.",
      };
    }
    if (rpcError.code === "40001") {
      return {
        status: "conflict",
        message: "An adjustment for this count line is already pending. Reload and try again.",
      };
    }
    if (rpcError.code === "P0002") {
      return { status: "invalid", message: "This count line no longer exists." };
    }
    if (rpcError.code === "22023") {
      return { status: "invalid", message: "That adjustment request is invalid." };
    }
    return {
      status: "error",
      message: "The request could not be saved. Check the connection and try again.",
    };
  }

  revalidatePath("/inventory/count");
  revalidatePath(`/inventory/count/${countId}`);
  revalidatePath(`/inventory/count/${countId}/adjust`);
  revalidatePath("/inventory/adjustments");
  return { ...IDLE, status: "idle", message: "Adjustment requested and waiting for authorization." };
}

/**
 * Approve and apply an inventory adjustment (FR-018, FR-042; BR-05) —
 * `inventory.adjust` gate (Owner/Manager only). The RPC locks the
 * authorization row, applies the corrected D7 reconciliation, and writes the
 * movement + quantity + authorization decision + inventory_adjustment + audit
 * row in one transaction.
 */
export async function approveAdjustment(
  countId: string,
  _prevState: AdjustActionState,
  formData: FormData,
): Promise<AdjustActionState> {
  const account = await requireAccount();

  if (!can(account.role, "inventory.adjust")) {
    return {
      ...IDLE,
      status: "denied",
      message: "Only an Owner or Manager can approve inventory adjustments.",
    };
  }

  const authorizationIdRaw = (formData.get("authorizationId") as string | null) ?? "";
  if (!/^\d{1,18}$/.test(authorizationIdRaw.trim())) {
    return { status: "invalid", message: "Choose an adjustment request to approve." };
  }

  const supabase = await createClient();
  const { error: rpcError } = await supabase.rpc("approve_adjustment", {
    p_authorization_id: Number(authorizationIdRaw),
  });

  if (rpcError) {
    if (rpcError.code === "42501") {
      return {
        status: "denied",
        message: "Only an Owner or Manager can approve inventory adjustments.",
      };
    }
    if (rpcError.code === "40001") {
      return {
        status: "conflict",
        message: "This adjustment request has already been decided. Reload and try again.",
      };
    }
    if (rpcError.code === "P0002") {
      return { status: "invalid", message: "This adjustment request no longer exists." };
    }
    if (rpcError.code === "22023") {
      return {
        status: "invalid",
        message:
          "This count is stale or another adjustment was applied after it. A recount is required. Check the count again.",
      };
    }
    return {
      status: "error",
      message: "The adjustment could not be applied. Check the connection and try again.",
    };
  }

  revalidatePath("/inventory");
  revalidatePath("/inventory/count");
  revalidatePath(`/inventory/count/${countId}`);
  revalidatePath(`/inventory/count/${countId}/adjust`);
  revalidatePath("/inventory/adjustments");
  return {
    ...IDLE,
    status: "idle",
    message: "Adjustment approved and applied to the recorded quantity.",
  };
}
