import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { BackLink } from "@/components/ui/back-link";
import { SectionHeading } from "@/components/ui/section-heading";
import { formatPeso, formatQuantity } from "@/lib/inventory/model";
import { plural } from "@/lib/plural";
import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatBusinessDateTime } from "@/lib/time/business-time";

export const metadata: Metadata = {
  title: "Sale Details",
};

/**
 * Transaction detail (FR-075, R04).
 *
 * Owner/Manager only (`report.view`). Lines, payment and receipt resolve
 * through the `*_select_via_sale` RLS chain; product names resolve through
 * `get_product()` because the product table is revoked. Read-only.
 */
export default async function SaleDetailPage({
  params,
}: {
  params: Promise<{ saleId: string }>;
}) {
  const account = await requireAccount();

  if (!can(account.role, "report.view")) {
    return (
      <AppShell title="Sale Details" subtitle="Transaction details." width="wide">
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
      <AppShell title="Sale Details" subtitle="Transaction details." width="wide">
        <section className="rounded-xl border border-line bg-surface p-4">
          <h2 className="text-base font-semibold leading-6 text-ink">Sale unavailable</h2>
          <p className="mt-2 text-sm leading-relaxed text-body">
            This sale could not be loaded. Check the connection and try again.
          </p>
          <Link
            href="/reports"
            className="mt-4 inline-flex min-h-[54px] w-full items-center justify-center rounded-xl border border-brand bg-surface px-4 text-base font-semibold text-brand"
          >
            Back to Reports
          </Link>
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

  const { data: lineData } = await supabase
    .from("sale_line_item")
    .select("product_id, quantity, unit_price, line_total")
    .eq("sale_id", saleId);
  const { data: paymentData } = await supabase
    .from("payment")
    .select("amount_charged, amount_received, provider_name, reference_number, payment_datetime")
    .eq("sale_id", saleId)
    .maybeSingle();
  const { data: receiptData } = await supabase
    .from("receipt")
    .select("receipt_id, issued_datetime")
    .eq("sale_id", saleId)
    .maybeSingle();

  const lines = Array.isArray(lineData)
    ? (lineData as {
        product_id: number | string;
        quantity: number | string;
        unit_price: number | string;
        line_total: number | string;
      }[])
    : [];

  // Product names via get_product (product table is revoked).
  const productNames = new Map<string, string>();
  await Promise.all(
    [...new Set(lines.map((line) => String(line.product_id)))].map(async (id) => {
      const { data: product } = await supabase.rpc("get_product", { p_product_id: Number(id) });
      const name = (product as { product_name?: unknown } | null)?.product_name;
      if (typeof name === "string" && name.trim() !== "") productNames.set(id, name);
    }),
  );

  return (
    <AppShell title="Sale Details" subtitle="Transaction details." width="wide">
      <BackLink href="/reports" label="Reports" className="mb-4" />

      <section aria-labelledby="sale-heading" className="rounded-xl border border-line bg-surface p-4">
        <SectionHeading id="sale-heading">
          Sale {String(sale.sale_id)}
        </SectionHeading>
        <p className="mt-1 text-sm leading-5 text-body">
          <time dateTime={sale.sale_datetime}>{formatBusinessDateTime(sale.sale_datetime)}</time> • Total{" "}
          <span className="tabular-nums">{formatPeso(Number(sale.total_amount))}</span>
        </p>
      </section>

      <section aria-labelledby="lines-heading" className="mt-6">
        <SectionHeading id="lines-heading">
          Items
        </SectionHeading>
        {lines.length === 0 ? (
          <div className="mt-3 rounded-xl border border-line bg-surface p-4">
            <p className="text-sm leading-relaxed text-body">
              No line items are visible for this sale.
            </p>
          </div>
        ) : (
          <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface px-4">
            {lines.map((line, index) => (
              <li key={`${line.product_id}-${index}`} className="py-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-base font-semibold leading-5 text-ink">
                      {productNames.get(String(line.product_id)) ??
                        `Product ${String(line.product_id)}`}
                    </p>
                    <p className="mt-0.5 text-sm leading-5 text-body">
                      {formatQuantity(Number(line.quantity))} {plural(Number(line.quantity), "unit")} •{" "}
                      <span className="tabular-nums">{formatPeso(Number(line.unit_price))}</span> each
                    </p>
                  </div>
                  <p className="text-base font-semibold leading-5 text-ink tabular-nums">
                    {formatPeso(Number(line.line_total))}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="payment-heading" className="mt-6">
        <SectionHeading id="payment-heading">
          Payment
        </SectionHeading>
        {paymentData ? (
          <div className="mt-3 rounded-xl border border-line bg-surface p-4">
            <p className="text-sm leading-5 text-body tabular-nums">
              Charged: {formatPeso(Number((paymentData as { amount_charged: number | string }).amount_charged))} •
              Received:{" "}
              {formatPeso(Number((paymentData as { amount_received: number | string }).amount_received))}
            </p>
            <p className="mt-1 text-sm leading-5 text-body">
              Receipt:{" "}
              {receiptData
                ? (
                    <>
                      {String((receiptData as { receipt_id: number | string }).receipt_id)}
                      {" · "}
                      <Link
                        href={`/reports/sales/${saleId}/receipt`}
                        className="inline-flex min-h-[44px] items-center font-semibold text-brand"
                      >
                        View receipt
                      </Link>
                    </>
                  )
                : "—"}
            </p>
          </div>
        ) : (
          <div className="mt-3 rounded-xl border border-line bg-surface p-4">
            <p className="text-sm leading-relaxed text-body">
              No payment is visible for this sale.
            </p>
          </div>
        )}
      </section>

      <section aria-labelledby="reversal-heading" className="mt-6">
        <SectionHeading id="reversal-heading">
          Returns, refunds and corrections
        </SectionHeading>
        <p className="mt-2 text-sm leading-relaxed text-body">
          Record a return, refund, cancellation or correction for this sale. The original sale is
          never rewritten.
        </p>
        <Link
          href={`/reports/sales/${saleId}/reversal`}
          className="mt-3 inline-flex min-h-[54px] w-full items-center justify-center rounded-xl border border-brand bg-surface px-4 text-base font-semibold text-brand"
        >
          Record reversal
        </Link>
      </section>
    </AppShell>
  );
}
