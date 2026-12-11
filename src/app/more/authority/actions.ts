"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { isGrantScope } from "@/lib/reversals/model";

export type AuthorityActionState =
  | { status: "idle" }
  | { status: "ok" | "denied" | "invalid" | "error"; message: string };

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

/**
 * Phase 3 delegated authority administration (FR-070, D3-2, O-5).
 * Owner only (`user.manage`, D2-1). Every grant needs an explicit expiry,
 * maximum 24 hours, and can be revoked earlier by the Owner.
 */
export async function grantAction(
  _prevState: AuthorityActionState,
  formData: FormData,
): Promise<AuthorityActionState> {
  const account = await requireAccount();
  if (!can(account.role, "user.manage")) {
    return { status: "denied", message: "Only the Owner can grant delegated authority." };
  }

  const userId = field(formData, "userId");
  const scope = field(formData, "scope");
  const expiresAt = field(formData, "expiresAt");
  const note = field(formData, "note");

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) {
    return { status: "invalid", message: "Choose a user account." };
  }
  if (!isGrantScope(scope)) {
    return { status: "invalid", message: "Choose an action scope." };
  }
  if (!expiresAt) {
    return { status: "invalid", message: "An expiry is required (maximum 24 hours)." };
  }
  const expires = new Date(expiresAt);
  if (Number.isNaN(expires.getTime())) {
    return { status: "invalid", message: "Choose a valid expiry." };
  }
  if (expires.getTime() <= Date.now()) {
    return { status: "invalid", message: "Expiry must be in the future." };
  }
  if (expires.getTime() > Date.now() + 24 * 60 * 60 * 1000) {
    return { status: "invalid", message: "Expiry exceeds the 24 hour maximum." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("grant_action", {
    p_user_id: userId,
    p_scope: scope,
    p_expires_at: expires.toISOString(),
    p_note: note || null,
  });

  if (error) {
    if (error.code === "42501") return { status: "denied", message: "Only the Owner can grant delegated authority." };
    if (error.code === "22023" || error.code === "40001") return { status: "invalid", message: error.message };
    return { status: "error", message: "The grant could not be recorded. Check the connection and try again." };
  }

  revalidatePath("/more/authority");
  redirect("/more/authority?ok=grant");
}

export async function revokeAction(
  _prevState: AuthorityActionState,
  formData: FormData,
): Promise<AuthorityActionState> {
  const account = await requireAccount();
  if (!can(account.role, "user.manage")) {
    return { status: "denied", message: "Only the Owner can revoke delegated authority." };
  }

  const grantId = Number(field(formData, "grantId"));
  if (!Number.isInteger(grantId) || grantId <= 0) {
    return { status: "invalid", message: "Choose a grant to revoke." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("revoke_action", { p_grant_id: grantId });

  if (error) {
    if (error.code === "42501") return { status: "denied", message: "Only the Owner can revoke delegated authority." };
    if (error.code === "P0002") return { status: "invalid", message: "That grant is not active." };
    return { status: "error", message: "The grant could not be revoked. Check the connection and try again." };
  }

  revalidatePath("/more/authority");
  redirect("/more/authority?ok=revoke");
}
