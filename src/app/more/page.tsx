import type { Metadata } from "next";

import { signOut } from "@/app/login/actions";
import { AppShell } from "@/components/app-shell";
import { CheckSmallIcon } from "@/components/figma-icons";
import { requireAccount } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "More",
};

function initialsFor(fullName: string) {
  return fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

/**
 * More section.
 *
 * Uses the approved More header and the Account & Settings account-card pattern
 * (M01, M07) to show real account data and the working sign-out action. The
 * management modules listed in M01 are not implemented and are not presented as
 * working entries: a single clearly labelled notice records their status.
 */
export default async function MorePage() {
  const account = await requireAccount();

  return (
    <AppShell title="More" subtitle="Manage access, records, and account settings.">
      <section aria-labelledby="account-heading">
        <h2 id="account-heading" className="sr-only">
          Account
        </h2>

        <div className="rounded-xl border border-line bg-surface p-4">
          <div className="flex items-center gap-4">
            <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-brand-soft text-lg font-semibold text-brand">
              {initialsFor(account.fullName)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-lg font-semibold leading-6 text-ink">{account.fullName}</p>
              <p className="mt-0.5 text-sm leading-5 text-body">{account.role}</p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-success">
              <CheckSmallIcon />
              {account.status === "active" ? "Active" : "Deactivated"}
            </span>
          </div>

          <p className="mt-3 truncate border-t border-line pt-3 text-sm leading-5 text-muted">
            {account.email}
          </p>
        </div>
      </section>

      <section aria-labelledby="workspace-heading" className="mt-6">
        <h2 id="workspace-heading" className="text-lg font-semibold leading-6 text-ink">
          Workspace
        </h2>

        <div className="mt-3 rounded-xl border border-line bg-surface p-4">
          <div className="flex items-start justify-between gap-3">
            <p className="text-base font-semibold leading-6 text-ink">Planned for Phase 2</p>
            <span className="inline-flex h-[26px] shrink-0 items-center rounded-full bg-chip px-2.5 text-xs font-semibold leading-none text-body">
              Phase 2
            </span>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-body">
            Users, authorization, transaction corrections, returns and refunds, and the audit trail
            are not available yet. Nothing on this screen changes access.
          </p>
        </div>
      </section>

      <form action={signOut} className="mt-6">
        <button
          type="submit"
          className="inline-flex min-h-[52px] w-full items-center justify-center rounded-xl border border-danger bg-surface px-4 text-base font-semibold text-danger transition-colors hover:bg-danger-soft"
        >
          Sign Out
        </button>
      </form>
    </AppShell>
  );
}
