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
import {
  PROPOSAL_CART_PARAM,
  decodeProposalCart,
  hydrateProposalCart,
} from "@/lib/ai/proposal";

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
export default async function PosPage(
  { searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> } = {},
) {
  const account = await requireAccount();

  if (!can(account.role, "sale.record")) {
    return (
      <AppShell title="Point of Sale" subtitle="Search products and take a payment.">
        <AccessRestricted role={account.role} section="Point of Sale" />
      </AppShell>
    );
  }

  // Phase 4 handoff: the AI proposal travels as a small, strictly decoded
  // token. Only product id, quantity and the reviewed unit price are accepted;
  // names, totals and availability are re-derived from the current records.
  const params = searchParams ? await searchParams : {};
  const rawToken = params[PROPOSAL_CART_PARAM];
  const token = Array.isArray(rawToken) ? rawToken[0] : rawToken;
  const decodedCart = token === undefined ? null : decodeProposalCart(token);
  const handoffUnreadable = token !== undefined && decodedCart === null;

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

  const hydrated = decodedCart === null ? null : hydrateProposalCart(decodedCart, result.status === "ok" ? result.products : []);
  const missingProducts = hydrated?.missing ?? [];
  const returnTo = decodedCart?.sessionId ? `/ai/${decodedCart.sessionId}` : undefined;

  const notice = handoffUnreadable
    ? {
        tone: "warning" as const,
        message: "That AI proposal link could not be read, so nothing was added to the cart. Return to the conversation and prepare the sale again.",
        returnTo: undefined,
      }
    : missingProducts.length > 0
      ? {
          tone: "warning" as const,
          message:
            missingProducts.length === 1
              ? "The AI proposal includes a product that is no longer available, so it was not loaded. Prepare the sale again from the conversation."
              : "The AI proposal includes products that are no longer available, so it was not loaded. Prepare the sale again from the conversation.",
          returnTo,
        }
      : hydrated !== null && hydrated.lines.length > 0
        ? {
            tone: "info" as const,
            message:
              "Cart loaded from an AI proposal. Nothing has been recorded — review it, then confirm the sale as usual.",
            returnTo,
          }
        : undefined;

  const initialLines = hydrated !== null && missingProducts.length === 0 ? hydrated.lines : [];
  const blocked = result.status === "error" || paymentMethods.length === 0;

  return (
    <AppShell
      title="Point of Sale"
      subtitle="Search products and record a sale."
      // Wave 5B: from `lg` the picker and the cart sit side by side.
      width="wide"
    >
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
        <PosClient
          products={result.products}
          paymentMethods={paymentMethods}
          initialLines={initialLines}
          notice={notice}
        />
      )}
    </AppShell>
  );
}
