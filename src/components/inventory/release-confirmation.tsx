"use client";

import type { RefObject } from "react";

import { Select } from "@/components/ui/select";
import { formatQuantity } from "@/lib/inventory/model";
import { plural } from "@/lib/plural";
import type { QuarantineLine } from "@/lib/reversals/quarantine";

/**
 * Inline confirmation for a quarantine release (SW-UIX-38).
 *
 * It replaces the native `window.confirm()`: the panel names the product, the
 * exact quantity and the consequence, stays inside its own row, and offers
 * Cancel and Release as separate controls. Opening or cancelling the panel
 * submits nothing — only the Release button is a submit.
 *
 * It is presentational on purpose: the screen owns the selected line, the
 * idempotency key and the focus return, so this file only draws the panel and
 * can be rendered (and checked) without a browser.
 */
export function ReleaseConfirmation({
  line,
  panelRef,
  clientReference,
  formAction,
  pending,
  onCancel,
}: {
  line: QuarantineLine;
  panelRef: RefObject<HTMLDivElement | null>;
  clientReference: string;
  formAction: (formData: FormData) => void;
  pending: boolean;
  onCancel: () => void;
}) {
  const titleId = `release-title-${line.returnLineId}`;

  return (
    <div
      ref={panelRef}
      tabIndex={-1}
      role="group"
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !pending) {
          event.stopPropagation();
          onCancel();
        }
      }}
      // SW-UIX-32: the panel opens with a 180 ms reveal and its controls fade
      // in; both are zeroed under reduced motion by the global rule.
      className="sw-reveal mt-3 rounded-xl border border-brand bg-brand-soft p-3"
    >
      <p id={titleId} className="text-sm font-semibold leading-5 text-ink">
        Release quarantined stock
      </p>

      <dl className="mt-2 divide-y divide-line/60 text-sm leading-5">
        <div className="flex items-baseline justify-between gap-3 py-1">
          <dt className="text-body">Product</dt>
          <dd className="min-w-0 text-right font-medium text-ink">
            {line.productName}
            {line.productVariant ? ` — ${line.productVariant}` : ""}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 py-1">
          <dt className="text-body">Quantity</dt>
          <dd className="shrink-0 text-right font-medium text-ink tabular-nums">
            {formatQuantity(line.quantity)} {plural(line.quantity, "unit")}
          </dd>
        </div>
      </dl>

      <form action={formAction} className="mt-3 space-y-3">
        <input type="hidden" name="returnLineId" value={line.returnLineId} />
        <input type="hidden" name="clientReference" value={clientReference} />
        <Select label="Disposition" name="disposition" required>
          <option value="restock">Restock to sellable</option>
          <option value="writeoff">Write off (remove from on-hand)</option>
        </Select>
        <p className="text-sm leading-5 text-body">
          Restocking keeps the on-hand total and returns the quantity to sellable stock. Writing
          off removes it from on-hand. This cannot be undone.
        </p>
        <div className="sw-fade-in flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={pending}
            className="min-h-[44px] flex-1 rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-ink disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={pending}
            className="min-h-[44px] flex-[2] rounded-xl border border-brand bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50"
          >
            {pending ? "Releasing…" : `Release ${formatQuantity(line.quantity)}`}
          </button>
        </div>
      </form>
    </div>
  );
}
