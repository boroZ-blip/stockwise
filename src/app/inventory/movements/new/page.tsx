import type { Metadata } from "next";
import Link from "next/link";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { NonSaleForm } from "@/components/inventory/non-sale-form";
import { ReceivingForm } from "@/components/inventory/receiving-form";
import { BackLink } from "@/components/ui/back-link";
import { can, canViewFinancials } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { listProducts } from "@/lib/inventory/queries";
import { todayIsoDate } from "@/lib/inventory/receiving";

export const metadata: Metadata = {
  title: "Record Stock",
};

/**
 * The two stock-recording choices (SW-UIX-21).
 *
 * Adjustment is not offered: it is recorded through Inventory Count and its
 * authorization step, which this screen never touches. The control replaces the
 * previous tab row plus a disabled radio, so the screen asks one question.
 */
function MovementTypeChoice({ loss }: { loss: boolean }) {
  const active = "inline-flex min-h-[44px] items-center justify-center rounded-xl border border-brand bg-brand px-3 text-sm font-semibold text-white";
  const idle =
    "inline-flex min-h-[44px] items-center justify-center rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink transition-colors hover:bg-chip";

  return (
    <div className="mb-4">
      <div role="group" aria-label="Stock movement type" className="grid grid-cols-2 gap-2">
        <Link href="/inventory/movements/new" aria-current={loss ? undefined : "page"} className={loss ? idle : active}>
          Received
        </Link>
        <Link
          href="/inventory/movements/new?type=loss"
          aria-current={loss ? "page" : undefined}
          className={loss ? active : idle}
        >
          Damaged / Missing
        </Link>
      </div>
      <p className="mt-2 text-xs leading-4 text-muted">
        Adjustments are recorded through Inventory Count.
      </p>
    </div>
  );
}

/**
 * Stock Movement form — Figma I05.
 *
 * Gate: `stock.record` (Owner, Manager, Inventory Staff; FR-013/FR-043).
 * Cashier sees the restriction message, matching the five-tab rule that no
 * tab or action is hidden — the destination states the restriction.
 *
 * `?type=loss` selects the damaged/missing form (FR-036/FR-037, separate
 * atomic RPC). The default is the received form (FR-035/FR-039–FR-041).
 * Adjustment movements are never offered here: they go through the count
 * authorization workflow (I08).
 */
export default async function NewReceivingPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  const account = await requireAccount();
  const params = await searchParams;

  if (!can(account.role, "stock.record")) {
    return (
      <AppShell title="Record Stock" subtitle="Stock movements.">
        <AccessRestricted role={account.role} section="Inventory" />
      </AppShell>
    );
  }

  const productsResult = await listProducts();
  const products = productsResult.status === "ok" ? productsResult.products : [];
  const options = products.map((p) => ({
    productId: p.productId,
    label: p.brandName
      ? `${p.productName} — ${p.brandName} • ${p.variant}`
      : `${p.productName} — ${p.variant}`,
  }));

  if (params.type === "loss") {
    return (
      <AppShell
        title="Record Stock"
        subtitle="Record damaged or missing stock. The recorded quantity updates immediately."
      >
        <BackLink href="/inventory" label="Inventory" />
        <MovementTypeChoice loss />
        <NonSaleForm
          products={options}
          productsError={productsResult.status === "error"}
          initial={{ productId: "", movementType: "damaged", quantity: "", reason: "" }}
        />
      </AppShell>
    );
  }

  return (
    <AppShell
      title="Record Stock"
      subtitle="Record received stock. The recorded quantity updates immediately."
    >
      <BackLink href="/inventory" label="Inventory" />
      <MovementTypeChoice loss={false} />
      <ReceivingForm
        products={options}
        productsError={productsResult.status === "error"}
        initial={{
          productId: "",
          quantity: "",
          supplier: "",
          purchaseCost: "",
          referenceNumber: "",
          receivedDate: todayIsoDate(),
        }}
        showPurchaseCost={canViewFinancials(account.role)}
      />
    </AppShell>
  );
}
