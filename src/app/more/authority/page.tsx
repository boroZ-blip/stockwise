import type { Metadata } from "next";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { BackLink } from "@/components/ui/back-link";
import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { GrantView } from "@/lib/reversals/model";

import { AuthorityClient } from "./client";

export const metadata: Metadata = {
  title: "Delegated Authority",
};

/**
 * Phase 3 delegated authority administration (FR-070, D3-2, O-5).
 * Owner only (`user.manage`, D2-1). Grants are explicit, scoped, revocable
 * and expire within 24 hours. The RPC enforces the same rules.
 */
export default async function AuthorityPage({
  searchParams,
}: {
  searchParams?: Promise<{ ok?: string }>;
}) {
  const account = await requireAccount();
  const params = searchParams ? await searchParams : {};
  const notice =
    params.ok === "grant"
      ? "Grant recorded."
      : params.ok === "revoke"
        ? "Grant revoked."
        : null;

  if (!can(account.role, "user.manage")) {
    return (
      <AppShell title="Delegated Authority" subtitle="Who may record reversals.">
        <AccessRestricted role={account.role} section="More" />
      </AppShell>
    );
  }

  const supabase = await createClient();
  const { data: grantsData } = await supabase.rpc("list_grants");
  const grants = ((grantsData ?? []) as Array<Record<string, unknown>>).map(
    (g): GrantView => ({
      grantId: String(g.grant_id ?? ""),
      userId: String(g.user_id ?? ""),
      username: String(g.username ?? ""),
      actionScope: String(g.action_scope ?? ""),
      grantedBy: String(g.granted_by ?? ""),
      grantedAt: String(g.granted_at ?? ""),
      expiresAt: String(g.expires_at ?? ""),
      revokedAt: typeof g.revoked_at === "string" ? g.revoked_at : null,
      note: typeof g.note === "string" ? g.note : null,
    }),
  );

  const { data: usersData } = await supabase
    .from("user_account")
    .select("user_id, username, role:role_id ( role_name )")
    .eq("status", "active");

  const users = ((usersData ?? []) as Array<{
    user_id: string;
    username: string;
    role:
      | { role_name: string | null }
      | Array<{ role_name: string | null }>
      | null;
  }>).map((u) => {
    const role = Array.isArray(u.role) ? u.role[0] : u.role;
    return { userId: u.user_id, username: u.username, role: role?.role_name ?? "?" };
  });

  return (
    <AppShell title="Delegated Authority" subtitle="Who may record returns, refunds, cancellations and corrections.">
      <BackLink href="/more" label="More" className="mb-4" />
      {notice ? (
        <p
          role="status"
          className="mb-4 rounded-xl border border-line bg-surface p-4 text-sm font-semibold text-success"
        >
          {notice}
        </p>
      ) : null}
      <AuthorityClient grants={grants} users={users} />
    </AppShell>
  );
}
