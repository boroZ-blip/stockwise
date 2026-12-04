import type { ReactNode } from "react";

import { AppNav } from "@/components/app-nav";

/**
 * Authenticated application shell.
 *
 * Geometry follows the Figma frames: a 390 px mobile column, a 16 px content
 * inset, a 24 px bold screen title, and an 80 px bottom navigation. On wider
 * screens the same 390 px column stays centred instead of being stretched into
 * a desktop layout the design does not contain (see RESPONSIVE_DESIGN_REPORT.md).
 */
export function AppShell({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="min-h-dvh bg-shell">
      <div className="mx-auto flex min-h-dvh w-full max-w-[390px] flex-col bg-shell sm:border-x sm:border-line">
        <main className="flex-1">
          <header className="px-4 pb-4 pt-7">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h1 className="text-2xl font-bold leading-8 text-ink">{title}</h1>
                {subtitle ? <p className="mt-0.5 text-sm leading-5 text-body">{subtitle}</p> : null}
              </div>
              {action}
            </div>
          </header>

          <div className="px-4">{children}</div>
        </main>

        <AppNav />
      </div>
    </div>
  );
}
