/**
 * Phase 3.1 quarantine release model.
 * Pure helpers shared by the page and tests. Release itself goes through the
 * existing `release_quarantine` RPC (Owner/Manager only); there is no second
 * inventory-write path here.
 *
 * The RPC releases one whole return line (restock moves it to sellable with
 * no movement, writeoff writes it off with a negative movement). A partial
 * quantity cannot be selected without a new RPC contract, so the screen
 * shows the line quantity and requires explicit confirmation of that exact
 * quantity.
 */

export type QuarantineLine = {
  returnLineId: string;
  returnRefundId: string;
  productId: string;
  productName: string;
  productVariant: string | null;
  productOnHand: number;
  productQuarantined: number;
  quantity: number;
  saleId: string | null;
  returnedAt: string | null;
};

function finite(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function id(value: unknown): string | null {
  if (typeof value === "number" || typeof value === "string") return String(value);
  return null;
}

/** Fail-closed parse of one `list_quarantined_lines()` row. */
export function parseQuarantineLine(value: unknown): QuarantineLine | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const returnLineId = id(row.return_line_id);
  const productId = id(row.product_id);
  const quantity = finite(row.quantity);
  const onHand = finite(row.product_recorded_quantity);
  const quarantined = finite(row.product_quarantined_quantity);
  if (!returnLineId || !productId || quantity === null || onHand === null || quarantined === null) return null;
  if (quantity <= 0) return null;
  if (typeof row.product_name !== "string" || row.product_name.trim() === "") return null;
  return {
    returnLineId,
    returnRefundId: id(row.return_refund_id) ?? "",
    productId,
    productName: row.product_name,
    productVariant: typeof row.product_variant === "string" ? row.product_variant : null,
    productOnHand: onHand,
    productQuarantined: quarantined,
    quantity,
    saleId: id(row.sale_id),
    returnedAt: typeof row.returned_at === "string" ? row.returned_at : null,
  };
}

/** Parse the RPC array fail-closed (null when any row is unreadable). */
export function parseQuarantineLines(value: unknown): QuarantineLine[] | null {
  if (!Array.isArray(value)) return null;
  const lines: QuarantineLine[] = [];
  for (const row of value) {
    const line = parseQuarantineLine(row);
    if (!line) return null;
    lines.push(line);
  }
  return lines;
}
