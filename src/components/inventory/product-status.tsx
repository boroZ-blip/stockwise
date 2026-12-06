import { CheckSmallIcon, WarningIcon } from "@/components/figma-icons";

/**
 * I01/I02 stock pill (M2: consumes the server-computed `is_low_stock` flag so
 * Cashier never receives the raw threshold — M2.2 §2.3/§2.5).
 *
 * The comparison is FR-046 / BR-02: at or below the product's own low-stock
 * level, computed in the database. The state is carried by the label as well
 * as the colour so it does not depend on colour perception (WCAG 1.4.1).
 */
export function ProductStatus({ isLowStock }: { isLowStock: boolean }) {
  if (isLowStock) {
    return (
      <span className="inline-flex h-[26px] items-center gap-1 rounded-full bg-warning-soft px-2.5 text-xs font-semibold leading-none text-warning">
        <WarningIcon className="size-3" />
        Low Stock
      </span>
    );
  }

  return (
    <span className="inline-flex h-[26px] items-center gap-1 rounded-full bg-success-soft px-2.5 text-xs font-semibold leading-none text-success">
      <CheckSmallIcon />
      In Stock
    </span>
  );
}
