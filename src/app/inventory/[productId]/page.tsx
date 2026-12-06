import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { ChevronLeftIcon } from "@/components/figma-icons";
import { ProductDetailCards } from "@/components/inventory/product-detail";
import { ProductMovements } from "@/components/inventory/product-movements";
import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { getProduct } from "@/lib/inventory/queries";
import { listProductMovements } from "@/lib/inventory/movements";

export const metadata: Metadata = {
  title: "Product Details",
};

/** The identity column is a positive bigint; anything else cannot resolve. */
const PRODUCT_ID_PATTERN = /^\d{1,18}$/;

/**
 * I02 — read-only product detail.
 *
 * The product is resolved by its real identity key through the cookie-bound
 * Supabase client, so RLS decides whether the row is visible. There is no edit,
 * delete, stock or adjustment action on this page.
 */
export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ productId: string }>;
}) {
  const account = await requireAccount();

  if (!can(account.role, "product.view")) {
    return (
      <AppShell title="Product Details" subtitle="Recorded product information.">
        <AccessRestricted role={account.role} section="Inventory" />
      </AppShell>
    );
  }

  const { productId } = await params;

  // A malformed id is a 404, not a database error surfaced to the user.
  if (!PRODUCT_ID_PATTERN.test(productId)) notFound();

  const result = await getProduct(productId);
  if (result.status === "not-found") notFound();

  if (result.status === "error") {
    return (
      <AppShell title="Product Details" subtitle="Recorded product information.">
        <section className="rounded-xl border border-line bg-surface p-4">
          <h2 className="text-base font-semibold leading-6 text-ink">Product unavailable</h2>
          <p className="mt-2 text-sm leading-relaxed text-body">
            This product could not be loaded, so no details are shown. Check the connection and try
            again.
          </p>
          <Link
            href="/inventory"
            className="mt-4 inline-flex min-h-[54px] w-full items-center justify-center rounded-xl border border-brand bg-surface px-4 text-base font-semibold text-brand transition-colors hover:bg-brand-soft"
          >
            Back to Inventory
          </Link>
        </section>
      </AppShell>
    );
  }

  return (
    <AppShell title="Product Details" subtitle="Recorded product information.">
      <Link
        href="/inventory"
        className="inline-flex items-center gap-1 text-sm font-medium text-brand"
      >
        <ChevronLeftIcon className="size-4" />
        Inventory
      </Link>

      {can(account.role, "product.price.change") ? (
        <Link
          href={`/inventory/${result.product.productId}/edit`}
          className="mt-4 inline-flex min-h-[48px] items-center justify-center rounded-xl bg-brand px-4 text-base font-semibold text-white"
        >
          Edit Product
        </Link>
      ) : null}

      <div className="mt-4">
        <ProductDetailCards
          product={result.product}
          showSensitiveFields={can(account.role, "product.manage")}
        />
      </div>

      <div className="mt-4">
        <ProductMovements result={await listProductMovements(result.product.productId)} />
      </div>
    </AppShell>
  );
}
