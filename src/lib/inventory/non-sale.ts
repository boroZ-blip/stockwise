/**
 * Damaged / missing stock movement form model (Figma I05; FR-036, FR-037).
 *
 * Pure functions (no Supabase, no React), unit-tested directly. Rules mirror
 * the `record_non_sale_stock_movement` RPC's server-side validation; the
 * database remains authoritative. D2 keeps the reason optional; D8 rejects
 * quantities above the recorded stock at the database boundary.
 */

export type NonSaleMovementType = "damaged" | "missing";

export type NonSaleFormValues = {
  productId: string;
  movementType: string;
  quantity: string;
  reason: string;
};

export type NonSaleRpcInput = {
  productId: number;
  movementType: NonSaleMovementType;
  quantity: number;
  reason: string | null;
};

export type NonSaleFormErrors = Partial<Record<keyof NonSaleFormValues, string>>;

export type NonSaleSuccess = {
  movementId: string;
  productId: string;
  movementType: NonSaleMovementType;
  quantity: number;
  recordedQuantity: number;
  idempotentReplay: boolean;
};

export type NonSaleOutcome =
  | { type: "ok"; result: NonSaleSuccess }
  | { type: "denied" }
  | { type: "not-found" }
  | { type: "conflict" }
  | { type: "invalid"; message: string }
  | { type: "error" };

const MAX_REASON = 500;

/** Mirror of the RPC validation: product, type allow-list, positive qty, reason length. */
export function validateNonSaleForm(values: NonSaleFormValues): {
  errors: NonSaleFormErrors;
  input: NonSaleRpcInput | null;
} {
  const errors: NonSaleFormErrors = {};

  const productIdRaw = values.productId.trim();
  if (!/^\d{1,18}$/.test(productIdRaw)) {
    errors.productId = "Choose a product.";
  }

  const movementTypeRaw = values.movementType.trim();
  let movementType: NonSaleMovementType | null = null;
  if (movementTypeRaw === "damaged" || movementTypeRaw === "missing") {
    movementType = movementTypeRaw;
  } else {
    errors.movementType = "Choose damaged or missing.";
  }

  let quantity: number | null = null;
  const quantityRaw = values.quantity.trim();
  if (quantityRaw === "") {
    errors.quantity = "Quantity is required.";
  } else if (!/^\d+$/.test(quantityRaw)) {
    errors.quantity = "Quantity must be a whole number of 1 or more.";
  } else {
    quantity = Number(quantityRaw);
    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      errors.quantity = "Quantity must be a whole number of 1 or more.";
    }
  }

  const reasonRaw = values.reason.trim();
  let reason: string | null = null;
  if (reasonRaw !== "") {
    if (reasonRaw.length > MAX_REASON) {
      errors.reason = "Reason must be 500 characters or fewer.";
    } else {
      reason = reasonRaw;
    }
  }

  if (
    Object.keys(errors).length > 0 ||
    quantity === null ||
    movementType === null ||
    errors.productId !== undefined
  ) {
    return { errors, input: null };
  }

  return {
    errors,
    input: {
      productId: Number(productIdRaw),
      movementType,
      quantity,
      reason,
    },
  };
}

/** RPC parameter names for record_non_sale_stock_movement. */
export function toNonSaleParams(input: NonSaleRpcInput, clientReference: string) {
  return {
    p_product_id: input.productId,
    p_movement_type: input.movementType,
    p_quantity: input.quantity,
    p_reason: input.reason,
    p_client_reference: clientReference,
  };
}

/** Fail-closed parse of the RPC success payload. */
export function parseNonSaleResult(value: unknown): NonSaleSuccess | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const movementId = record.movement_id;
  const productId = record.product_id;
  if (typeof movementId !== "number" && typeof movementId !== "string") return null;
  if (typeof productId !== "number" && typeof productId !== "string") return null;
  if (record.movement_type !== "damaged" && record.movement_type !== "missing") return null;
  if (typeof record.quantity !== "number" || !Number.isInteger(record.quantity)) return null;
  if (typeof record.recorded_quantity !== "number" || !Number.isInteger(record.recorded_quantity)) {
    return null;
  }
  if (typeof record.idempotent_replay !== "boolean") return null;
  return {
    movementId: String(movementId),
    productId: String(productId),
    movementType: record.movement_type,
    quantity: record.quantity,
    recordedQuantity: record.recorded_quantity,
    idempotentReplay: record.idempotent_replay,
  };
}

/** Map a PostgREST RPC error to a user-safe outcome. */
export function mapNonSaleError(
  error: { code?: string; message?: string } | null,
): NonSaleOutcome {
  if (!error) return { type: "error" };
  if (error.code === "42501") return { type: "denied" };
  if (error.code === "40001") return { type: "conflict" };
  if (error.code === "P0002") return { type: "not-found" };
  if (error.code === "22023") {
    return {
      type: "invalid",
      message:
        "That movement could not be recorded. Check the details (the quantity must not exceed the recorded stock) and try again.",
    };
  }
  return { type: "error" };
}

/** A client-generated idempotency UUID for one movement attempt. */
export function newNonSaleReference(): string {
  return crypto.randomUUID();
}
