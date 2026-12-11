import { stockLevelBar, stockStateLabel, type StockState } from "@/lib/inventory/model";

const TONES: Record<StockState, string> = {
  out: "bg-danger",
  low: "bg-warning",
  in: "bg-success",
};

/**
 * Compact stock-level bar for one product (Wave 5B).
 *
 * The fill is the sellable quantity and the notch is the product's low-stock
 * threshold, both on the same internal scale (see `stockLevelBar()`). It is a
 * proportion, not a percentage of capacity: products do not record a capacity,
 * so no percentage is printed and the accessible label states the two real
 * numbers instead.
 *
 * When the threshold is not in this role's projection (`null` for Cashier) the
 * component renders nothing rather than a bar with an invented reference: a
 * notch would leak the level the database withheld.
 */
export function StockLevelBar({
  sellableQuantity,
  lowStockLevel,
  state,
  className = "",
}: {
  sellableQuantity: number;
  lowStockLevel: number | null;
  state: StockState;
  className?: string;
}) {
  const geometry = stockLevelBar({ sellableQuantity, lowStockLevel });
  if (geometry === null) return null;

  const label = `${stockStateLabel(state)}: ${sellableQuantity} sellable, low-stock level ${lowStockLevel}`;

  return (
    <div
      role="img"
      aria-label={label}
      className={`relative h-2 w-full overflow-hidden rounded-full bg-chip ${className}`.trim()}
    >
      <span
        className={`absolute inset-y-0 left-0 rounded-full ${TONES[state]}`}
        style={{ width: `${Math.round(geometry.fillRatio * 100)}%` }}
      />
      {/* The threshold notch is a line, not a fill, so the fill stays the measure. */}
      <span
        aria-hidden="true"
        className="absolute inset-y-0 w-[2px] bg-ink/45"
        style={{ left: `calc(${Math.round(geometry.thresholdRatio * 100)}% - 1px)` }}
      />
    </div>
  );
}
