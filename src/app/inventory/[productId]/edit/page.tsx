import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { ProductForm } from "@/components/inventory/product-form";
import { BackLink } from "@/components/ui/back-link";
import { updateProduct } from "@/app/inventory/actions";
import { can, canViewFinancials } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { getProduct } from "@/lib/inventory/queries";

export const metadata: Metadata = {
  title: "Edit Product",
};

const PRODUCT_ID_PATTERN = /^\d{1,18}$/;

/**
 * M2 — edit a product (Owner and Manager only). Prefills from the RPC detail
 * and carries the opaque `updated_at` token back as the optimistic-concurrency
 * value (D-11). No quantity or stock-adjustment field exists on this page.
 */
export default async function EditProductPage({
  params,
}: {
  params: Promise<{ productId: string }>;
}) {
  const account = await requireAccount();

  if (!can(account.role, "product.price.change")) {
    return (
      <AppShell title="Edit Product" subtitle="Product information.">
        <AccessRestricted role={account.role} section="Inventory" />
      </AppShell>
    );
  }

  const { productId } = await params;
  if (!PRODUCT_ID_PATTERN.test(productId)) notFound();

  const result = await getProduct(productId);
  if (result.status === "not-found") notFound();
  if (result.status === "error") {
    return (
      <AppShell title="Edit Product" subtitle="Product information.">
        <section className="rounded-xl border border-line bg-surface p-4">
          <h2 className="text-base font-semibold leading-6 text-ink">Product unavailable</h2>
          <p className="mt-2 text-sm leading-relaxed text-body">
            This product could not be loaded, so it cannot be edited. Check the connection and
            try again.
          </p>
        </section>
      </AppShell>
    );
  }

  const p = result.product;

  return (
    <AppShell title="Edit Product" subtitle="Product information.">
      <BackLink href={`/inventory/${p.productId}`} label="Product details" className="mb-4" />
      <ProductForm
        title="Edit product"
        submitLabel="Save changes"
        action={updateProduct.bind(null, p.productId, p.updatedAt)}
        initial={{
          productName: p.productName,
          brandName: p.brandName ?? "",
          variant: p.variant,
          sellingPrice: p.sellingPrice === null ? "" : String(p.sellingPrice),
          cost: p.cost === null ? "" : String(p.cost),
          lowStockLevel: p.lowStockLevel === null ? "" : String(p.lowStockLevel),
          supplier: p.supplier ?? "",
        }}
        notice="Recorded quantity, stock levels and movements cannot be changed here — they are managed by POS and stock workflows."
        showCost={canViewFinancials(account.role)}
      />
    </AppShell>
  );
}
