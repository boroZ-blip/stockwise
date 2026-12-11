"use server";

import { revalidatePath } from "next/cache";

import { can, isRole } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export type UserActionState = {
  status: "idle" | "invalid" | "denied" | "error";
  message?: string;
};

const IDLE: UserActionState = { status: "idle" };

/**
 * User management (FR-008, FR-022 manage leg; NFR-035).
 *
 * Owner only (D2-1 / RDR V1.1 FR-011): the Manager no longer administers
 * accounts or roles. Listing uses the `user_account_select_managed` RLS
 * policy; updates use the `user_account_update_owner` policy (Owner-only), and
 * the `user_account_role_guard` trigger keeps role changes honest (no
 * self-change; only Owner grants Owner). Account creation is deliberately NOT
 * implemented in this phase (deferred — it needs a trusted provisioning
 * decision).
 */
export async function updateUserAccess(
  _prevState: UserActionState,
  formData: FormData,
): Promise<UserActionState> {
  const account = await requireAccount();

  if (!can(account.role, "user.manage")) {
    return {
      ...IDLE,
      status: "denied",
      message: "Only an Owner can manage user access.",
    };
  }

  const userId = ((formData.get("userId") as string | null) ?? "").trim();
  const statusRaw = ((formData.get("status") as string | null) ?? "").trim();
  const roleRaw = ((formData.get("role") as string | null) ?? "").trim();

  if (userId === "") {
    return { status: "invalid", message: "Choose an account." };
  }
  if (statusRaw !== "active" && statusRaw !== "deactivated") {
    return { status: "invalid", message: "Choose an account status." };
  }
  if (!isRole(roleRaw)) {
    return { status: "invalid", message: "Choose a role." };
  }
  if (userId === account.userId && statusRaw === "deactivated") {
    return {
      status: "invalid",
      message: "You cannot deactivate your own account from this screen.",
    };
  }

  const supabase = await createClient();
  const { data: roleRow, error: roleError } = await supabase
    .from("role")
    .select("role_id")
    .eq("role_name", roleRaw)
    .maybeSingle();
  const roleId = (roleRow as { role_id?: number | string } | null)?.role_id;
  if (roleError || roleId === undefined || roleId === null) {
    return { status: "error", message: "The update could not be applied. Try again." };
  }

  const { error } = await supabase
    .from("user_account")
    .update({ status: statusRaw, role_id: roleId })
    .eq("user_id", userId);

  if (error) {
    if (error.code === "42501") {
      return {
        status: "denied",
        message: "That change is not permitted for your role.",
      };
    }
    return { status: "error", message: "The update could not be applied. Try again." };
  }

  revalidatePath("/more/users");
  return { ...IDLE, status: "idle", message: "Account access updated." };
}
