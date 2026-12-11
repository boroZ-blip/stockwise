import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { ReversalForm } from "@/components/reversals/reversal-form";
import { AlertBanner } from "@/components/ui/alert-banner";
import { BackLink } from "@/components/ui/back-link";
import { MetricRow } from "@/components/ui/metric-row";
import { Money } from "@/components/ui/money";
import { can } from "@/lib/auth/roles";

import { requireAccount } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { SaleLineView } from "@/lib/reversals/model";

export const metadata: Metadata = {
  title: "Record Return, Refund, Cancellation or Correction",
};

/**
 * Phase 3 reversal entry point (FR-066–072).
 *
 * Owner/Manager use the report path (`report.view`). A granted Cashier uses
 * the narrow `get_sale_for_reversal` lookup (O-1), which returns only the
 * fields the granted action needs. The RPC enforces the same gate at the
 * database boundary; this page gate is presentation only.
 */
export default async function ReversalPage({
  params,
  searchParams,
}: {
  params: Promise<{ saleId: string }>;
  searchParams?: Promise<{ recorded?: string }>;
}) {
  const account = await requireAccount();
  const { saleId } = await params;
  const query = searchParams ? await searchParams : {};
  if (!/^\d{1,18}$/.test(saleId)) notFound();

  const supabase = await createClient();

  const isManagerial = can(account.role, "report.view");
  let sale: {
    saleId: string;
    saleDatetime: string;
    totalAmount: number;
    paymentMethodId: number;
    lines: SaleLineView[];
  } | null = null;
  let refundableRemaining = 0;
  let canCancel = true;

  if (isManagerial) {
    const { data: summary, error: summaryError } = await supabase.rpc(
      "get_sale_reversal_summary",
      { p_sale_id: Number(saleId) },
    );
    if (summaryError) {
      // No summary means no sale, or no access.
      return (
        <AppShell title="Record reversal" subtitle="Return, refund, cancellation or correction.">
          <AccessRestricted role={account.role} section="Reports" />
        </AppShell>
      );
    }
    const s = summary as {
      amount_charged: number | string;
      refundable_remaining: number | string;
      has_cancellation: boolean;
      has_reversal: boolean;
      lines: Array<{
        line_id: number | string;
        product_id: number | string;
        product_name: string;
        quantity: number | string;
        remaining_quantity: number | string;
      }>;
    };
    refundableRemaining = Number(s.refundable_remaining);
    canCancel = !s.has_cancellation && !s.has_reversal;

    const { data: saleData } = await supabase
      .from("sale")
      .select("sale_id, sale_datetime, total_amount, payment_method_id")
      .eq("sale_id", saleId)
      .maybeSingle();
    if (!saleData) notFound();
    const sd = saleData as {
      sale_id: number | string;
      sale_datetime: string;
      total_amount: number | string;
      payment_method_id: number | string;
    };
    sale = {
      saleId: String(sd.sale_id),
      saleDatetime: sd.sale_datetime,
      totalAmount: Number(sd.total_amount),
      paymentMethodId: Number(sd.payment_method_id),
      lines: s.lines.map((l) => ({
        lineId: String(l.line_id),
        productId: String(l.product_id),
        productName: l.product_name,
        variant: null,
        quantity: Number(l.quantity),
        unitPrice: 0,
        remainingQuantity: Number(l.remaining_quantity),
      })),
    };
  } else {
    // O-1 narrow lookup: try each scope; the RPC grants only with a live grant.
    for (const scope of ["return", "refund", "cancellation", "correction"]) {
      const { data, error } = await supabase.rpc("get_sale_for_reversal", {
        p_sale_id: Number(saleId),
        p_scope: scope,
      });
      if (!error && data) {
        const d = data as {
          sale_id: number | string;
          sale_datetime: string;
          total_amount: number | string;
          payment_method_id: number | string;
          lines: Array<{
            line_id: number | string;
            product_id: number | string;
            product_name: string;
            variant: string | null;
            quantity: number | string;
            unit_price: number | string;
            remaining_quantity: number | string;
          }>;
        };
        sale = {
          saleId: String(d.sale_id),
          saleDatetime: d.sale_datetime,
          totalAmount: Number(d.total_amount),
          paymentMethodId: Number(d.payment_method_id),
          lines: d.lines.map((l) => ({
            lineId: String(l.line_id),
            productId: String(l.product_id),
            productName: l.product_name,
            variant: l.variant,
            quantity: Number(l.quantity),
            unitPrice: Number(l.unit_price),
            remainingQuantity: Number(l.remaining_quantity),
          })),
        };
        break;
      }
    }
    if (!sale) {
      return (
        <AppShell title="Record reversal" subtitle="Return, refund, cancellation or correction.">
          <AccessRestricted role={account.role} section="Reports" />
        </AppShell>
      );
    }
    refundableRemaining = sale.totalAmount;
  }

  const { data: methods } = await supabase
    .from("payment_method")
    .select("payment_method_id, method_name")
    .order("payment_method_id");
  const refundMethodOptions = ((methods ?? []) as Array<{
    payment_method_id: number | string;
    method_name: string;
  }>).map((m) => ({ id: Number(m.payment_method_id), name: m.method_name }));

  return (
    <AppShell title="Record reversal" subtitle={`Sale ${sale.saleId}`}>
      <BackLink href={`/reports/sales/${sale.saleId}`} label="Sale details" className="mb-4" />
      <section className="space-y-4">
        {query.recorded === "1" ? (
          <AlertBanner
            tone="success"
            message="Recorded. The sale, stock and refund figures below are refreshed."
          />
        ) : null}
        <section
          aria-label="Sale figures"
          className="rounded-xl border border-line bg-surface p-4"
        >
          <dl className="divide-y divide-line">
            <MetricRow label="Sale total" value={<Money value={sale.totalAmount} />} />
            <MetricRow
              label="Refundable remaining"
              value={<Money value={refundableRemaining} />}
              emphasis
            />
          </dl>
        </section>
        {!isManagerial ? (
          <p className="text-sm text-body">
            Plain returns record directly with your grant. Refunds, cancellations and corrections
            need Owner approval: use Request approval, then an Owner or Manager approves it.
            You cannot approve your own request.
          </p>
        ) : null}
        <ReversalForm
          saleId={sale.saleId}
          lines={sale.lines}
          refundableRemaining={refundableRemaining}
          paymentMethodId={sale.paymentMethodId}
          refundMethodOptions={refundMethodOptions}
          canCancel={canCancel}
          showRequestButton={!isManagerial}
        />
      </section>
    </AppShell>
  );
}
