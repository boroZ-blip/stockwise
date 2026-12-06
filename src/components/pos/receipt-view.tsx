"use client";

import { formatPeso } from "@/lib/inventory/model";
import { cashChange, type PaymentMethodOption, type SaleResult } from "@/lib/pos/sale";

/**
 * POS-2 receipt display (FR-073/074).
 *
 * Renders only the validated RPC result — the authoritative charged amounts,
 * never cart estimates. Cash change is the approved display-only derivation
 * (POS2-P3): computed here, never stored.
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
  const change = cashChange(sale.payment.amountReceived, sale.payment.amountCharged);

  return (
    <section aria-labelledby="receipt-heading" className="rounded-xl border border-line bg-surface p-4">
      <h2 id="receipt-heading" className="text-base font-semibold leading-6 text-ink">
        Sale recorded
      </h2>
      <p className="mt-1 text-sm leading-5 text-body">
        Sale {sale.saleId}
        {sale.receiptId ? ` • Receipt ${sale.receiptId}` : ""} •{" "}
        <time dateTime={sale.saleDatetime}>{sale.saleDatetime.slice(0, 10)}</time>
      </p>

      <ul className="mt-3 divide-y divide-line">
        {sale.lines.map((line) => (
          <li key={line.productId} className="flex items-baseline justify-between gap-3 py-2">
            <span className="min-w-0 text-sm leading-5 text-body">
              {line.productName} • {line.variant} × {line.quantity} @ {formatPeso(line.unitPrice)}
            </span>
            <span className="shrink-0 text-sm font-semibold leading-5 text-ink">
              {formatPeso(line.lineTotal)}
            </span>
          </li>
        ))}
      </ul>

      <dl className="mt-3 space-y-1 border-t border-line pt-3 text-sm leading-5">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-body">Total charged</dt>
          <dd className="font-semibold text-ink">{formatPeso(sale.payment.amountCharged)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-body">Payment method</dt>
          <dd className="text-ink">{method}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-body">Amount received</dt>
          <dd className="text-ink">{formatPeso(sale.payment.amountReceived)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-body">Change</dt>
          <dd className="text-ink">{formatPeso(change)}</dd>
        </div>
      </dl>
    </section>
  );
}
