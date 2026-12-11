"use client";

import { useState } from "react";

import { ProductRow } from "@/components/inventory/product-row";
import { Money } from "@/components/ui/money";
import { MetricRow } from "@/components/ui/metric-row";
import { formatPeso, formatQuantity } from "@/lib/inventory/model";
import {
  cartTotal,
  findInsufficientLines,
  isCartEligibleForPreview,
  isValidCartQuantity,
  lineTotal,
  parseCartQuantity,
  quantityLimits,
  type CartLine,
  type CartLineAvailability,
} from "@/lib/pos/cart";

/**
 * POS cart panel.
 *
 * The cart lives only in this session's memory. Quantity validation and the
 * insufficient-stock warning are client-side checks (FR-050/051, FR-056/057):
 * they describe what the recorded quantity currently shows and never
 * guarantee stock at confirmation — the `create_sale` RPC re-checks under
 * row locks and is the authoritative boundary.
 *
 * SW-UIX-30: the line total and the cart total are metric rows (label left,
 * amount right, tabular numbers) instead of a sentence, so the figures form one
 * column the cashier can compare. No total or quantity is recalculated here.
 */

function CartLineRow({
  line,
  available,
  onQuantity,
  onRemove,
  onInvalidChange,
}: {
  line: CartLine;
  available: number | undefined;
  onQuantity: (productId: string, quantity: number) => void;
  onRemove: (productId: string) => void;
  /** TC-POS-04: the cart owner needs to know a quantity field is invalid. */
  onInvalidChange?: (productId: string, invalid: boolean) => void;
}) {
  // Draft text keyed to the quantity it was typed against: typing updates
  // the draft immediately, while a quantity change from elsewhere (for
  // example adding the same product again) re-derives the display value.
  const [draftState, setDraftState] = useState<{ forQuantity: number; value: string } | null>(null);
  const [invalid, setInvalid] = useState(false);
  const draft =
    draftState !== null && draftState.forQuantity === line.quantity
      ? draftState.value
      : String(line.quantity);

  const markInvalid = (next: boolean) => {
    setInvalid(next);
    onInvalidChange?.(line.productId, next);
  };

  const insufficient = available === undefined || line.quantity > available;
  const quantityErrorId = `cart-quantity-error-${line.productId}`;
  // Wave 5B steppers (PS-F3): the minus control never goes below 1 and the plus
  // control never passes the recorded sellable quantity, so the controls cannot
  // create a negative or over-available line. Both call the same existing
  // `onQuantity`/`setLineQuantity` path as the field — one source of truth.
  const { canDecrease, canIncrease, atMaximum } = quantityLimits(line.quantity, available);

  return (
    <li className="py-3">
      <ProductRow
        trailing={
          <>
            <p className="text-base font-semibold leading-5 text-ink tabular-nums">
              {formatPeso(lineTotal(line))}
            </p>
            <button
              type="button"
              onClick={() => onRemove(line.productId)}
              className="mt-1 inline-flex min-h-[44px] items-center text-sm font-semibold text-brand"
            >
              Remove
            </button>
          </>
        }
      >
        <p className="line-clamp-2 break-words text-base font-semibold leading-5 text-ink">
          {line.productName}
        </p>
        <p className="mt-0.5 truncate text-sm leading-5 text-body">
          {line.variant} • {formatPeso(line.unitPrice)} each
        </p>

        <div className="mt-2">
          <span className="text-sm leading-5 text-body">Quantity</span>
          <div className="mt-1 flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                markInvalid(false);
                setDraftState(null);
                onQuantity(line.productId, line.quantity - 1);
              }}
              disabled={!canDecrease}
              aria-label={`Decrease quantity of ${line.productName}`}
              className="inline-flex size-11 items-center justify-center rounded-xl border border-line bg-surface text-lg font-semibold leading-none text-ink transition-colors hover:bg-chip disabled:cursor-not-allowed disabled:opacity-40"
            >
              −
            </button>

            <label className="sr-only" htmlFor={`cart-quantity-${line.productId}`}>
              Quantity of {line.productName}
            </label>
            <input
              id={`cart-quantity-${line.productId}`}
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              value={draft}
              aria-invalid={invalid ? true : undefined}
              aria-describedby={invalid ? quantityErrorId : undefined}
              onChange={(event) => {
                const next = event.target.value;
                setDraftState({ forQuantity: line.quantity, value: next });
                const parsed = parseCartQuantity(next === "" ? null : Number(next));
                if (parsed !== null && isValidCartQuantity(parsed)) {
                  markInvalid(false);
                  onQuantity(line.productId, parsed);
                } else {
                  markInvalid(true);
                }
              }}
              className="h-11 w-20 rounded-xl border border-line bg-surface px-2.5 text-center text-base text-ink tabular-nums"
            />
            <button
              type="button"
              onClick={() => {
                markInvalid(false);
                setDraftState(null);
                onQuantity(line.productId, line.quantity + 1);
              }}
              disabled={!canIncrease}
              aria-label={`Increase quantity of ${line.productName}`}
              className="inline-flex size-11 items-center justify-center rounded-xl border border-line bg-surface text-lg font-semibold leading-none text-ink transition-colors hover:bg-chip disabled:cursor-not-allowed disabled:opacity-40"
            >
              +
            </button>
            <span className="text-sm leading-5 text-muted tabular-nums">
              {available === undefined
                ? "Availability unknown"
                : atMaximum
                  ? `Max ${formatQuantity(available)}`
                  : `of ${formatQuantity(available)}`}
            </span>
          </div>
        </div>
        {invalid ? (
          <p id={quantityErrorId} role="alert" className="mt-1 text-sm leading-5 text-danger">
            Quantity must be a positive whole number.
          </p>
        ) : null}
        {insufficient ? (
          <p role="alert" className="mt-1 text-sm leading-5 text-danger">
            Insufficient stock: only {formatQuantity(available ?? null)} available for this
            product. Reduce the quantity to continue the preview.
          </p>
        ) : null}
      </ProductRow>
    </li>
  );
}

export function CartPanel({
  lines,
  availability,
  onQuantity,
  onRemove,
  onInvalidChange,
}: {
  lines: CartLine[];
  availability: CartLineAvailability;
  onQuantity: (productId: string, quantity: number) => void;
  onRemove: (productId: string) => void;
  onInvalidChange?: (productId: string, invalid: boolean) => void;
}) {
  if (lines.length === 0) {
    return (
      <section aria-labelledby="cart-heading" className="rounded-xl border border-line bg-surface p-4">
        <h2 id="cart-heading" className="text-lg font-semibold leading-6 text-ink">
          Cart
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-body">
          The cart is empty. Add products from the list to start a sale.
        </p>
      </section>
    );
  }

  const insufficient = findInsufficientLines(lines, availability);
  const eligible = isCartEligibleForPreview(lines, availability);
  const unitCount = lines.reduce((sum, line) => sum + line.quantity, 0);

  return (
    <section aria-labelledby="cart-heading" className="rounded-xl border border-line bg-surface p-4">
      <h2 id="cart-heading" className="text-lg font-semibold leading-6 text-ink">
        Cart
      </h2>

      <ul className="mt-2 divide-y divide-line">
        {lines.map((line) => (
                      <CartLineRow
              key={line.productId}
              line={line}
              available={availability.get(line.productId)}
              onQuantity={onQuantity}
              onRemove={onRemove}
              onInvalidChange={onInvalidChange}
            />
        ))}
      </ul>

      <dl className="mt-3 divide-y divide-line border-t border-line pt-3">
        <MetricRow
          label={`Items (${unitCount} unit${unitCount === 1 ? "" : "s"})`}
          value={formatQuantity(unitCount)}
        />
        <MetricRow label="Sale total" value={<Money value={cartTotal(lines)} />} emphasis />
      </dl>

      {insufficient.length > 0 ? (
        <p role="alert" className="mt-3 text-sm leading-5 text-danger">
          {insufficient.length === 1
            ? "One cart line exceeds the available quantity. Review is blocked until it is corrected."
            : `${insufficient.length} cart lines exceed the available quantity. Review is blocked until they are corrected.`}{" "}
          This check reflects the quantities currently loaded and does not guarantee stock at confirmation.
        </p>
      ) : eligible ? (
        <p className="mt-3 text-sm leading-5 text-body">
          This cart is within the recorded available quantities. Review it to enter the payment
          and confirm the sale.
        </p>
      ) : null}
    </section>
  );
}
