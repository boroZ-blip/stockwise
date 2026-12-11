import type { Metadata } from "next";
import Link from "next/link";
import type { ComponentType, SVGProps } from "react";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { AlertIcon, ChecklistIcon, PackageIcon, PlusIcon } from "@/components/figma-icons";
import { ProductList } from "@/components/inventory/product-list";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkButton } from "@/components/ui/link-button";
import { ListIcon } from "@/components/ui/section-icons";
import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { inventoryActionLinks } from "@/lib/inventory/navigation";
import { listProducts } from "@/lib/inventory/queries";

export const metadata: Metadata = {
  title: "Inventory",
};

/** Glyph for each secondary action, keyed by its destination (SW-UIX-08). */
const ACTION_ICONS: Record<string, ComponentType<SVGProps<SVGSVGElement>>> = {
  "/inventory/movements/new": PlusIcon,
  "/inventory/movements": ListIcon,
  "/inventory/count": ChecklistIcon,
  "/inventory/quarantine": AlertIcon,
};

/**
 * I01 — Inventory list.
 *
 * Read-only Phase 2 milestone. The server resolves the session, re-checks the
 * approved `product.view` permission, and reads products through the cookie-bound
 * Supabase client so `product_select_active_account` (RLS) decides visibility.
 *
 * No product is created, edited or deleted here, and no stock figure is written.
 * The known product-change authorization gap and the direct quantity update path
 * are deliberately untouched.
 */
export default async function InventoryPage() {
  const account = await requireAccount();

  if (!can(account.role, "product.view")) {
    return (
      <AppShell title="Inventory" subtitle="Products, stock levels and movements.">
        <AccessRestricted role={account.role} section="Inventory" />
      </AppShell>
    );
  }

  const result = await listProducts();
  const canManage = can(account.role, "product.price.change");
  // Presentation only (SW-UIX-02): each route keeps its own server gate, and
  // the RPCs and RLS still deny a role that opens one directly.
  const actions = inventoryActionLinks(account.role);

  return (
    <AppShell
      title="Inventory"
      subtitle="Products, stock levels and movements."
      // Wave 5B: the product grid uses two columns from `lg`, so the desktop
      // column widens. Below `lg` the layout is the unchanged mobile column.
      width="wide"
      action={
        canManage ? (
          <Link
            href="/inventory/new"
            className="mt-1 inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl border border-brand bg-surface px-3 text-sm font-semibold text-brand transition-colors hover:bg-brand-soft"
          >
            <PlusIcon className="size-4" />
            Add
          </Link>
        ) : null
      }
    >
      {actions.length > 0 ? (
        <div className="mb-4 grid grid-cols-2 gap-2">
          {actions.map((action) => {
            const Icon = ACTION_ICONS[action.href] ?? ChecklistIcon;
            return (
              <Link
                key={action.href}
                href={action.href}
                className="flex min-h-[52px] items-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink transition-colors hover:bg-chip"
              >
                <Icon className="size-5 shrink-0 text-brand" />
                <span className="min-w-0">{action.shortLabel}</span>
              </Link>
            );
          })}
        </div>
      ) : null}
      {result.status === "error" ? (
        <EmptyState
          icon={PackageIcon}
          title="Inventory unavailable"
          description="The product list could not be loaded, so no stock figures are shown. Check the connection and try again."
          action={<LinkButton href="/inventory" variant="secondary" height="compact">Try again</LinkButton>}
        />
      ) : result.products.length === 0 ? (
        <EmptyState
          icon={PackageIcon}
          title="No products yet"
          description="There are no product records to show yet. Nothing is created from this screen."
        />
      ) : (
        <ProductList products={result.products} />
      )}
    </AppShell>
  );
}
