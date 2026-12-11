"use client";

import { startTransition, useActionState, useState, type FormEvent } from "react";

import type { ReceivingActionState } from "@/app/inventory/movements/actions";
import { recordReceived } from "@/app/inventory/movements/actions";
import { PackageIcon } from "@/components/figma-icons";
import { AlertBanner } from "@/components/ui/alert-banner";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { fieldClass } from "@/components/ui/field";
import { useFocusFirstInvalid } from "@/components/ui/invalid-focus";
import type {
  ReceivingFormErrors,
  ReceivingFormValues,
} from "@/lib/inventory/receiving";
import { newReceivingReference } from "@/lib/inventory/receiving";

/**
 * Stock Receiving form (Figma I05 — Stock Movement, `received` type).
 *
 * Fields and their requirement sources: product + quantity (FR-039), date
 * (FR-040), supplier / purchase cost / reference-or-receipt number
 * (FR-041, Owner-only under D2-1 — for other roles the field is not rendered
 * at all, not hidden or disabled). Damaged / missing movements are recorded
 * on the dedicated
 * `?type=damaged|missing` form; adjustment movements go through the count
 * authorization workflow (I08) and are never offered here.
 */

type ProductOption = { productId: string; label: string };

const FIELD_LABELS: Record<keyof ReceivingFormValues, string> = {
  productId: "Product",
  quantity: "Quantity received",
  supplier: "Supplier",
  purchaseCost: "Purchase cost (₱)",
  referenceNumber: "Reference or receipt number",
  receivedDate: "Date received",
};

/** Field order used to focus the first invalid field (SW-UIX-03). */
const FIELD_ORDER: readonly (keyof ReceivingFormValues)[] = [
  "productId",
  "quantity",
  "receivedDate",
  "supplier",
  "purchaseCost",
  "referenceNumber",
];

function FieldRow({
  field,
  values,
  errors,
}: {
  field: keyof ReceivingFormValues;
  values: ReceivingFormValues;
  errors: ReceivingFormErrors;
}) {
  const id = `field-${field}`;
  const error = errors[field];

  if (field === "receivedDate") {
    return (
      <div>
        <label htmlFor={id} className="block text-sm font-medium text-ink">
          {FIELD_LABELS[field]}
        </label>
        <input
          id={id}
          name={field}
          type="date"
          defaultValue={values[field]}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={fieldClass(Boolean(error))}
        />
        {error ? (
          <p id={`${id}-error`} role="alert" className="mt-1 text-sm text-danger">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-ink">
        {FIELD_LABELS[field]}
      </label>
      <input
        id={id}
        name={field}
        defaultValue={values[field]}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        inputMode={
          field === "quantity"
            ? "numeric"
            : field === "purchaseCost"
              ? "decimal"
              : undefined
        }
        className={fieldClass(Boolean(error))}
      />
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1 text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function ReceivingForm({
  products,
  productsError,
  initial,
  showPurchaseCost,
}: {
  products: ProductOption[];
  productsError: boolean;
  initial: ReceivingFormValues;
  /**
   * D2-1: purchase cost is Owner-only. A Manager (or Inventory Staff) does not
   * render the field and submits no cost; the RPC stores NULL and the product's
   * recorded cost is untouched. The server action derives the same flag from
   * the signed-in account, and the RPC rejects a submitted cost with 42501.
   */
  showPurchaseCost: boolean;
}) {
  const [state, formAction, isPending] = useActionState(recordReceived, {
    status: "idle",
  } satisfies ReceivingActionState);

  // One idempotency reference per form instance: generated on mount and
  // submitted unchanged on every retry of this same attempt (RECEIVING-IDEM).
  const [clientReference] = useState(newReceivingReference);

  const values = state.values ?? initial;
  const errors: ReceivingFormErrors = state.errors ?? {};
  useFocusFirstInvalid(state.errors ?? null, FIELD_ORDER);

  /*
   * OBS-05: React resets an uncontrolled form after a server action, and a
   * native reset puts every <select> back on its first option. The inputs keep
   * the submitted values because they carry a defaultValue, but the product
   * select lost the chosen product. A new key remounts the form once per
   * rejected attempt, so every field — including the select — is rebuilt from
   * the values the server handed back.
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
              : "No products exist yet. Add a product before recording received stock."
          }
        />
      ) : (
        <>
          {state.status !== "idle" && state.message ? (
            <AlertBanner tone="error" message={state.message} />
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4">
            <input type="hidden" name="clientReference" value={clientReference} />
            {/* The type is chosen on the page; keep the submitted value unchanged. */}
            <input type="hidden" name="movementType" value="received" />
            <div>
              <label htmlFor="field-productId" className="block text-sm font-medium text-ink">
                {FIELD_LABELS.productId}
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

            <FieldRow field="quantity" values={values} errors={errors} />
            <FieldRow field="receivedDate" values={values} errors={errors} />
            <FieldRow field="supplier" values={values} errors={errors} />
            {showPurchaseCost ? (
              <FieldRow field="purchaseCost" values={values} errors={errors} />
            ) : null}
            <FieldRow field="referenceNumber" values={values} errors={errors} />

            <button type="submit" disabled={isPending} className={buttonClasses("primary", "w-full")}>
              {isPending ? "Recording…" : "Record movement"}
            </button>
          </form>
        </>
      )}
    </div>
  );
}
