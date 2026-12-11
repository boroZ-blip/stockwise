import type { Metadata } from "next";
import Link from "next/link";
import type { ComponentType, SVGProps } from "react";

import { signOut } from "@/app/login/actions";
import { AppShell } from "@/components/app-shell";
import { CheckSmallIcon } from "@/components/figma-icons";
import {
  ChevronRightIcon,
  InboxIcon,
  ListIcon,
  RefreshIcon,
  ShieldIcon,
  SlidersIcon,
  UsersIcon,
} from "@/components/ui/section-icons";
import { SectionHeading } from "@/components/ui/section-heading";
import { can, canReadInventoryHistory, type Role } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "More",
};

type Row = {
  href: string;
  title: string;
  description: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  visible: (role: Role) => boolean;
};

/**
 * The M01 workspace rows, in the approved order (SW-UIX-10).
 *
 * Each row keeps the destination the application already has. Visibility uses
 * the same capability the destination checks, so a role never sees a row that
 * would answer with a restriction card. The routes and the database keep their
 * own gates: this is presentation only.
 */
const WORKSPACE_ROWS: readonly Row[] = [
  {
    href: "/more/users",
    title: "Users",
    description: "Accounts and role changes.",
    Icon: UsersIcon,
    visible: (role) => can(role, "user.manage"),
  },
  {
    href: "/inventory/adjustments",
    title: "Adjustments",
    description: "Adjustments and requests.",
    Icon: SlidersIcon,
    visible: (role) => canReadInventoryHistory(role),
  },
  {
    href: "/more/audit-trail",
    title: "Audit",
    description: "Append-only action log.",
    Icon: ListIcon,
    visible: (role) => can(role, "audit.view"),
  },
  {
    href: "/more/authority",
    title: "Authority",
    description: "Owner grants for reversals.",
    Icon: ShieldIcon,
    visible: (role) => can(role, "user.manage"),
  },
  {
    href: "/more/authority/requests",
    title: "Requests",
    description: "Pending approval requests.",
    Icon: InboxIcon,
    // Every signed-in role may read its own request status; the RPC scopes rows.
    visible: () => true,
  },
  {
    href: "/reports/reversals",
    title: "Reversals",
    description: "Returns, refunds, corrections.",
    Icon: RefreshIcon,
    visible: (role) => can(role, "report.view"),
  },
];

function initialsFor(fullName: string) {
  return fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

/** One M01 row: 40 px icon tile, ink title, supporting line, chevron. */
function RowLink({
  href,
  title,
  description,
  Icon,
}: {
  href: string;
  title: string;
  description: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
}) {
  return (
    <li>
      <Link
        href={href}
        className="flex min-h-[64px] items-center gap-3 px-4 py-3 transition-colors duration-100 hover:bg-chip/60 active:bg-chip"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
          <Icon className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold leading-5 text-ink">{title}</span>
          <span className="mt-0.5 block text-sm leading-5 text-body">{description}</span>
        </span>
        <ChevronRightIcon className="size-5 shrink-0 text-chevron" />
      </Link>
    </li>
  );
}

/**
 * More section.
 *
 * Uses the approved More header and the Account & Settings account-card pattern
 * (M01, M07) to show real account data and the working sign-out action, then the
 * M01 workspace rows: icon tile, title, supporting line and chevron. Every row
 * opens an existing screen; no module is invented and no row is shown to a role
 * that cannot use it.
 */
export default async function MorePage() {
  const account = await requireAccount();
  const rows = WORKSPACE_ROWS.filter((row) => row.visible(account.role));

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

      <section aria-labelledby="ai-heading" className="mt-6">
        <SectionHeading id="ai-heading">Stockwise AI</SectionHeading>

        <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface">
          <li>
            <Link
              href="/ai"
              className="flex min-h-[64px] items-center gap-3 px-4 py-3 transition-colors duration-100 hover:bg-chip/60 active:bg-chip"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand text-sm font-bold text-white">
                AI
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold leading-5 text-ink">
                  Ask about stock and sales
                </span>
                <span className="mt-0.5 block text-sm leading-5 text-body">
                  Summaries, low-stock checks, and reorder suggestions from your permitted records.
                </span>
              </span>
              <ChevronRightIcon className="size-5 shrink-0 text-chevron" />
            </Link>
          </li>
        </ul>
      </section>

      <section aria-labelledby="workspace-heading" className="mt-6">
        <SectionHeading id="workspace-heading">Workspace</SectionHeading>

        <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface">
          {rows.map((row) => (
            <RowLink
              key={row.href}
              href={row.href}
              title={row.title}
              description={row.description}
              Icon={row.Icon}
            />
          ))}
        </ul>
      </section>

      <form action={signOut} className="mt-6">
        <button
          type="submit"
          className="inline-flex min-h-[54px] w-full items-center justify-center rounded-xl border border-danger bg-surface px-4 text-base font-semibold text-danger transition-colors hover:bg-danger-soft"
        >
          Sign Out
        </button>
      </form>
    </AppShell>
  );
}
