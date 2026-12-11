import type { MovementType, StockMovement } from "@/lib/inventory/movements";

/**
 * Presentation helpers for stock movement history (SW-UIX-12).
 *
 * Pure functions only: no query, no permission and no sign convention is
 * changed. The stored `movementType` and `quantity` are shown as recorded.
 */

/** Human label for a stored movement type. */
export const MOVEMENT_TYPE_LABEL: Record<MovementType, string> = {
  received: "Received",
  damaged: "Damaged",
  missing: "Missing",
  adjustment: "Adjustment",
  sale: "Sale",
  return: "Return",
  quarantine: "Quarantined",
  quarantine_writeoff: "Written off",
  cancellation: "Cancellation",
  correction: "Correction",
};

/**
 * Approved tints from `globals.css`, used to separate the types at a glance:
 * success for stock in, warning for stock lost, brand tint for a sale,
 * neutral for an adjustment, info tint for the reversal family.
 */
export const MOVEMENT_TYPE_TONE: Record<MovementType, string> = {
  received: "bg-success-soft text-success",
  damaged: "bg-warning-soft text-warning",
  missing: "bg-warning-soft text-warning",
  adjustment: "bg-chip text-body",
  sale: "bg-brand-soft text-brand",
  return: "bg-info-soft text-info",
  quarantine: "bg-info-soft text-info",
  quarantine_writeoff: "bg-info-soft text-info",
  cancellation: "bg-info-soft text-info",
  correction: "bg-info-soft text-info",
};

export type MovementFilter = "all" | "sale" | "received" | "damaged" | "adjustment";

/** The filter chips drawn above the list, in reading order. */
export const MOVEMENT_FILTERS: readonly { id: MovementFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "sale", label: "Sales" },
  { id: "received", label: "Received" },
  { id: "damaged", label: "Damaged" },
  { id: "adjustment", label: "Adjustments" },
];

const FILTER_TYPES: Record<Exclude<MovementFilter, "all">, readonly MovementType[]> = {
  sale: ["sale"],
  received: ["received"],
  damaged: ["damaged", "missing"],
  adjustment: ["adjustment"],
};

/**
 * Client-side filter over the already-loaded page of movements. A type with no
 * chip stays visible under "All", so no record is hidden from the unfiltered
 * list.
 */
export function filterMovements(
  movements: readonly StockMovement[],
  filter: MovementFilter,
): StockMovement[] {
  if (filter === "all") return [...movements];
  const types = FILTER_TYPES[filter];
  return movements.filter((movement) => types.includes(movement.movementType));
}

