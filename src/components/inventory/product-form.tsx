"use client";

import { useActionState } from "react";

import type { ProductActionState } from "@/app/inventory/actions";
import { AlertBanner } from "@/components/ui/alert-banner";
import { buttonClasses } from "@/components/ui/button";
import { fieldClass } from "@/components/ui/field";
import { FieldGroup } from "@/components/ui/field-group";
import { useFocusFirstInvalid } from "@/components/ui/invalid-focus";
import type {
  ProductFormErrors,
  ProductFormValues,
} from "@/lib/inventory/management";

/**
 * M2 product form (create + edit). Seven editable fields only — recorded
 * quantity is never offered (D-8) and no stock-adjustment control exists.
 * Server validation mirrors the RPC's; the database stays authoritative.
 *
 * SW-UIX-29 groups the fields the way the decisions behind them group: identity
 * ("Product"), money ("Pricing") and the low-stock rule ("Stock rule"). Every
 * field keeps its name, its label and its validation, the submission is
 * unchanged and there is still one primary action.
 */

type Field = keyof ProductFormValues;

const FIELD_LABELS: Record<Field, string> = {
  productName: "Product name",
  brandName: "Brand",
  variant: "Variant",
  sellingPrice: "Selling price (₱)",
  cost: "Cost (₱)",
  lowStockLevel: "Low-stock level",
  supplier: "Supplier",
};

/**
 * Field order used to focus the first invalid field (SW-UIX-03). It follows the
 * rendered order of the three groups.
 */
const FIELD_ORDER: readonly Field[] = [
  "productName",
  "brandName",
  "variant",
  "supplier",
  "sellingPrice",
  "cost",
  "lowStockLevel",
];

const FIELD_INPUT: Partial<Record<Field, { inputMode?: "decimal" | "numeric" }>> = {
  sellingPrice: { inputMode: "decimal" },
  cost: { inputMode: "decimal" },
  lowStockLevel: { inputMode: "numeric" },
};

/** The three groups, in the order the form renders them. */
const GROUPS: { id: string; heading: string; description: string; fields: readonly Field[] }[] = [
  {
    id: "product-group",
    heading: "Product",
    description: "What the item is and who supplies it.",
    fields: ["productName", "brandName", "variant", "supplier"],
  },
  {
    id: "pricing-group",
    heading: "Pricing",
    description: "What it sells for and what it cost to buy.",
    fields: ["sellingPrice", "cost"],
  },
  {
    id: "stock-rule-group",
    heading: "Stock rule",
    description: "When the product should be flagged as low stock.",
    fields: ["lowStockLevel"],
  },
];

function FieldRow({
  field,
  values,
  errors,
}: {
  field: Field;
  values: ProductFormValues;
  errors: ProductFormErrors;
}) {
  const id = `field-${field}`;
  const error = errors[field];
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
        inputMode={FIELD_INPUT[field]?.inputMode}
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

export function ProductForm({
  title,
  submitLabel,
  action,
  initial,
  notice,
  showCost,
}: {
  title: string;
  submitLabel: string;
  action: (
    prevState: ProductActionState,
    formData: FormData,
  ) => Promise<ProductActionState>;
  initial: ProductFormValues;
  notice?: string;
  /**
   * D2-1: the cost field is Owner-only. A Manager omits the field entirely and
   * the `update_product` RPC preserves the recorded cost, so nothing is cleared
   */
  showCost: boolean;
}) {
  const [state, formAction, isPending] = useActionState(action, {
    status: "idle",
  } satisfies ProductActionState);

  const values = state.values ?? initial;
  const errors: ProductFormErrors = state.errors ?? {};
  useFocusFirstInvalid(state.errors ?? null, FIELD_ORDER);

  return (
    <div className="space-y-4">
      {notice ? (
        <section className="rounded-xl border border-line bg-surface p-4">
          <p className="text-sm leading-relaxed text-body">{notice}</p>
        </section>
      ) : null}

      {state.status !== "idle" && state.message ? (
        <AlertBanner
          key={state.message}
          tone="error"
          message={state.message}
          // With a field error, focus goes to the field; without one, the
          // banner is the only place the message appears (Wave 4).
          focusOnAppear={Object.keys(errors).length === 0}
        />
      ) : null}

      <form action={formAction} aria-label={title} className="space-y-4">
        {GROUPS.map((group) => {
          const fields = group.fields.filter((field) => field !== "cost" || showCost);
          if (fields.length === 0) return null;
          return (
            <FieldGroup
              key={group.id}
              id={group.id}
              heading={group.heading}
              description={group.description}
            >
              <div className="space-y-3">
                {fields.map((field) => (
                  <FieldRow key={field} field={field} values={values} errors={errors} />
                ))}
              </div>
            </FieldGroup>
          );
        })}

        <button type="submit" disabled={isPending} className={buttonClasses("primary", "w-full")}>
          {isPending ? "Saving…" : submitLabel}
        </button>
      </form>
    </div>
  );
}
