import { describe, expect, it } from "vitest";

import type { CartLine } from "@/lib/pos/cart";
import {
  buildSaleParams,
  cashChange,
  mapSaleError,
  parseClientReference,
  parseSaleResult,
  parseSubmittedSaleLines,
} from "@/lib/pos/sale";

const LINES: CartLine[] = [
  { productId: "7", productName: "Vape Device X", variant: "Black", unitPrice: 1250, quantity: 2 },
  { productId: "9", productName: "Pod Kit Y", variant: "Silver", unitPrice: 875.5, quantity: 1 },
];

const PAYMENT = { paymentMethodId: 1, amountReceived: 4000 };

describe("sale parameter building", () => {
  it("builds RPC params with merged lines sorted by product id", () => {
    const params = buildSaleParams(LINES, PAYMENT, "checkout-uuid-1");
    expect(params).not.toBeNull();
    expect(params!.p_lines).toEqual([
      { product_id: 7, quantity: 2, expected_price: 1250 },
      { product_id: 9, quantity: 1, expected_price: 875.5 },
    ]);
    expect(params!.p_actor_context).toBe("human");
    expect(params!.p_client_reference).toBe("checkout-uuid-1");
    expect(params!.p_provider_name).toBeNull();
  });

  it("merges duplicate products and keeps the reviewed price", () => {
    const duplicated = [...LINES, { ...LINES[0], quantity: 1 }];
    const params = buildSaleParams(duplicated, PAYMENT, "k");
    expect(params!.p_lines.find((line) => line.product_id === 7)?.quantity).toBe(3);
  });

  it("rejects duplicates with inconsistent reviewed prices", () => {
    const inconsistent = [...LINES, { ...LINES[0], unitPrice: 999 }];
    expect(buildSaleParams(inconsistent, PAYMENT, "k")).toBeNull();
  });

  it("rejects empty carts, bad quantities, and bad amounts", () => {
    expect(buildSaleParams([], PAYMENT, "k")).toBeNull();
    expect(buildSaleParams([{ ...LINES[0], quantity: 0 }], PAYMENT, "k")).toBeNull();
    expect(buildSaleParams([{ ...LINES[0], quantity: 1.5 }], PAYMENT, "k")).toBeNull();
    expect(buildSaleParams(LINES, { ...PAYMENT, amountReceived: -5 }, "k")).toBeNull();
    expect(buildSaleParams(LINES, { ...PAYMENT, paymentMethodId: 0 }, "k")).toBeNull();
  });

  it("trims optional e-wallet fields and keeps blank ones null", () => {
    const params = buildSaleParams(
      LINES,
      { ...PAYMENT, providerName: "  GCash  ", referenceNumber: "", accountName: "Ana" },
      "k",
    );
    expect(params!.p_provider_name).toBe("GCash");
    expect(params!.p_reference_number).toBeNull();
    expect(params!.p_account_name).toBe("Ana");
  });

  it("validates the idempotency key", () => {
    expect(parseClientReference("uuid-1")).toBe("uuid-1");
    expect(parseClientReference("  ")).toBeNull();
    expect(parseClientReference(null)).toBeNull();
  });
});

describe("submitted sale lines contract (browser -> server)", () => {
  it("accepts the camelCase CartLine shape the client now submits", () => {
    const lines = parseSubmittedSaleLines([
      { productId: "7", quantity: 1, unitPrice: 13 },
    ]);
    expect(lines).not.toBeNull();
    expect(lines![0]).toMatchObject({ productId: "7", quantity: 1, unitPrice: 13 });
    // And the parsed lines flow into buildSaleParams unchanged.
    const params = buildSaleParams(lines!, PAYMENT, "k");
    expect(params!.p_lines).toEqual([{ product_id: 7, quantity: 1, expected_price: 13 }]);
  });

  it("rejects the old snake_case shape that caused the live checkout failure", () => {
    expect(
      parseSubmittedSaleLines([{ product_id: "7", quantity: 1, expected_price: 13 }]),
    ).toBeNull();
  });

  it("rejects malformed lines instead of trusting them", () => {
    expect(parseSubmittedSaleLines(null)).toBeNull();
    expect(parseSubmittedSaleLines([])).toBeNull();
    expect(parseSubmittedSaleLines("not-an-array")).toBeNull();
    expect(parseSubmittedSaleLines([{ productId: "abc", quantity: 1, unitPrice: 13 }])).toBeNull();
    expect(parseSubmittedSaleLines([{ productId: "7", quantity: 0, unitPrice: 13 }])).toBeNull();
    expect(parseSubmittedSaleLines([{ productId: "7", quantity: 1.5, unitPrice: 13 }])).toBeNull();
    expect(parseSubmittedSaleLines([{ productId: "7", quantity: 1, unitPrice: "13" }])).toBeNull();
    expect(parseSubmittedSaleLines([{ productId: "7", quantity: 1 }])).toBeNull();
  });
});

describe("cash change (display only)", () => {
  it("derives received minus charged without any rule", () => {
    expect(cashChange(4000, 3375.5)).toBe(624.5);
    expect(cashChange(3375.5, 3375.5)).toBe(0);
    expect(cashChange(3000, 3375.5)).toBe(-375.5);
  });
});

describe("sale result parsing", () => {
  const PAYLOAD = {
    sale_id: 123,
    sale_datetime: "2026-12-06T08:00:00Z",
    recorded_by: "00000000-0000-4000-8000-000000000001",
    payment_method_id: 1,
    total_amount: 3375.5,
    lines: [
      { product_id: 7, product_name: "Vape Device X", variant: "Black", quantity: 2, unit_price: 1250, line_total: 2500 },
      { product_id: 9, product_name: "Pod Kit Y", variant: "Silver", quantity: 1, unit_price: 875.5, line_total: 875.5 },
    ],
    payment: {
      payment_id: 55,
      amount_charged: 3375.5,
      amount_received: 4000,
      payment_datetime: "2026-12-06T08:00:00Z",
    },
    receipt_id: 9,
    movement_ids: [101, 102],
  };

  it("parses a complete completed-sale payload", () => {
    const sale = parseSaleResult(PAYLOAD);
    expect(sale).not.toBeNull();
    expect(sale!.saleId).toBe("123");
    expect(sale!.totalAmount).toBe(3375.5);
    expect(sale!.lines).toHaveLength(2);
    expect(sale!.payment.amountReceived).toBe(4000);
    expect(sale!.receiptId).toBe("9");
  });

  it("rejects malformed payloads instead of rendering a partial receipt", () => {
    expect(parseSaleResult(null)).toBeNull();
    expect(parseSaleResult({ ...PAYLOAD, total_amount: "lots" })).toBeNull();
    expect(parseSaleResult({ ...PAYLOAD, lines: [] })).toBeNull();
    expect(parseSaleResult({ ...PAYLOAD, payment: { payment_id: 1 } })).toBeNull();
    expect(parseSaleResult({ ...PAYLOAD, sale_id: null })).toBeNull();
  });
});

describe("sale error mapping", () => {
  it("maps each RPC error to a safe outcome", () => {
    expect(mapSaleError({ code: "42501" }).kind).toBe("denied");
    expect(mapSaleError({ code: "40001", message: "Price changed. Review and confirm again." }).kind).toBe("stale-price");
    expect(mapSaleError({ code: "40001", message: "This checkout key was already used with different details." }).kind).toBe("key-conflict");
    expect(mapSaleError({ code: "22023", message: "Insufficient stock." }).kind).toBe("insufficient-stock");
    expect(mapSaleError({ code: "22023", message: "Unknown payment method." }).kind).toBe("invalid");
    expect(mapSaleError(null).kind).toBe("error");
  });

  it("never leaks raw database error text", () => {
    const error = mapSaleError({ code: "23505", message: "duplicate key value violates unique constraint" });
    expect(error.message).not.toContain("unique constraint");
  });
});
