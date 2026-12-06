import type { Metadata } from "next";
import Link from "next/link";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { PosClient } from "@/components/pos/pos-client";
import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { listProducts } from "@/lib/inventory/queries";
import { createClient } from "@/lib/supabase/server";
import type { PaymentMethodOption } from "@/lib/pos/sale";

export const metadata: Metadata = {
  title: "Point of Sale",
};

/**
 * POS-2 — product picker, cart, and the atomic sale confirmation flow.
 *
 * Server-side `sale.record` gate (Owner, Manager, Cashier); Inventory Staff
 * and anyone else get the existing access-restricted screen. Products are read
 * through the approved `list_products()` RPC path (`src/lib/inventory/queries.ts`)
 * with the cookie-bound server client — no product-table read, no service-role
 * client, no fallback. If the RPC is unavailable in the target environment the
 * honest error state shows instead of a broader query.
 *
 * Sales are recorded exclusively through the atomic `create_sale` RPC
 * (`src/app/pos/actions.ts`). The cart is in-memory only and clears only
 * after a confirmed success.
 */
export default async function PosPage() {
  const account = await requireAccount();

  if (!can(account.role, "sale.record")) {
    return (
      <AppShell title="Point of Sale" subtitle="Search products and take a payment.">
        <AccessRestricted role={account.role} section="Point of Sale" />
      </AppShell>
    );
  }

  const result = await listProducts();

  // Payment methods via the existing RLS grant (payment_method is a
  // reference list, not a product table — no M2 bypass involved).
  const supabase = await createClient();
  const { data: methodRows, error: methodError } = await supabase
    .from("payment_method")
    .select("payment_method_id, method_name")
    .order("payment_method_id", { ascending: true });
  const paymentMethods: PaymentMethodOption[] =
    methodError || !Array.isArray(methodRows)
      ? []
      : methodRows
          .filter(
            (row): row is { payment_method_id: number; method_name: string } =>
              typeof row.payment_method_id === "number" && typeof row.method_name === "string",
          )
          .map((row) => ({
            paymentMethodId: row.payment_method_id,
            methodName: row.method_name,
          }));

  const blocked = result.status === "error" || paymentMethods.length === 0;

  return (
    <AppShell title="Point of Sale" subtitle="Search products and record a sale.">
      {blocked ? (
        <section className="rounded-xl border border-line bg-surface p-4">
          <h2 className="text-base font-semibold leading-6 text-ink">Point of sale unavailable</h2>
          <p className="mt-2 text-sm leading-relaxed text-body">
            The product list could not be loaded, so no products or prices are shown. Check the
            connection and try again.
          </p>
          <Link
            href="/pos"
            className="mt-4 inline-flex min-h-[54px] w-full items-center justify-center rounded-xl border border-brand bg-surface px-4 text-base font-semibold text-brand transition-colors hover:bg-brand-soft"
          >
            Try again
          </Link>
        </section>
      ) : result.products.length === 0 ? (
        <section className="rounded-xl border border-line bg-surface p-4">
          <h2 className="text-base font-semibold leading-6 text-ink">No products available</h2>
          <p className="mt-2 text-sm leading-relaxed text-body">
            There are no product records to sell yet. Nothing is created from this screen.
          </p>
        </section>
      ) : (
        <PosClient products={result.products} paymentMethods={paymentMethods} />
      )}
    </AppShell>
  );
}
