import { describe, expect, it } from "vitest";

import {
  mapCountError,
  parseCountResult,
  reconcileCount,
  StaleCountError,
  toCountParams,
  validateAdjustmentReason,
  validateCountDate,
  validateCountLines,
} from "@/lib/inventory/count";
import {
  mapNonSaleError,
  parseNonSaleResult,
  toNonSaleParams,
  validateNonSaleForm,
} from "@/lib/inventory/non-sale";
import {
  buildClosingSummary,
  summarizeSalesByMethod,
} from "@/lib/reports/queries";

describe("reconcileCount — corrected D7 (§10.5 examples)", () => {
  it("post-count sale: snapshot 10, counted 8, current 8 → 6", () => {
    expect(reconcileCount(10, 8, 8)).toEqual({ delta: -2, resulting: 6 });
  });

  it("post-count receiving: snapshot 10, counted 8, current 15 → 13", () => {
    expect(reconcileCount(10, 8, 15)).toEqual({ delta: -2, resulting: 13 });
  });

  it("post-count damaged: snapshot 10, counted 8, current 7 → 5", () => {
    expect(reconcileCount(10, 8, 7)).toEqual({ delta: -2, resulting: 5 });
  });

  it("post-count missing: snapshot 10, counted 8, current 9 → 7", () => {
    expect(reconcileCount(10, 8, 9)).toEqual({ delta: -2, resulting: 7 });
  });

  it("mixed flows: snapshot 10, counted 8, current 12 → 10", () => {
    expect(reconcileCount(10, 8, 12)).toEqual({ delta: -2, resulting: 10 });
  });

  it("no intervening movements: snapshot 10, counted 8, current 10 → 8", () => {
    expect(reconcileCount(10, 8, 10)).toEqual({ delta: -2, resulting: 8 });
  });

  it("counted above snapshot: snapshot 10, counted 12, current 8 → 10", () => {
    expect(reconcileCount(10, 12, 8)).toEqual({ delta: 2, resulting: 10 });
  });

  it("phantom stock (snapshot 10, counted 0, sold 7): negative result throws stale", () => {
    expect(() => reconcileCount(10, 0, 3)).toThrow(StaleCountError);
    try {
      reconcileCount(10, 0, 3);
    } catch (error) {
      expect((error as StaleCountError).errcode).toBe("22023");
    }
  });

  it("midnight-stamped receiving reconciles identically (quantities, not timestamps)", () => {
    // Received movement stamps are midnight dates; the math never reads them.
    expect(reconcileCount(10, 8, 15)).toEqual({ delta: -2, resulting: 13 });
  });

  it("product-7-style pre-count offset cancels: snapshot 14, counted 14, current 14 → 14", () => {
    expect(reconcileCount(14, 14, 14)).toEqual({ delta: 0, resulting: 14 });
  });
});

describe("validateCountLines", () => {
  it("accepts eligible lines and skips blanks", () => {
    const { errors, input } = validateCountLines([
      { productId: 7, countedRaw: "8" },
      { productId: 9, countedRaw: "" },
    ]);
    expect(errors).toEqual({});
    expect(input).toEqual([{ productId: 7, countedQuantity: 8 }]);
  });

  it("rejects empty selections, duplicates, and negatives", () => {
    expect(validateCountLines([{ productId: 7, countedRaw: "" }]).input).toBeNull();
    expect(
      validateCountLines([
        { productId: 7, countedRaw: "1" },
        { productId: 7, countedRaw: "2" },
      ]).errors.lines,
    ).toBeTruthy();
    expect(
      validateCountLines([{ productId: 7, countedRaw: "-1" }]).errors.lines,
    ).toBeTruthy();
    expect(
      validateCountLines([{ productId: 7, countedRaw: "2.5" }]).errors.lines,
    ).toBeTruthy();
  });
});

describe("validateCountDate / validateAdjustmentReason / count params", () => {
  it("validates count dates including impossible calendars", () => {
    expect(validateCountDate("2026-12-07").value).toBe("2026-12-07");
    expect(validateCountDate("2026-13-40").error).toBeTruthy();
    expect(validateCountDate("").error).toBeTruthy();
  });

  it("requires a non-empty reason within 500 characters", () => {
    expect(validateAdjustmentReason("Damaged units").value).toBe("Damaged units");
    expect(validateAdjustmentReason("  ").error).toBeTruthy();
    expect(validateAdjustmentReason("x".repeat(501)).error).toBeTruthy();
  });

  it("maps input to RPC parameter names", () => {
    expect(
      toCountParams("2026-12-07", [{ productId: 7, countedQuantity: 8 }], "ref-1"),
    ).toEqual({
      p_count_date: "2026-12-07",
      p_lines: [{ product_id: 7, counted_quantity: 8 }],
      p_client_reference: "ref-1",
    });
  });

  it("parses RPC results fail-closed and maps errors without leaking text", () => {
    expect(
      parseCountResult({ count_id: 3, idempotent_replay: true }),
    ).toEqual({ countId: "3", idempotentReplay: true });
    expect(parseCountResult({ count_id: 3 })).toBeNull();
    expect(mapCountError({ code: "42501" })).toEqual({ type: "denied" });
    expect(mapCountError({ code: "40001" })).toEqual({ type: "conflict" });
    expect(mapCountError({ code: "22023" }).type).toBe("invalid");
    expect(mapCountError(null)).toEqual({ type: "error" });
  });
});

describe("validateNonSaleForm — damaged/missing (D2 optional reason, D8 over-stock)", () => {
  const VALID = {
    productId: "7",
    movementType: "damaged",
    quantity: "3",
    reason: "",
  };

  it("accepts damaged and missing with optional reason", () => {
    const { errors, input } = validateNonSaleForm(VALID);
    expect(errors).toEqual({});
    expect(input).toEqual({
      productId: 7,
      movementType: "damaged",
      quantity: 3,
      reason: null,
    });
    expect(
      validateNonSaleForm({ ...VALID, movementType: "missing", reason: "broken jar" }).input
        ?.movementType,
    ).toBe("missing");
  });

  it("rejects unknown types, zero/non-integer quantities, over-length reasons", () => {
    expect(validateNonSaleForm({ ...VALID, movementType: "received" }).errors.movementType).toBeTruthy();
    expect(validateNonSaleForm({ ...VALID, quantity: "0" }).errors.quantity).toBeTruthy();
    expect(validateNonSaleForm({ ...VALID, quantity: "1.5" }).errors.quantity).toBeTruthy();
    expect(
      validateNonSaleForm({ ...VALID, reason: "x".repeat(501) }).errors.reason,
    ).toBeTruthy();
  });

  it("maps input to RPC parameter names and parses results fail-closed", () => {
    const { input } = validateNonSaleForm(VALID);
    expect(toNonSaleParams(input!, "ref-2")).toEqual({
      p_product_id: 7,
      p_movement_type: "damaged",
      p_quantity: 3,
      p_reason: null,
      p_client_reference: "ref-2",
    });
    expect(
      parseNonSaleResult({
        movement_id: 9,
        product_id: 7,
        movement_type: "damaged",
        quantity: -3,
        recorded_quantity: 11,
        idempotent_replay: false,
      }),
    ).toEqual({
      movementId: "9",
      productId: "7",
      movementType: "damaged",
      quantity: -3,
      recordedQuantity: 11,
      idempotentReplay: false,
    });
    expect(parseNonSaleResult({ movement_id: 9 })).toBeNull();
    expect(mapNonSaleError({ code: "40001" })).toEqual({ type: "conflict" });
    expect(mapNonSaleError({ code: "22023" }).type).toBe("invalid");
  });
});

describe("payment-method summaries and closing summary", () => {
  it("groups by method with charged and received totals, sorted by charged desc", () => {
    expect(
      summarizeSalesByMethod([
        { saleId: "1", method: "cash", amountCharged: 26, amountReceived: 30 },
        { saleId: "2", method: "cash", amountCharged: 10, amountReceived: 10 },
        { saleId: "3", method: "e-wallet", amountCharged: 50, amountReceived: 50 },
      ]),
    ).toEqual([
      { method: "e-wallet", count: 1, charged: 50, received: 50 },
      { method: "cash", count: 2, charged: 36, received: 40 },
    ]);
  });

  it("composes the closing summary from sales and payment rows", () => {
    const closing = buildClosingSummary(
      [
        { saleId: "1", saleDatetime: "2026-12-07T01:00:00Z", totalAmount: 26, recordedBy: "u" },
        { saleId: "2", saleDatetime: "2026-12-07T02:00:00Z", totalAmount: 10, recordedBy: "u" },
      ],
      summarizeSalesByMethod([
        { saleId: "1", method: "cash", amountCharged: 26, amountReceived: 30 },
        { saleId: "2", method: "cash", amountCharged: 10, amountReceived: 10 },
      ]),
    );
    expect(closing).toEqual({
      count: 2,
      total: 36,
      byMethod: [{ method: "cash", count: 2, charged: 36, received: 40 }],
    });
  });
});
