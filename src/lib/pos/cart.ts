/**
 * POS cart logic (POS-1, read-only preview).
 *
 * Pure functions with no Supabase, React, or DOM access, so the cart rules are
 * unit-testable directly. This module is the *only* cart logic in the app: the
 * client UI holds lines in memory for one session and nothing is persisted or
 * written anywhere (POS-1 scope — sale recording is a later milestone, POS-2).
 *
 * Rules from the approved requirements and the POS-1 assessment:
 *  - FR-049/050/051: select a product, enter and change its quantity.
 *  - FR-053: the total is computed from the *recorded* selling prices.
 *  - Price snapshot: the unit selling price is captured when a product is
 *    added (ERD G-11/G-12 capture-at-sale-time, applied here at add time), so
 *    a later change to the displayed price never silently reprices a line.
 *  - Duplicate selections update the existing line (no accidental duplicates).
 *  - FR-056/057 + BR-04: requested quantity is compared with the recorded
 *    available quantity; exceeding it blocks preview/review eligibility here.
 *    This is client-side preview validation only — it never guarantees stock
 *    at eventual sale confirmation (the future sale RPC must re-check).
 * No discounts, tax, fees, or rounding policy exist in any approved source,
 * so none is applied; monetary precision follows the existing `formatPeso`
 * convention (centavos, whole-peso display when exact).
 */

export type CartProductInput = {
  productId: string;
  productName: string;
  variant: string;
  /** Recorded selling price; null means no price is recorded for the product. */
  sellingPrice: number | null;
  recordedQuantity: number;
};

export type CartLine = {
  productId: string;
  productName: string;
  variant: string;
  /** Unit selling price captured when the product was added. */
  unitPrice: number;
  quantity: number;
};

export type CartLineAvailability = ReadonlyMap<string, number>;

/**
 * Stepper bounds for one cart line (Wave 5B, PS-F3).
 *
 * `decrease` never reaches zero or a negative quantity, `increase` stops at the
 * recorded sellable quantity, and an unknown availability disables the increase
 * rather than guessing. The rules live here, next to the cart rules they follow,
 * so the buttons and the quantity field share one definition.
 */
export function quantityLimits(
  quantity: number,
  available: number | undefined,
): { canDecrease: boolean; canIncrease: boolean; atMaximum: boolean } {
  const canDecrease = Number.isInteger(quantity) && quantity > 1;
  const known = available !== undefined && Number.isFinite(available);
  const canIncrease = known && quantity < (available as number);
  return { canDecrease, canIncrease, atMaximum: known && quantity >= (available as number) };
}

/** A quantity is valid only as a positive whole number (FR-050/051 + BR-04). */
export function isValidCartQuantity(value: unknown): boolean {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

/** Parse raw input into a cart quantity, or null when it is not valid. */
export function parseCartQuantity(value: unknown): number | null {
  if (typeof value === "number") return isValidCartQuantity(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return isValidCartQuantity(parsed) ? parsed : null;
  }
  return null;
}

export function emptyCart(): CartLine[] {
  return [];
}

/**
 * Add a product to the cart (default quantity 1). The unit price and product
 * display fields are captured from the product at add time. Adding the same
 * product again increases the existing line's quantity without creating a
 * duplicate line or repricing it. A product with no recorded price, or an
 * invalid quantity, leaves the cart unchanged.
 */
export function addToCart(
  lines: readonly CartLine[],
  product: CartProductInput,
  quantity = 1,
): CartLine[] {
  if (!isValidCartQuantity(quantity)) return [...lines];
  if (product.sellingPrice === null || !Number.isFinite(product.sellingPrice)) {
    return [...lines];
  }

  const existing = lines.find((line) => line.productId === product.productId);
  if (existing) {
    return lines.map((line) =>
      line.productId === product.productId
        ? { ...line, quantity: line.quantity + quantity }
        : line,
    );
  }

  return [
    ...lines,
    {
      productId: product.productId,
      productName: product.productName,
      variant: product.variant,
      unitPrice: product.sellingPrice,
      quantity,
    },
  ];
}

/** Set a line's quantity. An invalid quantity leaves the cart unchanged. */
export function setLineQuantity(
  lines: readonly CartLine[],
  productId: string,
  quantity: number,
): CartLine[] {
  if (!isValidCartQuantity(quantity)) return [...lines];
  return lines.map((line) =>
    line.productId === productId ? { ...line, quantity } : line,
  );
}

export function removeFromCart(
  lines: readonly CartLine[],
  productId: string,
): CartLine[] {
  return lines.filter((line) => line.productId !== productId);
}

/** Line total: captured unit price × quantity (FR-053). */
export function lineTotal(line: CartLine): number {
  return line.unitPrice * line.quantity;
}

/** Grand total of all lines (FR-053). An empty cart totals 0. */
export function cartTotal(lines: readonly CartLine[]): number {
  return lines.reduce((sum, line) => sum + lineTotal(line), 0);
}

/**
 * Lines whose requested quantity exceeds the recorded available quantity
 * (FR-056/057). `availability` maps product id → recorded quantity as the
 * picker currently has it; a line whose product is missing from the map is
 * treated as unavailable (quantity exceeds zero availability).
 */
export function findInsufficientLines(
  lines: readonly CartLine[],
  availability: CartLineAvailability,
): CartLine[] {
  return lines.filter((line) => {
    const available = availability.get(line.productId);
    return available === undefined || line.quantity > available;
  });
}

export function hasInsufficientStock(
  lines: readonly CartLine[],
  availability: CartLineAvailability,
): boolean {
  return findInsufficientLines(lines, availability).length > 0;
}

/**
 * Preview/review eligibility (FR-057 preview analogue): the cart is eligible
 * only when it has at least one line, every quantity is a positive integer,
 * and no line exceeds available stock. Eligibility is advisory only — the
 * eventual sale RPC must re-check against live stock.
 */
/**
 * TC-POS-04: review is offered only when every line is within the recorded
 * availability AND no quantity field currently holds an invalid entry. The
 * cart keeps the last valid quantity, so the figures stay correct; the review
 * step waits until the typed field is valid again.
 */
export function canPreviewCart(
  lines: readonly CartLine[],
  availability: CartLineAvailability,
  invalidLineCount = 0,
): boolean {
  return invalidLineCount === 0 && isCartEligibleForPreview(lines, availability);
}

export function isCartEligibleForPreview(
  lines: readonly CartLine[],
  availability: CartLineAvailability,
): boolean {
  if (lines.length === 0) return false;
  if (!lines.every((line) => isValidCartQuantity(line.quantity))) return false;
  return !hasInsufficientStock(lines, availability);
}
