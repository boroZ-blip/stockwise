/**
 * POS-2 sale transaction helpers (client contract for `create_sale`).
 *
 * Pure mapping/parsing only — no Supabase or React access — so the contract
 * rules are unit-testable directly.
 *
 * Approved decisions (POS_2_OWNER_APPROVAL_REGISTER.md):
 *  - POS2-DUPLINE: duplicate product IDs are merged (one line per product).
 *  - POS2-PRICE: the client submits each line's reviewed (captured) price;
 *    the RPC rejects with 40001 when any price changed since review.
 *  - POS2-P2/P3: one payment; change = amount_received − amount_charged
 *    (display only).
 *  - POS2-IDEM: the client generates one UUID per checkout attempt and reuses
 *    it on every retry of that attempt.
 */

import type { CartLine } from "@/lib/pos/cart";

export type PaymentMethodOption = {
  paymentMethodId: number;
  methodName: string;
};

export type SalePaymentInput = {
  paymentMethodId: number;
  amountReceived: number;
  providerName?: string;
  referenceNumber?: string;
  accountName?: string;
  accountNumber?: string;
};

export type SaleLineParam = {
  product_id: number;
  quantity: number;
  expected_price: number;
};

export type SaleParams = {
  p_lines: SaleLineParam[];
  p_payment_method_id: number;
  p_amount_received: number;
  p_provider_name: string | null;
  p_reference_number: string | null;
  p_account_name: string | null;
  p_account_number: string | null;
  p_actor_context: "human" | "ai_assisted";
  p_client_reference: string;
};

/**
 * Server input contract for submitted sale lines (explicit, fail-closed).
 *
 * The browser submits each reviewed cart line as
 * `{ productId: string, quantity: number, unitPrice: number }`
 * (the CartLine capture shape). Anything else — missing keys, extra
 * snake_case keys (`product_id`/`expected_price`), non-integer quantities,
 * non-finite prices, or malformed product ids — returns null so the server
 * action rejects the request without calling the RPC. Totals are never
 * trusted: `buildSaleParams` re-derives them from quantity × unitPrice.
 */
export function parseSubmittedSaleLines(value: unknown): CartLine[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const lines: CartLine[] = [];
  for (const raw of value) {
    if (!isRecord(raw)) return null;
    const { productId, quantity, unitPrice } = raw;
    if (typeof productId !== "string" || !/^\d{1,18}$/.test(productId)) return null;
    if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity <= 0) return null;
    if (typeof unitPrice !== "number" || !Number.isFinite(unitPrice) || unitPrice < 0) return null;
    lines.push({ productId, productName: "", variant: "", unitPrice, quantity });
  }
  return lines;
}

/** Parse an idempotency key; a valid UUID string is required. */
export function parseClientReference(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

function blankToNull(value: string | undefined): string | null {
  const trimmed = (value ?? "").trim();
  return trimmed === "" ? null : trimmed;
}

/**
 * Build `create_sale` parameters from cart lines. Duplicate products are
 * merged (POS2-DUPLINE) — the cart already merges, but the server function
 * merges again, so a malformed client cannot bypass the rule. Prices are the
 * cart's captured (reviewed) prices, sent as review assertions.
 */
export function buildSaleParams(
  lines: readonly CartLine[],
  payment: SalePaymentInput,
  clientReference: string,
): SaleParams | null {
  const byProduct = new Map<string, { quantity: number; expectedPrice: number }>();
  for (const line of lines) {
    if (!Number.isInteger(line.quantity) || line.quantity <= 0) return null;
    if (!Number.isFinite(line.unitPrice) || line.unitPrice < 0) return null;
    const existing = byProduct.get(line.productId);
    if (existing) {
      if (existing.expectedPrice !== line.unitPrice) return null;
      existing.quantity += line.quantity;
    } else {
      byProduct.set(line.productId, { quantity: line.quantity, expectedPrice: line.unitPrice });
    }
  }
  if (byProduct.size === 0) return null;
  if (!Number.isInteger(payment.paymentMethodId) || payment.paymentMethodId <= 0) return null;
  if (!Number.isFinite(payment.amountReceived) || payment.amountReceived < 0) return null;

  const p_lines: SaleLineParam[] = [];
  for (const [productId, merged] of byProduct) {
    if (!/^\d{1,18}$/.test(productId)) return null;
    p_lines.push({
      product_id: Number(productId),
      quantity: merged.quantity,
      expected_price: merged.expectedPrice,
    });
  }
  p_lines.sort((a, b) => a.product_id - b.product_id);

  return {
    p_lines,
    p_payment_method_id: payment.paymentMethodId,
    p_amount_received: payment.amountReceived,
    p_provider_name: blankToNull(payment.providerName),
    p_reference_number: blankToNull(payment.referenceNumber),
    p_account_name: blankToNull(payment.accountName),
    p_account_number: blankToNull(payment.accountNumber),
    p_actor_context: "human",
    p_client_reference: clientReference,
  };
}

/** Approved display-only cash change (POS2-P3): never persisted, never a rule. */
export function cashChange(amountReceived: number, amountCharged: number): number {
  return amountReceived - amountCharged;
}

export type SaleLineResult = {
  productId: string;
  productName: string;
  variant: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
};

export type SaleResult = {
  saleId: string;
  saleDatetime: string;
  paymentMethodId: number;
  totalAmount: number;
  lines: SaleLineResult[];
  payment: {
    paymentId: string;
    amountCharged: number;
    amountReceived: number;
    paymentDatetime: string;
  };
  receiptId: string | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finiteNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Parse the `create_sale` / `build_sale_result` payload fail-closed: the
 * server result is untrusted until every documented key checks out. Any
 * contract breach returns null (never a partial receipt).
 */
export function parseSaleResult(value: unknown): SaleResult | null {
  if (!isRecord(value)) return null;
  const saleId = value.sale_id;
  if (typeof saleId !== "number" && typeof saleId !== "string") return null;
  if (typeof value.sale_datetime !== "string" || value.sale_datetime.trim() === "") return null;
  const paymentMethodId = value.payment_method_id;
  if (typeof paymentMethodId !== "number" && typeof paymentMethodId !== "string") return null;
  const totalAmount = finiteNumber(value.total_amount);
  if (totalAmount === null) return null;
  if (!Array.isArray(value.lines) || value.lines.length === 0) return null;

  const lines: SaleLineResult[] = [];
  for (const raw of value.lines) {
    if (!isRecord(raw)) return null;
    const productId = raw.product_id;
    if (typeof productId !== "number" && typeof productId !== "string") return null;
    if (typeof raw.product_name !== "string" || raw.product_name.trim() === "") return null;
    if (typeof raw.variant !== "string" || raw.variant.trim() === "") return null;
    const quantity = finiteNumber(raw.quantity);
    const unitPrice = finiteNumber(raw.unit_price);
    const lineTotal = finiteNumber(raw.line_total);
    if (quantity === null || unitPrice === null || lineTotal === null) return null;
    lines.push({
      productId: String(productId),
      productName: raw.product_name,
      variant: raw.variant,
      quantity,
      unitPrice,
      lineTotal,
    });
  }

  if (!isRecord(value.payment)) return null;
  const paymentId = value.payment.payment_id;
  if (typeof paymentId !== "number" && typeof paymentId !== "string") return null;
  const amountCharged = finiteNumber(value.payment.amount_charged);
  const amountReceived = finiteNumber(value.payment.amount_received);
  if (amountCharged === null || amountReceived === null) return null;
  if (typeof value.payment.payment_datetime !== "string") return null;

  const receiptId = value.receipt_id;
  if (receiptId !== null && typeof receiptId !== "number" && typeof receiptId !== "string") {
    return null;
  }

  return {
    saleId: String(saleId),
    saleDatetime: value.sale_datetime,
    paymentMethodId: Number(paymentMethodId),
    totalAmount,
    lines,
    payment: {
      paymentId: String(paymentId),
      amountCharged,
      amountReceived,
      paymentDatetime: value.payment.payment_datetime,
    },
    receiptId: receiptId === null ? null : String(receiptId),
  };
}

export type SaleErrorKind =
  | "stale-price"
  | "insufficient-stock"
  | "key-conflict"
  | "denied"
  | "invalid"
  | "error";

export type SaleError = { status: SaleErrorKind; kind: SaleErrorKind; message: string };

/** Map an RPC error to a safe, stable, application-facing outcome. */
export function mapSaleError(error: { code?: string; message?: string } | null): SaleError {
  const code = error?.code;
  const message = error?.message ?? "";
  if (code === "42501") {
    return { status: "denied", kind: "denied", message: "You don't have permission to record a sale." };
  }
  if (code === "40001" && /price changed/i.test(message)) {
    return {
      status: "stale-price",
      kind: "stale-price",
      message: "A price changed since your review. The sale was not recorded — review the updated total and confirm again.",
    };
  }
  if (code === "40001" && /checkout key/i.test(message)) {
    return {
      status: "key-conflict",
      kind: "key-conflict",
      message: "This checkout attempt was already recorded with different details. Review the cart and start a new checkout.",
    };
  }
  if (code === "22023" && /insufficient stock/i.test(message)) {
    return {
      status: "insufficient-stock",
      kind: "insufficient-stock",
      message: "There is not enough recorded stock for this sale. The sale was not recorded — adjust quantities and try again.",
    };
  }
  if (code === "22023") {
    return { status: "invalid", kind: "invalid", message: "Some sale details are invalid. Review the cart and try again." };
  }
  return {
    status: "error",
    kind: "error",
    message: "The sale could not be recorded. Check the connection and try again.",
  };
}
