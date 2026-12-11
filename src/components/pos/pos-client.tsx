"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";

import { CartPanel } from "@/components/pos/cart-panel";
import { CartSummaryBar } from "@/components/pos/cart-summary-bar";
import { ProductPicker } from "@/components/pos/product-picker";
import { ReceiptView } from "@/components/pos/receipt-view";
import { completeSale, type SaleActionState } from "@/app/pos/actions";
import { AlertBanner } from "@/components/ui/alert-banner";
import { buttonClasses } from "@/components/ui/button";
import { MetricRow } from "@/components/ui/metric-row";
import { Money } from "@/components/ui/money";
import { formatPeso, type ProductSummary } from "@/lib/inventory/model";
import {
  addToCart,
  canPreviewCart,
  cartTotal,
  removeFromCart,
  setLineQuantity,
  type CartLine,
  type CartLineAvailability,
} from "@/lib/pos/cart";
import { cashChange, type PaymentMethodOption } from "@/lib/pos/sale";

const INITIAL_STATE: SaleActionState = { status: "idle" };

/**
 * POS-2 client flow: cart → review + payment → confirm → receipt.
 *
 * The cart lives only in this session's memory. One idempotency key
 * (crypto.randomUUID) identifies the current checkout attempt: it is generated
 * on entering review, reused on every retry of that attempt (including after
 * stale-price and stock failures), and replaced only by a genuinely new
 * attempt (after success, or when the cashier starts over). The cart is
 * cleared only after a confirmed success; every failure preserves it.
 */
export type PosNotice = {
  tone: "info" | "warning";
  message: string;
  /** Present when the cart came from an AI conversation. */
  returnTo?: string;
};

export function PosClient({
  products,
  paymentMethods,
  initialLines,
  notice,
}: {
  products: readonly ProductSummary[];
  paymentMethods: readonly PaymentMethodOption[];
  /** Phase 4: a reviewed AI proposal handed off for normal POS review. */
  initialLines?: readonly CartLine[];
  notice?: PosNotice;
}) {
  const [lines, setLines] = useState<CartLine[]>(() => [...(initialLines ?? [])]);
  // TC-POS-04: lines whose quantity field currently holds an invalid entry.
  // Review stays closed until every typed field is valid again.
  const [invalidLines, setInvalidLines] = useState<ReadonlySet<string>>(() => new Set());
  const [phase, setPhase] = useState<"cart" | "review">("cart");
  const [paymentMethodId, setPaymentMethodId] = useState<number>(
    paymentMethods[0]?.paymentMethodId ?? 0,
  );
  const [amountReceived, setAmountReceived] = useState("");
  const [providerName, setProviderName] = useState("");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [accountName, setAccountName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  // One idempotency key per checkout attempt: generated on entering the
  // review phase, reused across retries of that attempt, and replaced only
  // when a genuinely new attempt starts (success or "New sale").
  const [checkoutKey, setCheckoutKey] = useState(() => crypto.randomUUID());

  const [state, formAction, isPending] = useActionState(completeSale, INITIAL_STATE);

  const availability: CartLineAvailability = useMemo(
    () => new Map(products.map((product) => [product.productId, product.sellableQuantity])),
    [products],
  );

  const total = cartTotal(lines);
  const canReview = canPreviewCart(lines, availability, invalidLines.size);
  const method = paymentMethods.find((option) => option.paymentMethodId === paymentMethodId);
  const isCash = method?.methodName === "cash";
  const receivedNumber = amountReceived.trim() === "" ? null : Number(amountReceived);
  const receivedValid =
    receivedNumber !== null && Number.isFinite(receivedNumber) && receivedNumber >= 0;

  function startNewAttempt() {
    setCheckoutKey(crypto.randomUUID());
    setAmountReceived("");
    setProviderName("");
    setReferenceNumber("");
    setAccountName("");
    setAccountNumber("");
    setPhase("cart");
  }

  // Receipt shows when the server confirmed the sale and the cashier has not
  // started a new attempt ("New sale" resets phase to cart, hiding it).
  if (phase !== "cart" && state.status === "ok") {
    return (
      <div className="space-y-4">
        <ReceiptView sale={state.sale} paymentMethods={paymentMethods} />
        <button
          type="button"
          onClick={() => {
            setLines([]);
            startNewAttempt();
          }}
          className={buttonClasses("primary", "w-full")}
        >
          New sale
        </button>
      </div>
    );
  }

  const unitCount = lines.reduce((sum, line) => sum + line.quantity, 0);

  return (
    <div>
      <div className="space-y-4">
      {phase === "cart" && notice ? (
        <AlertBanner
          key={notice.message}
          tone={notice.tone === "warning" ? "warning" : "info"}
          message={notice.message}
          action={
            notice.returnTo ? (
              <Link
                href={notice.returnTo}
                className="inline-flex min-h-[44px] items-center text-sm font-semibold text-brand"
              >
                Back to the AI conversation
              </Link>
            ) : null
          }
        />
      ) : null}

      {phase === "cart" ? (
        /* Wave 5B: from `lg` the picker and the cart sit side by side, so the
           cashier no longer scrolls between them. Below `lg` the order is the
           unchanged mobile stack: picker, cart, review. */
        <div className="space-y-4 lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-6 lg:space-y-0">
          <div className="min-w-0">
            <ProductPicker
              products={products}
              onAdd={(product) =>
                setLines((current) =>
                  addToCart(current, {
                    productId: product.productId,
                    productName: product.productName,
                    variant: product.variant,
                    sellingPrice: product.sellingPrice,
                    recordedQuantity: product.sellableQuantity,
                  }),
                )
              }
            />
          </div>

          <div className="min-w-0 space-y-4 lg:sticky lg:top-4">
            <CartPanel
              lines={lines}
              availability={availability}
              onQuantity={(productId, quantity) =>
                setLines((current) => setLineQuantity(current, productId, quantity))
              }
              onRemove={(productId) => {
                setLines((current) => removeFromCart(current, productId));
                setInvalidLines((current) => {
                  const next = new Set(current);
                  next.delete(productId);
                  return next;
                });
              }}
              onInvalidChange={(productId, invalid) =>
                setInvalidLines((current) => {
                  const next = new Set(current);
                  if (invalid) next.add(productId);
                  else next.delete(productId);
                  return next;
                })
              }
            />

            {lines.length > 0 ? (
              <button
                type="button"
                disabled={!canReview}
                onClick={() => setPhase("review")}
                className={buttonClasses("primary", "w-full")}
              >
                Review sale
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <form
          action={formAction}
          className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start lg:gap-6"
        >
          <input type="hidden" name="clientReference" value={checkoutKey} />
          <input
            type="hidden"
            name="lines"
            value={JSON.stringify(
              lines.map((line) => ({
                productId: line.productId,
                quantity: line.quantity,
                unitPrice: line.unitPrice,
              })),
            )}
          />

          <section aria-labelledby="review-heading" className="rounded-xl border border-line bg-surface p-4">
            <h2 id="review-heading" className="text-lg font-semibold leading-6 text-ink">
              Review sale
            </h2>
            <ul className="mt-2 divide-y divide-line">
              {lines.map((line) => (
                <li key={line.productId} className="py-2">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0">
                      <span className="line-clamp-2 break-words text-sm font-medium leading-5 text-ink">
                        {line.productName}
                      </span>
                      <span className="mt-0.5 block text-xs leading-4 text-muted tabular-nums">
                        {line.variant} • {line.quantity} × {formatPeso(line.unitPrice)}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm font-semibold leading-5 text-ink tabular-nums">
                      {formatPeso(line.unitPrice * line.quantity)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
            <dl className="mt-3 divide-y divide-line border-t border-line pt-2">
              <MetricRow label="Units" value={String(lines.reduce((sum, line) => sum + line.quantity, 0))} />
              <MetricRow label="Total due" value={<Money value={total} />} emphasis />
            </dl>
            <p className="mt-2 text-sm leading-relaxed text-body">
              Confirming records this sale exactly as shown: the recorded prices, quantities, and
              total are re-validated when you confirm. If a price or quantity changed, the sale
              will not be recorded and you will review it again.
            </p>
          </section>

          <section aria-labelledby="payment-heading" className="rounded-xl border border-line bg-surface p-4">
            <h2 id="payment-heading" className="text-lg font-semibold leading-6 text-ink">
              Payment
            </h2>

            <label className="mt-3 block text-sm leading-5 text-body">
              Payment method
              <select
                name="paymentMethodId"
                value={paymentMethodId}
                onChange={(event) => setPaymentMethodId(Number(event.target.value))}
                className="mt-1 h-12 w-full rounded-xl border border-line bg-surface px-3 text-base text-ink"
              >
                {paymentMethods.map((option) => (
                  <option key={option.paymentMethodId} value={option.paymentMethodId}>
                    {option.methodName}
                  </option>
                ))}
              </select>
            </label>

            <label className="mt-3 block text-sm leading-5 text-body">
              Amount received
              <input
                name="amountReceived"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                required
                value={amountReceived}
                onChange={(event) => setAmountReceived(event.target.value)}
                className="mt-1 h-12 w-full rounded-xl border border-line bg-surface px-3 text-base text-ink"
              />
              <span className="mt-1 block text-sm leading-5 text-body">
                {isCash
                  ? "For cash, enter the amount the customer handed over."
                  : "For e-wallet, enter the amount charged for the transaction."}
              </span>
            </label>

            <dl className="mt-3 divide-y divide-line border-t border-line pt-2">
              <MetricRow label="Sale total" value={<Money value={total} />} />
              <MetricRow
                label="Amount received"
                value={receivedValid ? <Money value={receivedNumber} /> : "—"}
              />
              <MetricRow
                label="Change due"
                value={isCash && receivedValid ? <Money value={cashChange(receivedNumber, total)} /> : "—"}
                emphasis
              />
            </dl>

            {!isCash ? (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-sm leading-5 text-body">
                  Provider (optional)
                  <input
                    name="providerName"
                    type="text"
                    value={providerName}
                    onChange={(event) => setProviderName(event.target.value)}
                    className="mt-1 h-12 w-full rounded-xl border border-line bg-surface px-3 text-base text-ink"
                  />
                </label>
                <label className="block text-sm leading-5 text-body">
                  Reference number (optional)
                  <input
                    name="referenceNumber"
                    type="text"
                    value={referenceNumber}
                    onChange={(event) => setReferenceNumber(event.target.value)}
                    className="mt-1 h-12 w-full rounded-xl border border-line bg-surface px-3 text-base text-ink"
                  />
                </label>
                <label className="block text-sm leading-5 text-body">
                  Account name (optional)
                  <input
                    name="accountName"
                    type="text"
                    value={accountName}
                    onChange={(event) => setAccountName(event.target.value)}
                    className="mt-1 h-12 w-full rounded-xl border border-line bg-surface px-3 text-base text-ink"
                  />
                </label>
                <label className="block text-sm leading-5 text-body">
                  Account number (optional)
                  <input
                    name="accountNumber"
                    type="text"
                    value={accountNumber}
                    onChange={(event) => setAccountNumber(event.target.value)}
                    className="mt-1 h-12 w-full rounded-xl border border-line bg-surface px-3 text-base text-ink"
                  />
                </label>
              </div>
            ) : null}
          </section>

          {state.status !== "idle" && state.status !== "ok" ? (
            <AlertBanner
              key={state.message}
              tone="error"
              message={state.message}
              focusOnAppear
              className="lg:col-span-2"
            />
          ) : null}
          {state.status === "ok" ? (
            <AlertBanner
              tone="success"
              message="Sale recorded. Showing the receipt."
              dismissible={false}
              className="lg:col-span-2"
            />
          ) : null}

          <div className="flex gap-3 lg:col-span-2">
            <button
              type="button"
              onClick={() => setPhase("cart")}
              disabled={isPending}
              className={buttonClasses("secondary", "flex-1")}
            >
              Back to cart
            </button>
            <button
              type="submit"
              disabled={isPending || !receivedValid}
              className={buttonClasses("primary", "flex-[2]")}
            >
              {isPending ? "Recording…" : `Confirm sale ${formatPeso(total)}`}
            </button>
          </div>
        </form>
      )}
      </div>

      {/*
        Sticky cart summary (Wave 5B, PS-F1/PS-F2). It sits above the bottom
        navigation inside the scrolling column, so it never covers the nav and
        needs no fixed offset. It is a compact summary only: the same `lines`
        array and the same `cartTotal()` produce these figures, so there is no
        second cart state. It also shows an empty cart ("0 units · ₱0", review
        disabled), so the cart state is never a scroll away. Hidden from `lg`,
        where the cart panel is visible beside the picker.
      */}
      {phase === "cart" ? (
        <CartSummaryBar
          unitCount={unitCount}
          total={total}
          canReview={canReview}
          onReview={() => setPhase("review")}
        />
      ) : null}
    </div>
  );
}
