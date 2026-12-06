"use client";

import { useActionState, useMemo, useState } from "react";

import { CartPanel } from "@/components/pos/cart-panel";
import { ProductPicker } from "@/components/pos/product-picker";
import { ReceiptView } from "@/components/pos/receipt-view";
import { completeSale, type SaleActionState } from "@/app/pos/actions";
import { formatPeso, type ProductSummary } from "@/lib/inventory/model";
import {
  addToCart,
  cartTotal,
  isCartEligibleForPreview,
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
export function PosClient({
  products,
  paymentMethods,
}: {
  products: readonly ProductSummary[];
  paymentMethods: readonly PaymentMethodOption[];
}) {
  const [lines, setLines] = useState<CartLine[]>([]);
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
    () => new Map(products.map((product) => [product.productId, product.recordedQuantity])),
    [products],
  );

  const total = cartTotal(lines);
  const eligible = isCartEligibleForPreview(lines, availability);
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
          className="inline-flex min-h-[54px] w-full items-center justify-center rounded-xl bg-brand px-4 text-base font-semibold text-white transition-colors hover:bg-brand-strong"
        >
          New sale
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {phase === "cart" ? (
        <>
          <ProductPicker
            products={products}
            onAdd={(product) =>
              setLines((current) =>
                addToCart(current, {
                  productId: product.productId,
                  productName: product.productName,
                  variant: product.variant,
                  sellingPrice: product.sellingPrice,
                  recordedQuantity: product.recordedQuantity,
                }),
              )
            }
          />

          <CartPanel
            lines={lines}
            availability={availability}
            onQuantity={(productId, quantity) =>
              setLines((current) => setLineQuantity(current, productId, quantity))
            }
            onRemove={(productId) =>
              setLines((current) => removeFromCart(current, productId))
            }
          />

          {lines.length > 0 ? (
            <button
              type="button"
              disabled={!eligible}
              onClick={() => setPhase("review")}
              className="inline-flex min-h-[54px] w-full items-center justify-center rounded-xl bg-brand px-4 text-base font-semibold text-white transition-colors hover:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-50"
            >
              Review sale
            </button>
          ) : null}
        </>
      ) : (
        <form action={formAction} className="space-y-4">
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
            <h2 id="review-heading" className="text-base font-semibold leading-6 text-ink">
              Review sale
            </h2>
            <ul className="mt-2 divide-y divide-line">
              {lines.map((line) => (
                <li key={line.productId} className="flex items-baseline justify-between gap-3 py-2">
                  <span className="min-w-0 text-sm leading-5 text-body">
                    {line.productName} • {line.variant} × {line.quantity} @ {formatPeso(line.unitPrice)}
                  </span>
                  <span className="shrink-0 text-sm font-semibold leading-5 text-ink">
                    {formatPeso(line.unitPrice * line.quantity)}
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex items-baseline justify-between border-t border-line pt-3">
              <p className="text-sm leading-5 text-body">Total due</p>
              <p className="text-lg font-semibold leading-6 text-ink">{formatPeso(total)}</p>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-body">
              Confirming records this sale exactly as shown: the recorded prices, quantities, and
              total are re-validated when you confirm. If a price or quantity changed, the sale
              will not be recorded and you will review it again.
            </p>
          </section>

          <section aria-labelledby="payment-heading" className="rounded-xl border border-line bg-surface p-4">
            <h2 id="payment-heading" className="text-base font-semibold leading-6 text-ink">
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
              <span className="mt-1 block">
                {isCash && receivedValid
                  ? `Change due: ${formatPeso(cashChange(receivedNumber, total))}`
                  : "For e-wallet, enter the amount charged for the transaction."}
              </span>
            </label>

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
            <p role="alert" className="rounded-xl border border-line bg-surface p-4 text-sm leading-relaxed text-danger">
              {state.message}
            </p>
          ) : null}
          {state.status === "ok" ? (
            <p role="status" className="text-sm leading-relaxed text-body">
              Sale recorded. Showing the receipt.
            </p>
          ) : null}

          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setPhase("cart")}
              disabled={isPending}
              className="inline-flex min-h-[54px] flex-1 items-center justify-center rounded-xl border border-brand bg-surface px-4 text-base font-semibold text-brand disabled:opacity-50"
            >
              Back to cart
            </button>
            <button
              type="submit"
              disabled={isPending || !receivedValid}
              className="inline-flex min-h-[54px] flex-[2] items-center justify-center rounded-xl bg-brand px-4 text-base font-semibold text-white transition-colors hover:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isPending ? "Recording…" : `Confirm sale ${formatPeso(total)}`}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
