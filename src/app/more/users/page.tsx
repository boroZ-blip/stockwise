import type { Metadata } from "next";
import Link from "next/link";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { UserManagementForm, type ManagedUser } from "@/components/more/user-management-form";
import { BackLink } from "@/components/ui/back-link";
import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Users",
};

type UserRow = {
  user_id: string | null;
  full_name: string | null;
  username: string | null;
  email: string | null;
  status: string | null;
  role_id: number | string | null;
};

/**
 * M02 — Users (manage leg of FR-022; FR-008).
 *
 * Gate: `user.manage` (Owner only — D2-1 / RDR V1.1 FR-011). Accounts are
 * listed through the `user_account_select_managed` RLS policy; role names
 * resolve through the readable `role` list. No account creation (deferred).
 */
export default async function UsersPage() {
  const account = await requireAccount();

  if (!can(account.role, "user.manage")) {
    return (
      <AppShell title="Users" subtitle="Accounts and access." width="wide">
        <AccessRestricted role={account.role} section="More" />
      </AppShell>
    );
  }

  const supabase = await createClient();
  const { data: roleData } = await supabase
    .from("role")
    .select("role_id, role_name");
  const roleNames = new Map<string, string>();
  if (Array.isArray(roleData)) {
    for (const row of roleData as { role_id: number | string; role_name: string }[]) {
      roleNames.set(String(row.role_id), row.role_name);
    }
  }

  const { data, error } = await supabase
    .from("user_account")
    .select("user_id, full_name, username, email, status, role_id")
    .order("full_name", { ascending: true });
  const rows = !error && Array.isArray(data) ? (data as UserRow[]) : null;

  const users: ManagedUser[] = [];
  if (rows !== null) {
    for (const row of rows) {
      if (
        row.user_id === null ||
        row.full_name === null ||
        row.username === null ||
        row.email === null ||
        row.status === null ||
        row.role_id === null
      ) {
        return (
          <AppShell title="Users" subtitle="Accounts and access." width="wide">
            <section className="rounded-xl border border-line bg-surface p-4">
              <h2 className="text-base font-semibold leading-6 text-ink">Users unavailable</h2>
              <p className="mt-2 text-sm leading-relaxed text-body">
                An account record could not be loaded. Check the connection and try again.
              </p>
            </section>
          </AppShell>
        );
      }
      const role = roleNames.get(String(row.role_id));
      if (!role) continue;
      users.push({
        userId: row.user_id,
        fullName: row.full_name,
        username: row.username,
        email: row.email,
        status: row.status,
        role,
      });
    }
  }

  return (
    <AppShell title="Users" subtitle="Active and deactivated accounts." width="wide">
      <BackLink href="/more" label="More" className="mb-4" />

      {rows === null ? (
        <section className="rounded-xl border border-line bg-surface p-4">
          <h2 className="text-base font-semibold leading-6 text-ink">Users unavailable</h2>
          <p className="mt-2 text-sm leading-relaxed text-body">
            The account list could not be loaded. Check the connection and try again.
          </p>
          <Link
            href="/more/users"
            className="mt-4 inline-flex min-h-[54px] w-full items-center justify-center rounded-xl border border-brand bg-surface px-4 text-base font-semibold text-brand"
          >
            Try again
          </Link>
        </section>
      ) : (
        <UserManagementForm users={users} selfUserId={account.userId} />
      )}
    </AppShell>
  );
}
