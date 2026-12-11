"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import {
  DashboardIcon,
  InventoryIcon,
  MoreIcon,
  PosIcon,
  ReportsIcon,
} from "@/components/figma-icons";
import { NAV_TABS } from "@/lib/auth/roles";

const ICONS = {
  "/dashboard": DashboardIcon,
  "/inventory": InventoryIcon,
  "/pos": PosIcon,
  "/reports": ReportsIcon,
  "/more": MoreIcon,
} as const;

/**
 * The approved five-tab bottom navigation.
 *
 * Every authenticated role sees the same five tabs in this order; visibility is
 * never reduced by role. Each tab's destination enforces access on the server
 * (and PostgreSQL RLS protects the data), so a visible tab is not a grant.
 */
export function AppNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Main"
      className="z-20 shrink-0 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="grid grid-cols-5">
        {NAV_TABS.map((tab) => {
          const Icon = ICONS[tab.href as keyof typeof ICONS] ?? DashboardIcon;
          const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);

          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={[
                  // The tabs are flush with the edge of the 390 px column, so a
                  // ring drawn outside the box loses its outer segments to the
                  // column/viewport edge. Offsetting it inwards keeps the whole
                  // indicator visible without insetting the tab geometry
                  // (Stage 2.1).
                  "flex h-[79px] flex-col items-center justify-center gap-1 focus-visible:outline-offset-[-2px]",
                  active ? "text-brand" : "text-muted",
                ].join(" ")}
              >
                <Icon className="size-6" />
                {/* SW-UIX-31: 11 px label (approved). Weight, colour and the 79 px tab are unchanged. */}
                <span className="text-[11px] font-medium leading-none">{tab.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
