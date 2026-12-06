"use client";

import Link from "next/link";
import { useActionState } from "react";

import type { ProductActionState } from "@/app/inventory/actions";
import type {
  ProductFormErrors,
  ProductFormValues,
} from "@/lib/inventory/management";

/**
 * M2 product form (create + edit). Seven editable fields only — recorded
 * quantity is never offered (D-8) and no stock-adjustment control exists.
 * Server validation mirrors the RPC's; the database stays authoritative.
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

const FIELD_INPUT: Partial<Record<Field, { inputMode?: "decimal" | "numeric" }>> = {
  sellingPrice: { inputMode: "decimal" },
  cost: { inputMode: "decimal" },
  lowStockLevel: { inputMode: "numeric" },
};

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

export function ProductForm({
  title,
  submitLabel,
  action,
  initial,
  backHref,
  notice,
}: {
  title: string;
  submitLabel: string;
  action: (
    prevState: ProductActionState,
    formData: FormData,
  ) => Promise<ProductActionState>;
  initial: ProductFormValues;
  backHref: string;
  notice?: string;
}) {
  const [state, formAction, isPending] = useActionState(action, {
    status: "idle",
  } satisfies ProductActionState);

  const values = state.values ?? initial;
  const errors: ProductFormErrors = state.errors ?? {};

  return (
    <div className="space-y-4">
      {notice ? (
        <section className="rounded-xl border border-line bg-surface p-4">
          <p className="text-sm leading-relaxed text-body">{notice}</p>
        </section>
      ) : null}

      {state.status !== "idle" && state.message ? (
        <section
          role="alert"
          className="rounded-xl border border-line bg-surface p-4"
        >
          <h2 className="text-base font-semibold leading-6 text-ink">{title}</h2>
          <p className="mt-2 text-sm leading-relaxed text-body">{state.message}</p>
        </section>
      ) : null}

      <form action={formAction} className="space-y-4">
        {(Object.keys(FIELD_LABELS) as Field[]).map((field) => (
          <FieldRow key={field} field={field} values={values} errors={errors} />
        ))}
        <button
          type="submit"
          disabled={isPending}
          className="min-h-[54px] w-full rounded-xl bg-brand px-4 text-base font-semibold text-white disabled:opacity-60"
        >
          {isPending ? "Saving…" : submitLabel}
        </button>
      </form>

      <Link
        href={backHref}
        className="inline-flex min-h-[44px] items-center text-sm font-medium text-brand"
      >
        Back
      </Link>
    </div>
  );
}
