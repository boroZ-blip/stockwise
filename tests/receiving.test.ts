import { describe, expect, it } from "vitest";

import {
  mapReceivingError,
  parseReceivingResult,
  toReceivingParams,
  validateReceivingForm,
  type ReceivingFormValues,
} from "@/lib/inventory/receiving";

const VALID: ReceivingFormValues = {
  productId: "7",
  quantity: "5",
  supplier: "Synthetic Supplier",
  purchaseCost: "8.50",
  referenceNumber: "REF-001",
  receivedDate: "2026-12-06",
};

/** Owner-mode default: the purchase-cost workflow is Owner-only (D2-1). */
const OWNER = { canWritePurchaseCost: true };
const NON_OWNER = { canWritePurchaseCost: false };

describe("validateReceivingForm", () => {
  it("accepts a complete valid submission", () => {
    const { errors, input } = validateReceivingForm(VALID, OWNER);
    expect(errors).toEqual({});
    expect(input).toEqual({
      productId: 7,
      quantity: 5,
      supplier: "Synthetic Supplier",
      purchaseCost: 8.5,
      referenceNumber: "REF-001",
      receivedDate: "2026-12-06",
    });
  });

  it("requires a received date (DEF-03)", () => {
    const { errors, input } = validateReceivingForm({ ...VALID, receivedDate: "" }, OWNER);
    expect(errors.receivedDate).toBe("Received date is required.");
    expect(input).toBeNull();
  });

  it("never sends a null received date (DEF-03)", () => {
    const { input } = validateReceivingForm(VALID, OWNER);
    expect(toReceivingParams(input!, "ref-key").p_received_date).toBe("2026-12-06");
  });

  it("reports a negative purchase cost as out of range (DEF-02)", () => {
    expect(validateReceivingForm({ ...VALID, purchaseCost: "-8" }, OWNER).errors.purchaseCost).toBe(
      "Purchase cost is out of range.",
    );
  });

  it("rejects an empty quantity and a non-integer quantity", () => {
    expect(validateReceivingForm({ ...VALID, quantity: "" }, OWNER).errors.quantity).toBeTruthy();
    expect(validateReceivingForm({ ...VALID, quantity: "2.5" }, OWNER).errors.quantity).toBeTruthy();
    expect(validateReceivingForm({ ...VALID, quantity: "0" }, OWNER).errors.quantity).toBeTruthy();
  });

  it("rejects a missing supplier, cost, and reference (FR-041)", () => {
    const { errors, input } = validateReceivingForm(
      {
        ...VALID,
        supplier: "",
        purchaseCost: "",
        referenceNumber: "",
      },
      OWNER,
    );
    expect(errors.supplier).toBeTruthy();
    expect(errors.purchaseCost).toBeTruthy();
    expect(errors.referenceNumber).toBeTruthy();
    expect(input).toBeNull();
  });

  it("rejects a cost with more than 2 decimals and an out-of-range cost", () => {
    expect(validateReceivingForm({ ...VALID, purchaseCost: "8.505" }, OWNER).errors.purchaseCost).toBeTruthy();
    expect(validateReceivingForm({ ...VALID, purchaseCost: "100000000" }, OWNER).errors.purchaseCost).toBeTruthy();
  });

  it("rejects a missing product and a malformed product id", () => {
    expect(validateReceivingForm({ ...VALID, productId: "" }, OWNER).errors.productId).toBeTruthy();
    expect(validateReceivingForm({ ...VALID, productId: "abc" }, OWNER).errors.productId).toBeTruthy();
  });

  it("rejects an impossible calendar date", () => {
    expect(
      validateReceivingForm({ ...VALID, receivedDate: "2026-13-40" }, OWNER).errors.receivedDate,
    ).toBeTruthy();
  });

  it("rejects over-length supplier and reference text", () => {
    const long = "x".repeat(121);
    expect(validateReceivingForm({ ...VALID, supplier: long }, OWNER).errors.supplier).toBeTruthy();
    expect(validateReceivingForm({ ...VALID, referenceNumber: long }, OWNER).errors.referenceNumber).toBeTruthy();
  });

  describe("purchase cost is Owner-only (D2-1, Phase 2.1 remediation A)", () => {
    it("accepts a cost-free submission and submits a null purchase cost", () => {
      const { errors, input } = validateReceivingForm(
        { ...VALID, purchaseCost: "" },
        NON_OWNER,
      );
      expect(errors).toEqual({});
      expect(input?.purchaseCost).toBeNull();
      expect(input?.quantity).toBe(5);
    });

    it("does not require a purchase cost from a non-Owner", () => {
      expect(validateReceivingForm({ ...VALID, purchaseCost: "" }, NON_OWNER).errors.purchaseCost).toBeUndefined();
    });

    it("rejects any purchase-cost value from a non-Owner (manipulated request)", () => {
      const { errors, input } = validateReceivingForm(VALID, NON_OWNER);
      expect(errors.purchaseCost).toBeTruthy();
      expect(input).toBeNull();
    });
  });
});

describe("toReceivingParams", () => {
  it("maps input to the RPC parameter names", () => {
    const { input } = validateReceivingForm(VALID, OWNER);
    expect(toReceivingParams(input!, "ref-key")).toEqual({
      p_product_id: 7,
      p_quantity: 5,
      p_supplier: "Synthetic Supplier",
      p_purchase_cost: 8.5,
      p_reference_number: "REF-001",
      p_received_date: "2026-12-06",
      p_client_reference: "ref-key",
    });
  });

  it("sends a null purchase cost for a non-Owner submission", () => {
    const { input } = validateReceivingForm({ ...VALID, purchaseCost: "" }, NON_OWNER);
    expect(toReceivingParams(input!, "ref-key").p_purchase_cost).toBeNull();
  });
});

describe("parseReceivingResult", () => {
  it("parses a well-formed RPC payload", () => {
    expect(
      parseReceivingResult({
        movement_id: 12,
        product_id: 7,
        quantity: 5,
        recorded_quantity: 11,
        idempotent_replay: false,
      }),
    ).toEqual({
      movementId: "12",
      productId: "7",
      quantity: 5,
      recordedQuantity: 11,
      idempotentReplay: false,
    });
  });

  it("rejects malformed payloads instead of coercing them", () => {
    expect(parseReceivingResult(null)).toBeNull();
    expect(
      parseReceivingResult({ movement_id: 12, product_id: 7, quantity: 5, recorded_quantity: 11 }),
    ).toBeNull();
    expect(
      parseReceivingResult({
        movement_id: 12,
        product_id: 7,
        quantity: "5",
        recorded_quantity: 11,
        idempotent_replay: false,
      }),
    ).toBeNull();
  });
});

describe("mapReceivingError", () => {
  it("maps the documented SQLSTATEs without leaking raw text", () => {
    expect(mapReceivingError({ code: "42501" })).toEqual({ type: "denied" });
    expect(mapReceivingError({ code: "P0002" })).toEqual({ type: "not-found" });
    expect(mapReceivingError({ code: "40001" })).toEqual({ type: "conflict" });
    const invalid = mapReceivingError({ code: "22023" });
    expect(invalid.type).toBe("invalid");
    expect(mapReceivingError({ code: "42883" })).toEqual({ type: "error" });
    expect(mapReceivingError(null)).toEqual({ type: "error" });
  });
});
