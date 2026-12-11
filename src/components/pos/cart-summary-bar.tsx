import { buttonClasses } from "@/components/ui/button";
import { formatPeso } from "@/lib/inventory/model";

/**
 * Compact cart summary for the picker (Wave 5B, PS-F1).
 *
 * Presentation only: the item count and the total arrive from the caller, which
 * computes them from the same `lines` array the cart panel renders. There is no
 * second cart state and no total is recalculated here, so the bar and the cart
 * can never disagree.
 *
 * The bar is positioned by the caller (`sticky bottom-0`, hidden from `lg`) and
 * is rendered for an empty cart too, so the cart state is visible while the
 * cashier browses products. The figures sit in a polite live region, so a screen
 * reader hears the new count and total after an add, and `Review` is the same
 * action as the button below the cart (disabled while there is nothing to
 * review).
 */
export function CartSummaryBar({
  unitCount,
  total,
  canReview,
  onReview,
}: {
  unitCount: number;
  total: number;
  canReview: boolean;
  onReview: () => void;
}) {
  return (
    <div className="sticky bottom-0 z-10 -mx-4 mt-5 border-t border-line bg-surface px-4 py-3 lg:hidden">
      <div className="flex items-center justify-between gap-3">
        <p aria-live="polite" className="min-w-0 text-sm leading-5 text-body">
          <span className="font-semibold text-ink tabular-nums">
            {unitCount} {unitCount === 1 ? "unit" : "units"}
          </span>{" "}
          •{" "}
          <span className="font-semibold text-ink tabular-nums">{formatPeso(total)}</span>
        </p>
        <button
          type="button"
          disabled={!canReview}
          onClick={onReview}
          className={buttonClasses("primary", "shrink-0 px-5 text-sm", "compact")}
        >
          Review
        </button>
      </div>
    </div>
  );
}
