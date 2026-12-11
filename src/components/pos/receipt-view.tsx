"use client";

import { SaleReceipt } from "@/components/receipt/sale-receipt";
import { SuccessCheckIcon } from "@/components/figma-icons";
import { receiptPropsFromSale } from "@/lib/pos/receipt";
import type { PaymentMethodOption, SaleResult } from "@/lib/pos/sale";
import { formatBusinessDateTime } from "@/lib/time/business-time";

/**
 * POS-2 receipt display (FR-073/074).
 *
 * Renders only the validated RPC result — the authoritative charged amounts,
 * never cart estimates. Cash change is the approved display-only derivation
 * (POS2-P3), computed by `receiptPropsFromSale`, never stored.
 *
 * Wave 6 (6B-1): the document itself is now the shared `SaleReceipt`, so the
 * screen a Cashier sees at checkout and the receipt a Manager re-opens later are
 * one component and cannot drift apart. This wrapper keeps the POS-only success
 * treatment (the recorded strip, the heading and the sale/date line).
 *
 * SW-UIX-30: line and payment figures are metric rows with right-aligned
 * tabular numbers, and the change due is the emphasised row because it is what
 * the cashier hands back.
 */
export function ReceiptView({
  sale,
  paymentMethods,
}: {
  sale: SaleResult;
  paymentMethods: readonly PaymentMethodOption[];
}) {
  const method =
    paymentMethods.find((option) => option.paymentMethodId === sale.paymentMethodId)?.methodName ??
    `Method ${sale.paymentMethodId}`;
  const receipt = receiptPropsFromSale(sale, method);

  return (
    <section
      aria-labelledby="receipt-heading"
      className="overflow-hidden rounded-xl border border-line bg-surface p-4 pt-0"
    >
      {/*
        The recorded counterpart of the proposal strip (SW-UIX-35): this money
        has been written, so the card carries the success treatment.
      */}
      <div className="-mx-4 mb-3 flex items-center gap-2 border-b border-line bg-success-soft px-4 py-2">
        <SuccessCheckIcon className="size-4 shrink-0 text-success" />
        <p className="text-xs font-semibold leading-4 text-success">Recorded</p>
      </div>

      <h2 id="receipt-heading" className="text-lg font-semibold leading-6 text-ink">
        Sale recorded
      </h2>
      <p className="mt-1 text-sm leading-5 text-body">
        Sale {sale.saleId}
        {sale.receiptId ? ` • Receipt ${sale.receiptId}` : ""} •{" "}
        <time dateTime={sale.saleDatetime}>{formatBusinessDateTime(sale.saleDatetime)}</time>
      </p>

      <div className="mt-3">
        <SaleReceipt {...receipt} showHeader={false} bare />
      </div>
    </section>
  );
}
