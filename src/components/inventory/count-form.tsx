"use client";

import { useActionState, useState } from "react";

import type { CountActionState } from "@/app/inventory/count/actions";
import { recordCount } from "@/app/inventory/count/actions";
import { PackageIcon } from "@/components/figma-icons";
import { ProductRow, ProductRowIdentity } from "@/components/inventory/product-row";
import { AlertBanner } from "@/components/ui/alert-banner";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { fieldClass } from "@/components/ui/field";
import { FieldGroup } from "@/components/ui/field-group";
import { useFocusFirstInvalid } from "@/components/ui/invalid-focus";
import { newCountReference } from "@/lib/inventory/count";
import { formatQuantity, productSubtitle } from "@/lib/inventory/model";
import type { ProductSummary } from "@/lib/inventory/model";

/** Field order used to focus the first invalid field (SW-UIX-03). */
const FIELD_ORDER = ["countDate"] as const;

/**
 * Inventory Count form (Figma I06; FR-033).
 *
 * Every product is listed with the recorded quantity and a counted-quantity
 * input. Blank rows are skipped; the server validates that at least one row
 * is counted. One session covers all selected products (D5). Quantities are
 * never written directly — discrepancies go through the adjustment
 * authorization workflow (I08).
 */

export function CountForm({
  products,
  productsError,
  initialDate,
}: {
  products: ProductSummary[];
  productsError: boolean;
  initialDate: string;
}) {
  const [state, formAction, isPending] = useActionState(recordCount, {
    status: "idle",
  } satisfies CountActionState);

  // One idempotency reference per form instance, stable across retries.
  const [clientReference] = useState(newCountReference);

  const errors = state.errors ?? null;
  useFocusFirstInvalid(errors, FIELD_ORDER);

  return (
    <div className="space-y-4">
      {productsError || products.length === 0 ? (
        <EmptyState
          icon={PackageIcon}
          title="No products available"
          description={
            productsError
              ? "The product list could not be loaded. Check the connection and try again."
              : "No products exist yet. Add a product before recording a count."
          }
        />
      ) : (
        <>
          {state.status !== "idle" && state.message ? (
            <AlertBanner tone="error" message={state.message} />
          ) : null}

          <form action={formAction} className="space-y-4">
            <input type="hidden" name="clientReference" value={clientReference} />
            <div>
              <label htmlFor="field-countDate" className="block text-sm font-medium text-ink">
                Count date
              </label>
              <input
                id="field-countDate"
                name="countDate"
                type="date"
                defaultValue={initialDate}
                aria-invalid={state.errors?.countDate ? true : undefined}
                aria-describedby={state.errors?.countDate ? "field-countDate-error" : undefined}
                className={fieldClass(Boolean(state.errors?.countDate))}
              />
              {state.errors?.countDate ? (
                <p id="field-countDate-error" role="alert" className="mt-1 text-sm text-danger">
                  {state.errors.countDate}
                </p>
              ) : null}
            </div>

            {state.errors?.lines ? (
              <p role="alert" className="text-sm text-danger">
                {state.errors.lines}
              </p>
            ) : null}

            <FieldGroup
              id="count-lines"
              heading="Counted quantities"
              description="Leave blank to skip a product."
            >
              <div className="divide-y divide-line">
                {products.map((product) => (
                  <div key={product.productId} className="min-w-0 py-3">
                    <ProductRow
                      trailing={
                        <input
                          id={`counted-${product.productId}`}
                          name={`counted_${product.productId}`}
                          inputMode="numeric"
                          placeholder="Counted"
                          aria-label={`Counted quantity for ${product.productName}`}
                          className="min-h-[48px] w-24 rounded-xl border border-line bg-surface px-3 text-base text-ink tabular-nums"
                        />
                      }
                    >
                      <ProductRowIdentity name={product.productName} subtitle={productSubtitle(product)}>
                        {/* The recorded figure stays on its own line: the subtitle
                            truncates, and this is the number the count is checked
                            against. */}
                        <p className="mt-0.5 text-sm leading-5 text-body">
                          Recorded {formatQuantity(product.recordedQuantity)}
                        </p>
                      </ProductRowIdentity>
                    </ProductRow>
                  </div>
                ))}
              </div>
            </FieldGroup>

            <button type="submit" disabled={isPending} className={buttonClasses("primary", "w-full")}>
              {isPending ? "Recording…" : "Record count"}
            </button>
            <p className="text-sm leading-relaxed text-body">
              The system snapshots each product right now. Discrepancies are
              reconciled through the adjustment authorization step afterward.
            </p>
          </form>
        </>
      )}
    </div>
  );
}
