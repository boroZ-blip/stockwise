import type { Metadata } from "next";
import Link from "next/link";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { ProductList } from "@/components/inventory/product-list";
import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { listProducts } from "@/lib/inventory/queries";

export const metadata: Metadata = {
  title: "Inventory",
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

  return (
    <AppShell title="Inventory" subtitle="Products, stock levels and movements.">
      {canManage ? (
        <Link
          href="/inventory/new"
          className="mb-4 inline-flex min-h-[48px] items-center justify-center rounded-xl bg-brand px-4 text-base font-semibold text-white"
        >
          Add Product
        </Link>
      ) : null}
      <Link
        href="/inventory/movements"
        className="mb-4 inline-flex min-h-[44px] items-center text-sm font-medium text-brand"
      >
        View stock movement history
      </Link>
      {result.status === "error" ? (
        <section className="rounded-xl border border-line bg-surface p-4">
          <h2 className="text-base font-semibold leading-6 text-ink">Inventory unavailable</h2>
          <p className="mt-2 text-sm leading-relaxed text-body">
            The product list could not be loaded, so no stock figures are shown. Check the
            connection and try again.
          </p>
          <Link
            href="/inventory"
            className="mt-4 inline-flex min-h-[54px] w-full items-center justify-center rounded-xl border border-brand bg-surface px-4 text-base font-semibold text-brand transition-colors hover:bg-brand-soft"
          >
            Try again
          </Link>
        </section>
      ) : result.products.length === 0 ? (
        <section className="rounded-xl border border-line bg-surface p-4">
          <h2 className="text-base font-semibold leading-6 text-ink">No products yet</h2>
          <p className="mt-2 text-sm leading-relaxed text-body">
            There are no product records to show yet. Nothing is created from this screen.
          </p>
        </section>
      ) : (
        <ProductList products={result.products} />
      )}
    </AppShell>
  );
}
