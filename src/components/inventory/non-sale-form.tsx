"use client";

import { startTransition, useActionState, useState, type FormEvent } from "react";

import type { NonSaleActionState } from "@/app/inventory/movements/actions";
import { recordNonSale } from "@/app/inventory/movements/actions";
import { PackageIcon } from "@/components/figma-icons";
import { AlertBanner } from "@/components/ui/alert-banner";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { fieldClass } from "@/components/ui/field";
import { useFocusFirstInvalid } from "@/components/ui/invalid-focus";
import type { NonSaleFormErrors, NonSaleFormValues } from "@/lib/inventory/non-sale";
import { newNonSaleReference } from "@/lib/inventory/non-sale";

/**
 * Damaged / missing stock movement form (Figma I05, `damaged` / `missing`
 * types; FR-036, FR-037).
 *
 * Fields: product, type, quantity (absolute magnitude; the RPC stores the
 * signed delta), optional reason (D2). Adjustment movements are not offered
 * here — they go through the count authorization workflow (I08).
 */

type ProductOption = { productId: string; label: string };

/** Field order used to focus the first invalid field (SW-UIX-03). */
const FIELD_ORDER = ["movementType", "productId", "quantity", "reason"] as const;

export function NonSaleForm({
  products,
  productsError,
  initial,
}: {
  products: ProductOption[];
  productsError: boolean;
  initial: NonSaleFormValues;
}) {
  const [state, formAction, isPending] = useActionState(recordNonSale, {
    status: "idle",
  } satisfies NonSaleActionState);

  // One idempotency reference per form instance, stable across retries.
  const [clientReference] = useState(newNonSaleReference);

  const values = state.values ?? initial;
  const errors: NonSaleFormErrors = state.errors ?? {};
  useFocusFirstInvalid(state.errors ?? null, FIELD_ORDER);

  /*
   * OBS-05: after a rejected submission React resets the form, which puts the
   * product <select> back on its placeholder. Remounting once per rejected
   * attempt rebuilds every field from the values the server returned, so the
   * chosen product stays visible for correction.
   */
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }

  return (
    <div className="space-y-4">
      {productsError || products.length === 0 ? (
        <EmptyState
          icon={PackageIcon}
          title="No products available"
          description={
            productsError
              ? "The product list could not be loaded. Check the connection and try again."
              : "No products exist yet. Add a product before recording stock movements."
          }
        />
      ) : (
        <>
          {state.status !== "idle" && state.message ? (
            <AlertBanner tone="error" message={state.message} />
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4">
            <input type="hidden" name="clientReference" value={clientReference} />

            <div>
              <p id="loss-type-label" className="text-sm font-medium text-ink">
                Loss type
              </p>
              <div
                role="radiogroup"
                aria-labelledby="loss-type-label"
                className="mt-2 grid grid-cols-2 gap-2"
              >
                <label className="flex min-h-[44px] items-center gap-2 rounded-xl border border-line bg-surface px-3 text-base font-medium text-ink">
                  <input
                    id="field-movementType"
                    type="radio"
                    name="movementType"
                    value="damaged"
                    defaultChecked={values.movementType !== "missing"}
                  />
                  Damaged
                </label>
                <label className="flex min-h-[44px] items-center gap-2 rounded-xl border border-line bg-surface px-3 text-base font-medium text-ink">
                  <input
                    type="radio"
                    name="movementType"
                    value="missing"
                    defaultChecked={values.movementType === "missing"}
                  />
                  Missing
                </label>
              </div>
              {errors.movementType ? (
                <p role="alert" className="mt-1 text-sm text-danger">
                  {errors.movementType}
                </p>
              ) : null}
              <p className="mt-2 text-xs leading-4 text-muted">
                Recorded quantity decreases immediately and cannot go below zero.
              </p>
            </div>
            <div>
              <label htmlFor="field-productId" className="block text-sm font-medium text-ink">
                Product
              </label>
              <select
                id="field-productId"
                name="productId"
                defaultValue={values.productId}
                aria-invalid={errors.productId ? true : undefined}
                aria-describedby={errors.productId ? "field-productId-error" : undefined}
                className={fieldClass(Boolean(errors.productId))}
              >
                <option value="">Select a product</option>
                {products.map((product) => (
                  <option key={product.productId} value={product.productId}>
                    {product.label}
                  </option>
                ))}
              </select>
              {errors.productId ? (
                <p id="field-productId-error" role="alert" className="mt-1 text-sm text-danger">
                  {errors.productId}
                </p>
              ) : null}
            </div>

            <div>
              <label htmlFor="field-quantity" className="block text-sm font-medium text-ink">
                Quantity
              </label>
              <input
                id="field-quantity"
                name="quantity"
                defaultValue={values.quantity}
                inputMode="numeric"
                aria-invalid={errors.quantity ? true : undefined}
                aria-describedby={errors.quantity ? "field-quantity-error" : undefined}
                className={fieldClass(Boolean(errors.quantity))}
              />
              {errors.quantity ? (
                <p id="field-quantity-error" role="alert" className="mt-1 text-sm text-danger">
                  {errors.quantity}
                </p>
              ) : null}
            </div>

            <div>
              <label htmlFor="field-reason" className="block text-sm font-medium text-ink">
                Reason (optional)
              </label>
              <input
                id="field-reason"
                name="reason"
                defaultValue={values.reason}
                aria-invalid={errors.reason ? true : undefined}
                aria-describedby={errors.reason ? "field-reason-error" : undefined}
                className={fieldClass(Boolean(errors.reason))}
              />
              {errors.reason ? (
                <p id="field-reason-error" role="alert" className="mt-1 text-sm text-danger">
                  {errors.reason}
                </p>
              ) : null}
            </div>

            <button type="submit" disabled={isPending} className={buttonClasses("primary", "w-full")}>
              {isPending ? "Recording…" : "Record movement"}
            </button>
          </form>
        </>
      )}
    </div>
  );
}
