import { cache } from "react";
import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";
import { can, isRole, type Permission, type Role } from "@/lib/auth/roles";
import type { AccountStatus } from "@/types/database";

export type SessionAccount = {
  userId: string;
  fullName: string;
  username: string;
  email: string;
  role: Role;
  status: AccountStatus;
};

type RawAccountRow = {
  user_id: string | null;
  full_name: string | null;
  username: string | null;
  email: string | null;
  status: string | null;
  role: { role_name: string | null } | { role_name: string | null }[] | null;
};

function firstRoleName(embedded: RawAccountRow["role"]): string | null {
  if (!embedded) return null;
  const record = Array.isArray(embedded) ? embedded[0] : embedded;
  return record?.role_name ?? null;
}

function toSessionAccount(row: RawAccountRow): SessionAccount | null {
  const roleName = firstRoleName(row.role);
  if (!isRole(roleName)) return null;
  if (row.status !== "active" && row.status !== "deactivated") return null;
  if (!row.user_id || !row.full_name || !row.username || !row.email) return null;

  return {
    userId: row.user_id,
    fullName: row.full_name,
    username: row.username,
    email: row.email,
    role: roleName,
    status: row.status,
  };
}

/**
 * The signed-in account with its role, or null when there is no session or no
 * provisioned account row. Deactivated accounts are returned but flagged so
 * callers can refuse them (FR-008/FR-009).
 *
 * Cached per request via React `cache`, so a page and its layout resolve the
 * account once.
 */
export const getCurrentAccount = cache(async (): Promise<SessionAccount | null> => {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data, error } = await supabase
    .from("user_account")
    .select("user_id, full_name, username, email, status, role:role_id ( role_name )")
    .eq("user_id", user.id)
    .maybeSingle<RawAccountRow>();

  if (error || !data) return null;

  return toSessionAccount(data);
});

/**
 * Server-side gate for authenticated areas. Redirects unauthenticated users to
 * /login and accounts without an active role to /unauthorized.
 */
export async function requireAccount(): Promise<SessionAccount> {
  const account = await getCurrentAccount();

  if (!account) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    redirect(user ? "/unauthorized" : "/login");
  }

  if (account.status !== "active") {
    redirect("/unauthorized");
  }

  return account;
}

/** Requires an authenticated, active account that also holds `permission`. */
export async function requirePermission(permission: Permission): Promise<SessionAccount> {
  const account = await requireAccount();
  if (!can(account.role, permission)) redirect("/unauthorized");
  return account;
}
