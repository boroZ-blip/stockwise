import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { ProductDetailCards } from "@/components/inventory/product-detail";
import { ProductMovements } from "@/components/inventory/product-movements";
import { BackLink } from "@/components/ui/back-link";
import { SectionHeading } from "@/components/ui/section-heading";
import { can, canReadInventoryHistory, canViewFinancials } from "@/lib/auth/roles";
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
    <AppShell
      title="Product Details"
      subtitle="Recorded product information."
      // Wave 5B: stock and settings sit beside the movement history from `lg`.
      width="wide"
      action={
        can(account.role, "product.price.change") ? (
          <Link
            href={`/inventory/${result.product.productId}/edit`}
            className="mt-1 inline-flex min-h-[44px] shrink-0 items-center rounded-xl border border-brand bg-surface px-3 text-sm font-semibold text-brand transition-colors hover:bg-brand-soft"
          >
            Edit Product
          </Link>
        ) : null
      }
    >
      <BackLink href="/inventory" label="Inventory" />

      <div className="mt-4 lg:grid lg:grid-cols-[1.05fr_0.95fr] lg:items-start lg:gap-6">
        <ProductDetailCards
          product={result.product}
          showManagementFields={can(account.role, "product.manage")}
          showFinancialFields={canViewFinancials(account.role)}
        />

        <section aria-labelledby="movement-history-heading" className="mt-4 lg:mt-0">
          {/* Wave 5B (PD-F3): the list had no heading, so its filter chips read
              as a continuation of the product fields above it. */}
          <SectionHeading
            id="movement-history-heading"
            description="Stock changes recorded for this product, newest first."
          >
            Movement history
          </SectionHeading>

          <div className="mt-3">
            {canReadInventoryHistory(account.role) ? (
              <ProductMovements result={await listProductMovements(result.product.productId)} />
            ) : (
              <section className="rounded-xl border border-line bg-surface p-4">
                <h3 className="text-base font-semibold leading-6 text-ink">
                  Movement history restricted
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-body">
                  Your role ({account.role}) doesn&apos;t include stock movement history. Ask the
                  Owner or Manager if you need access.
                </p>
              </section>
            )}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
