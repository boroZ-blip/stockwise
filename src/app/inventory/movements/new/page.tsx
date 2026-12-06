import type { Metadata } from "next";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { ReceivingForm } from "@/components/inventory/receiving-form";
import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { listProducts } from "@/lib/inventory/queries";
import { todayIsoDate } from "@/lib/inventory/receiving";

export const metadata: Metadata = {
  title: "Record Stock",
};

/**
 * Stock Receiving — Figma I05 (Stock Movement form), `received` type only.
 *
 * Gate: `stock.record` (Owner, Manager, Inventory Staff; FR-013/FR-043).
 * Cashier sees the restriction message, matching the five-tab rule that no
 * tab or action is hidden — the destination states the restriction.
 *
 * The I05 type rows (Received / Damaged / Missing / Adjustment) are drawn
 * but only Received is operable: damaged/missing/adjustment writes remain
 * pending unresolved M3 decisions (U-2/U-3 adjustment approval) and are
 * labelled unavailable in the form rather than offered half-built.
 */
export default async function NewReceivingPage() {
  const account = await requireAccount();

  if (!can(account.role, "stock.record")) {
    return (
      <AppShell title="Record Stock" subtitle="Stock movements.">
        <AccessRestricted role={account.role} section="Inventory" />
      </AppShell>
    );
  }

  const productsResult = await listProducts();
  const products = productsResult.status === "ok" ? productsResult.products : [];

  return (
    <AppShell
      title="Record Stock"
      subtitle="Record received stock. The recorded quantity updates immediately."
    >
      <ReceivingForm
        products={products.map((p) => ({
          productId: p.productId,
          label: p.brandName
            ? `${p.productName} — ${p.brandName} • ${p.variant}`
            : `${p.productName} — ${p.variant}`,
        }))}
        productsError={productsResult.status === "error"}
        initial={{
          productId: "",
          quantity: "",
          supplier: "",
          purchaseCost: "",
          referenceNumber: "",
          receivedDate: todayIsoDate(),
        }}
        backHref="/inventory"
      />
    </AppShell>
  );
}
