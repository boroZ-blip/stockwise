import { MetricRow } from "@/components/ui/metric-row";
import { Money } from "@/components/ui/money";
import { formatPeso } from "@/lib/inventory/model";
import type { SaleReceiptProps } from "@/lib/pos/receipt";
import { formatBusinessDateTime } from "@/lib/time/business-time";

/**
 * The receipt document (Wave 6, 6B-1 / FR-073, FR-074).
 *
 * One component for two places: the POS success panel and the read-only receipt
 * page reachable from a recorded sale. Every figure is passed in, already read
 * from the stored sale, lines and payment. Nothing here queries, calculates a
 * price, or writes.
 *
 * `showHeader` is false inside POS, which already prints the sale, receipt and
 * date line above the panel; the read-only page uses the full document header.
 *
 * The root element carries `receipt-print` so the print rules in `globals.css`
 * can show this block alone.
 */
export function SaleReceipt({
  saleId,
  saleDatetime,
  receiptId,
  lines,
  payment,
  recordedByName = null,
  showHeader = true,
  bare = false,
}: SaleReceiptProps & {
  /** The POS panel already prints the sale, receipt and date line. */
  showHeader?: boolean;
  /** The POS panel already draws the card, so the document adds no second box. */
  bare?: boolean;
}) {
  return (
    <article
      aria-label={`Receipt for sale ${saleId}`}
      className={[
        "receipt-print",
        bare ? "" : "overflow-hidden rounded-xl border border-line bg-surface p-4",
      ]
        .join(" ")
        .trim()}
    >
      {showHeader ? (
        <header className="border-b border-line pb-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-brand">Stockwise</p>
          <h2 className="mt-1 text-lg font-semibold leading-6 text-ink">Sale receipt</h2>
          <p className="mt-1 text-sm leading-5 text-body">
            Sale {saleId}
            {receiptId ? ` • Receipt ${receiptId}` : ""} •{" "}
            <time dateTime={saleDatetime}>{formatBusinessDateTime(saleDatetime)}</time>
          </p>
        </header>
      ) : null}

      <ul className="mt-3 divide-y divide-line">
        {lines.map((line) => (
          <li key={line.productId} className="py-2">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium leading-5 text-ink">
                  {line.productName}
                </span>
                <span className="mt-0.5 block text-xs leading-4 text-muted">
                  {line.variant} • {line.quantity} × {formatPeso(line.unitPrice)}
                </span>
              </span>
              <span className="shrink-0 text-sm font-semibold leading-5 text-ink tabular-nums">
                {formatPeso(line.lineTotal)}
              </span>
            </div>
          </li>
        ))}
      </ul>

      <dl className="mt-3 divide-y divide-line border-t border-line pt-2">
        <MetricRow label="Total charged" value={<Money value={payment.amountCharged} />} />
        <MetricRow label="Payment method" value={payment.methodName} />
        <MetricRow label="Amount received" value={<Money value={payment.amountReceived} />} />
        <MetricRow label="Change due" value={<Money value={payment.changeGiven} />} emphasis />
      </dl>

      <p className="mt-3 border-t border-line pt-2 text-xs leading-4 text-muted">
        Change is shown for reference and is not stored.
        {recordedByName ? ` Recorded by ${recordedByName}.` : ""}
      </p>
    </article>
  );
}
