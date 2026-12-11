import { AlertIcon, CheckSmallIcon, WarningIcon } from "@/components/figma-icons";
import { stockStateLabel, type StockState } from "@/lib/inventory/model";

/**
 * I01/I02 stock pill, three states (Wave 5B).
 *
 * The state comes from `stockStateFor()`, which classifies on the sellable
 * quantity the server already computed: at zero the product is **Out of stock**
 * and can no longer be sold, above zero but at or below the product's own
 * low-stock level it is **Low stock** (FR-046 / BR-02, unchanged), otherwise
 * **In stock**.
 *
 * The label carries the state as text as well as colour, so the pill does not
 * depend on colour perception (WCAG 1.4.1), and the raw threshold is never
 * rendered here — Cashier receives `lowStockLevel: null` and this component does
 * not read it at all.
 */
export function ProductStatus({ state }: { state: StockState }) {
  if (state === "out") {
    return (
      <span className="inline-flex h-[26px] items-center gap-1 rounded-full bg-danger-soft px-2.5 text-xs font-semibold leading-none text-danger">
        <AlertIcon className="size-3" />
        {stockStateLabel(state)}
      </span>
    );
  }

  if (state === "low") {
    return (
      <span className="inline-flex h-[26px] items-center gap-1 rounded-full bg-warning-soft px-2.5 text-xs font-semibold leading-none text-warning">
        <WarningIcon className="size-3" />
        {stockStateLabel(state)}
      </span>
    );
  }

  return (
    <span className="inline-flex h-[26px] items-center gap-1 rounded-full bg-success-soft px-2.5 text-xs font-semibold leading-none text-success">
      <CheckSmallIcon />
      {stockStateLabel(state)}
    </span>
  );
}
