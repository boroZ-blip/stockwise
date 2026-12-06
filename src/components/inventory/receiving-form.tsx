"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import type { ReceivingActionState } from "@/app/inventory/movements/actions";
import { recordReceived } from "@/app/inventory/movements/actions";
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
 * (FR-041). Damaged / missing / adjustment types are drawn as disabled
 * type rows with an explicit note: those writes remain pending unresolved
 * M3 decisions (U-2/U-3) and are not offered half-built.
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
          className="mt-1 block w-full min-h-[48px] rounded-xl border border-line bg-surface px-3 text-base text-ink"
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
        className="mt-1 block w-full min-h-[48px] rounded-xl border border-line bg-surface px-3 text-base text-ink"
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
  backHref,
}: {
  products: ProductOption[];
  productsError: boolean;
  initial: ReceivingFormValues;
  backHref: string;
}) {
  const [state, formAction, isPending] = useActionState(recordReceived, {
    status: "idle",
  } satisfies ReceivingActionState);

  // One idempotency reference per form instance: generated on mount and
  // submitted unchanged on every retry of this same attempt (RECEIVING-IDEM).
  const [clientReference] = useState(newReceivingReference);

  const values = state.values ?? initial;
  const errors: ReceivingFormErrors = state.errors ?? {};

  return (
    <div className="space-y-4">
      <fieldset className="rounded-xl border border-line bg-surface p-4">
        <legend className="px-1 text-sm font-medium text-ink">Movement type</legend>
        <div className="mt-1 space-y-2">
          <label className="flex items-center gap-2 text-base font-medium text-ink">
            <input type="radio" name="movementType" value="received" defaultChecked />
            Received
          </label>
          <label className="flex items-center gap-2 text-base text-body opacity-60">
            <input type="radio" name="movementType" value="damaged" disabled />
            Damaged — not yet available
          </label>
          <label className="flex items-center gap-2 text-base text-body opacity-60">
            <input type="radio" name="movementType" value="missing" disabled />
            Missing — not yet available
          </label>
          <label className="flex items-center gap-2 text-base text-body opacity-60">
            <input type="radio" name="movementType" value="adjustment" disabled />
            Adjustment — not yet available
          </label>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-body">
          Only received stock can be recorded right now. Damaged, missing, and
          adjustment movements need approval workflows that are not part of this release.
        </p>
      </fieldset>

      {productsError || products.length === 0 ? (
        <section className="rounded-xl border border-line bg-surface p-4">
          <h2 className="text-base font-semibold leading-6 text-ink">No products available</h2>
          <p className="mt-2 text-sm leading-relaxed text-body">
            {productsError
              ? "The product list could not be loaded. Check the connection and try again."
              : "No products exist yet. Add a product before recording received stock."}
          </p>
        </section>
      ) : (
        <>
          {state.status !== "idle" && state.message ? (
            <section role="alert" className="rounded-xl border border-line bg-surface p-4">
              <h2 className="text-base font-semibold leading-6 text-ink">Record stock</h2>
              <p className="mt-2 text-sm leading-relaxed text-body">{state.message}</p>
            </section>
          ) : null}

          <form action={formAction} className="space-y-4">
            <input type="hidden" name="clientReference" value={clientReference} />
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
                className="mt-1 block w-full min-h-[48px] rounded-xl border border-line bg-surface px-3 text-base text-ink"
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
            <FieldRow field="purchaseCost" values={values} errors={errors} />
            <FieldRow field="referenceNumber" values={values} errors={errors} />

            <button
              type="submit"
              disabled={isPending}
              className="min-h-[54px] w-full rounded-xl bg-brand px-4 text-base font-semibold text-white disabled:opacity-60"
            >
              {isPending ? "Recording…" : "Record movement"}
            </button>
          </form>
        </>
      )}

      <Link
        href={backHref}
        className="inline-flex min-h-[44px] items-center text-sm font-medium text-brand"
      >
        Back
      </Link>
    </div>
  );
}
