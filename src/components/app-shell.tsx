import Link from "next/link";
import type { ReactNode } from "react";

import { signOut } from "@/app/login/actions";
import { iconFor, LogoutIcon } from "@/components/icons";
import { RoleBadge } from "@/components/ui/badge";
import { navigationFor, primaryNavigationFor } from "@/lib/auth/roles";
import type { SessionAccount } from "@/lib/auth/session";

function SignOutButton({ compact = false }: { compact?: boolean }) {
  return (
    <form action={signOut}>
      <button
        type="submit"
        className={[
          "inline-flex items-center gap-2 rounded-xl text-sm font-semibold text-muted transition-colors hover:bg-brand-soft hover:text-brand-strong",
          compact ? "size-10 justify-center" : "px-3 py-2",
        ].join(" ")}
        aria-label="Sign out"
      >
        <LogoutIcon />
        {compact ? null : <span>Sign out</span>}
      </button>
    </form>
  );
}

export function AppShell({
  account,
  title,
  subtitle,
  children,
}: {
  account: SessionAccount;
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const navigation = navigationFor(account.role);
  const primary = primaryNavigationFor(account.role);

  return (
    <div className="flex min-h-dvh flex-col bg-shell">
      <header className="sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl items-center gap-3 px-4 py-3">
          <span className="inline-flex size-9 items-center justify-center rounded-xl bg-brand text-sm font-bold text-white">
            S
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-ink">Stockwise</p>
            <p className="truncate text-xs text-muted">{account.fullName}</p>
          </div>
          <RoleBadge role={account.role} />
          <div className="hidden md:block">
            <SignOutButton />
          </div>
          <div className="md:hidden">
            <SignOutButton compact />
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-6xl flex-1 gap-6 px-4 pb-24 pt-5 md:pb-8">
        <aside className="hidden w-56 shrink-0 md:block">
          <nav aria-label="Main" className="sticky top-20 flex flex-col gap-1">
            <Link
              href="/dashboard"
              className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-brand-strong hover:bg-brand-soft"
            >
              {iconFor("/dashboard")({})}
              Dashboard
            </Link>

            {navigation.map((item) => {
              const Icon = iconFor(item.href);
              return (
                <div
                  key={item.href}
                  aria-disabled="true"
                  className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-muted"
                  title="Planned for a later phase"
                >
                  <Icon />
                  <span className="flex-1">{item.label}</span>
                  <span className="rounded-full border border-line px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide">
                    Soon
                  </span>
                </div>
              );
            })}
          </nav>
        </aside>

        <main className="min-w-0 flex-1">
          <div className="mb-4">
            <h1 className="text-xl font-semibold tracking-tight text-ink">{title}</h1>
            {subtitle ? <p className="mt-1 text-sm text-muted">{subtitle}</p> : null}
          </div>
          {children}
        </main>
      </div>

      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <ul className="mx-auto flex max-w-md items-stretch">
          <li className="flex-1">
            <Link
              href="/dashboard"
              className="flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold text-brand-strong"
            >
              {iconFor("/dashboard")({})}
              Home
            </Link>
          </li>
          {primary.map((item) => {
            const Icon = iconFor(item.href);
            return (
              <li key={item.href} className="flex-1">
                <span
                  aria-disabled="true"
                  className="flex min-h-16 cursor-not-allowed flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted/70"
                >
                  <Icon />
                  {item.label.split(" ")[0]}
                </span>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
