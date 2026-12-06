"use client";

import { useState } from "react";

import { formatPeso, formatQuantity } from "@/lib/inventory/model";
import {
  cartTotal,
  findInsufficientLines,
  isCartEligibleForPreview,
  isValidCartQuantity,
  lineTotal,
  parseCartQuantity,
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
 */

function CartLineRow({
  line,
  available,
  onQuantity,
  onRemove,
}: {
  line: CartLine;
  available: number | undefined;
  onQuantity: (productId: string, quantity: number) => void;
  onRemove: (productId: string) => void;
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

  const insufficient = available === undefined || line.quantity > available;

  return (
    <li className="py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-base font-semibold leading-5 text-ink">
            {line.productName} <span className="font-normal text-body">• {line.variant}</span>
          </p>
          <p className="mt-0.5 text-sm leading-5 text-body">
            {formatPeso(line.unitPrice)} each
          </p>
          <label className="mt-2 flex items-center gap-2 text-sm leading-5 text-body">
            Quantity
            <input
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              value={draft}
              aria-invalid={invalid}
              onChange={(event) => {
                const next = event.target.value;
                setDraftState({ forQuantity: line.quantity, value: next });
                const parsed = parseCartQuantity(next === "" ? null : Number(next));
                if (parsed !== null && isValidCartQuantity(parsed)) {
                  setInvalid(false);
                  onQuantity(line.productId, parsed);
                } else {
                  setInvalid(true);
                }
              }}
              className="h-11 w-20 rounded-xl border border-line bg-surface px-2.5 text-base text-ink"
            />
          </label>
          {invalid ? (
            <p role="alert" className="mt-1 text-sm leading-5 text-danger">
              Quantity must be a positive whole number.
            </p>
          ) : null}
          {insufficient ? (
            <p role="alert" className="mt-1 text-sm leading-5 text-danger">
              Insufficient stock: only {formatQuantity(available ?? null)} available for this
              product. Reduce the quantity to continue the preview.
            </p>
          ) : null}
        </div>
        <div className="shrink-0 text-right">
          <p className="text-base font-semibold leading-5 text-ink">{formatPeso(lineTotal(line))}</p>
          <button
            type="button"
            onClick={() => onRemove(line.productId)}
            className="mt-1 inline-flex min-h-[44px] items-center text-sm font-semibold text-brand"
          >
            Remove
          </button>
        </div>
      </div>
    </li>
  );
}

export function CartPanel({
  lines,
  availability,
  onQuantity,
  onRemove,
}: {
  lines: CartLine[];
  availability: CartLineAvailability;
  onQuantity: (productId: string, quantity: number) => void;
  onRemove: (productId: string) => void;
}) {
  if (lines.length === 0) {
    return (
      <section aria-labelledby="cart-heading" className="rounded-xl border border-line bg-surface p-4">
        <h2 id="cart-heading" className="text-base font-semibold leading-6 text-ink">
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

  return (
    <section aria-labelledby="cart-heading" className="rounded-xl border border-line bg-surface p-4">
      <h2 id="cart-heading" className="text-base font-semibold leading-6 text-ink">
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
          />
        ))}
      </ul>

      <div className="mt-3 flex items-baseline justify-between border-t border-line pt-3">
        <p className="text-sm leading-5 text-body">Total</p>
        <p className="text-lg font-semibold leading-6 text-ink">{formatPeso(cartTotal(lines))}</p>
      </div>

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
