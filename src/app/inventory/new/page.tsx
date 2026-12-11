import type { Metadata } from "next";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { ProductForm } from "@/components/inventory/product-form";
import { BackLink } from "@/components/ui/back-link";
import { createProduct } from "@/app/inventory/actions";
import { can, canViewFinancials } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Add Product",
};

/**
 * M2 — add a product (Owner and Manager only, D-1). The form submits to the
 * `create_product` RPC, which hard-codes recorded quantity to 0: there is no
 * initial-quantity or stock field on this page (D-8).
 */
export default async function NewProductPage() {
  const account = await requireAccount();

  // Owner/Manager surface. Inventory Staff is excluded from M2 product writes
  // (D-1); the same gate runs server-side in the action and again in the RPC.
  if (!can(account.role, "product.price.change")) {
    return (
      <AppShell title="Add Product" subtitle="Product information.">
        <AccessRestricted role={account.role} section="Inventory" />
      </AppShell>
    );
  }

  return (
    <AppShell title="Add Product" subtitle="Product information. New products start with zero recorded quantity.">
      <BackLink href="/inventory" label="Inventory" className="mb-4" />
      <ProductForm
        title="Add product"
        submitLabel="Create product"
        action={createProduct}
        initial={{
          productName: "",
          brandName: "",
          variant: "",
          sellingPrice: "",
          cost: "",
          lowStockLevel: "",
          supplier: "",
        }}
        showCost={canViewFinancials(account.role)}
      />
    </AppShell>
  );
}
