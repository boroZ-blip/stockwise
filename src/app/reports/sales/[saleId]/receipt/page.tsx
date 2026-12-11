import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { PrintReceiptButton } from "@/components/receipt/print-receipt-button";
import { SaleReceipt } from "@/components/receipt/sale-receipt";
import { BackLink } from "@/components/ui/back-link";
import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { cashChange } from "@/lib/pos/sale";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Sale Receipt",
};

/**
 * A recorded sale's receipt, re-openable and printable (Wave 6, 6B-1).
 *
 * Read-only: the sale, its lines, its payment and its receipt row already exist.
 * No sale, payment or receipt is created, and no price is recomputed from the
 * current product record — the stored line amounts are printed as they were
 * recorded.
 *
 * Access follows the existing reports permission (Owner, Manager). The database
 * would already scope the rows through `can_read_sale`; the screen gate is what
 * keeps this a reports feature. Extending it to a Cashier for their own sale is
 * recorded as a separate decision (D-4) and is not done here.
 */
export default async function SaleReceiptPage({
  params,
}: {
  params: Promise<{ saleId: string }>;
}) {
  const account = await requireAccount();

  if (!can(account.role, "report.view")) {
    return (
      <AppShell title="Sale Receipt" subtitle="Receipt for a recorded sale." width="wide">
        <AccessRestricted role={account.role} section="Reports" />
      </AppShell>
    );
  }

  const { saleId } = await params;
  if (!/^\d{1,18}$/.test(saleId)) notFound();

  const supabase = await createClient();
  const { data: saleData, error: saleError } = await supabase
    .from("sale")
    .select("sale_id, sale_datetime, total_amount, recorded_by")
    .eq("sale_id", saleId)
    .maybeSingle();
  if (saleError) {
    return (
      <AppShell title="Sale Receipt" subtitle="Receipt for a recorded sale." width="wide">
        <section className="rounded-xl border border-line bg-surface p-4">
          <h2 className="text-base font-semibold leading-6 text-ink">Receipt unavailable</h2>
          <p className="mt-2 text-sm leading-relaxed text-body">
            This receipt could not be loaded. Check the connection and try again.
          </p>
        </section>
      </AppShell>
    );
  }
  if (!saleData) notFound();

  const sale = saleData as {
    sale_id: number | string;
    sale_datetime: string;
    total_amount: number | string;
    recorded_by: string;
  };

  const [{ data: lineData }, { data: paymentData }, { data: receiptData }] = await Promise.all([
    supabase
      .from("sale_line_item")
      .select("product_id, quantity, unit_price, line_total")
      .eq("sale_id", saleId),
    supabase
      .from("payment")
      .select("amount_charged, amount_received, payment_method_id")
      .eq("sale_id", saleId)
      .maybeSingle(),
    supabase
      .from("receipt")
      .select("receipt_id")
      .eq("sale_id", saleId)
      .maybeSingle(),
  ]);

  const lineRows = Array.isArray(lineData)
    ? (lineData as {
        product_id: number | string;
        quantity: number | string;
        unit_price: number | string;
        line_total: number | string;
      }[])
    : [];

  // Product names resolve through get_product(); the product table is revoked.
  const productNames = new Map<string, string>();
  const variants = new Map<string, string>();
  await Promise.all(
    [...new Set(lineRows.map((line) => String(line.product_id)))].map(async (id) => {
      const { data: product } = await supabase.rpc("get_product", { p_product_id: Number(id) });
      const payload = product as { product_name?: unknown; variant?: unknown } | null;
      if (typeof payload?.product_name === "string" && payload.product_name.trim() !== "") {
        productNames.set(id, payload.product_name);
      }
      if (typeof payload?.variant === "string") variants.set(id, payload.variant);
    }),
  );

  const methodId = (paymentData as { payment_method_id?: number | string } | null)
    ?.payment_method_id;
  const { data: methodData } = await supabase
    .from("payment_method")
    .select("payment_method_id, method_name")
    .eq("payment_method_id", methodId ?? -1)
    .maybeSingle();
  const methodName =
    (methodData as { method_name?: unknown } | null)?.method_name ??
    (methodId === undefined || methodId === null ? "—" : `Method ${String(methodId)}`);

  const charged = Number((paymentData as { amount_charged?: number | string } | null)?.amount_charged ?? 0);
  const received = Number(
    (paymentData as { amount_received?: number | string } | null)?.amount_received ?? 0,
  );

  // Recorder name, best effort: RLS decides whether the account row resolves.
  let recordedByName: string | null = null;
  if (typeof sale.recorded_by === "string" && sale.recorded_by !== "") {
    const { data: recorder } = await supabase
      .from("user_account")
      .select("username")
      .eq("user_id", sale.recorded_by)
      .maybeSingle();
    const username = (recorder as { username?: unknown } | null)?.username;
    if (typeof username === "string" && username.trim() !== "") recordedByName = username;
  }

  return (
    <AppShell title="Sale Receipt" subtitle="Receipt for a recorded sale." width="wide">
      <BackLink href={`/reports/sales/${saleId}`} label="Sale details" className="mb-4" />

      {/*
        TC-UX-02: a receipt is a narrow document. The page uses the wide shell
        so the restriction and error cards keep their width, but the receipt
        itself stays a receipt-sized column instead of stretching to 1146 px.
      */}
      <div className="max-w-[420px]">
      <SaleReceipt
        saleId={String(sale.sale_id)}
        saleDatetime={sale.sale_datetime}
        receiptId={
          (receiptData as { receipt_id?: number | string } | null)?.receipt_id === undefined
            ? null
            : String((receiptData as { receipt_id: number | string }).receipt_id)
        }
        lines={lineRows.map((line) => ({
          productId: String(line.product_id),
          productName: productNames.get(String(line.product_id)) ?? `Product ${String(line.product_id)}`,
          variant: variants.get(String(line.product_id)) ?? "",
          quantity: Number(line.quantity),
          unitPrice: Number(line.unit_price),
          lineTotal: Number(line.line_total),
        }))}
        payment={{
          methodName: String(methodName),
          amountCharged: charged,
          amountReceived: received,
          // Display-only derivation (POS2-P3); it is never stored.
          changeGiven: cashChange(received, charged),
        }}
        recordedByName={recordedByName}
      />
      </div>

      <div className="mt-3">
        <PrintReceiptButton />
      </div>

      <p className="mt-3 text-xs leading-4 text-muted">
        This is the recorded receipt. It does not create a sale, a payment or a receipt.
      </p>
    </AppShell>
  );
}
