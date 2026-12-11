/**
 * Stock Receiving form model (Figma I05; RDR FR-035, FR-039..FR-041).
 *
 * Pure functions (no Supabase, no React), unit-tested directly. Rules mirror
 * the `record_received_stock` RPC's server-side validation; the database
 * remains authoritative. The form records exactly one movement type —
 * `received` — with the four documented detail fields plus product,
 * quantity, and date. Damaged/missing/adjustment movement types remain
 * unavailable (their approval workflow is unresolved per M3 U-2/U-3) and
 * are labelled as such in the UI rather than offered half-built.
 *
 * D2-1 (Phase 2.1 remediation A): the purchase-cost value is Owner-only.
 * Receiving stays operational for every receiving role, but a non-Owner
 * submission must not carry a cost at all — the movement stores NULL and the
 * product's recorded cost is untouched. The permission here is a presentation
 * mirror only; the RPC rejects a non-Owner cost with 42501 regardless.
 */

export type ReceivingFormValues = {
  productId: string;
  quantity: string;
  supplier: string;
  purchaseCost: string;
  referenceNumber: string;
  receivedDate: string;
};

export type ReceivingRpcInput = {
  productId: number;
  quantity: number;
  supplier: string;
  /** Owner-only (D2-1). `null` for every non-Owner submission. */
  purchaseCost: number | null;
  referenceNumber: string;
  /** Required (DEF-03): the form never sends null, so the database never
   * substitutes today's date for a date the user did not choose. */
  receivedDate: string;
};

export type ReceivingFormErrors = Partial<Record<keyof ReceivingFormValues, string>>;

export type ReceivingSuccess = {
  movementId: string;
  productId: string;
  quantity: number;
  recordedQuantity: number;
  idempotentReplay: boolean;
};

export type ReceivingOutcome =
  | { type: "ok"; result: ReceivingSuccess }
  | { type: "denied" }
  | { type: "not-found" }
  | { type: "conflict" }
  | { type: "invalid"; message: string }
  | { type: "error" };

const MAX_TEXT = 120;
const MAX_MONEY = 99999999.99;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Mirror of the RPC validation: trim, emptiness, lengths, money, date.
 *
 * `canWritePurchaseCost` must come from the signed-in account's role on the
 * server, never from the request: an Owner is required to supply a cost
 * (FR-041), while a non-Owner submission that carries one is invalid — the
 * field is not rendered for those roles, so a value means the request was
 * manipulated or stale.
 */
export function validateReceivingForm(
  values: ReceivingFormValues,
  options: { canWritePurchaseCost: boolean },
): {
  errors: ReceivingFormErrors;
  input: ReceivingRpcInput | null;
} {
  const errors: ReceivingFormErrors = {};

  const productIdRaw = values.productId.trim();
  if (!/^\d{1,18}$/.test(productIdRaw)) {
    errors.productId = "Choose a product.";
  }

  let quantity: number | null = null;
  const quantityRaw = values.quantity.trim();
  if (quantityRaw === "") {
    errors.quantity = "Quantity received is required.";
  } else if (!/^\d+$/.test(quantityRaw)) {
    errors.quantity = "Quantity received must be a whole number of 1 or more.";
  } else {
    quantity = Number(quantityRaw);
    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      errors.quantity = "Quantity received must be a whole number of 1 or more.";
    }
  }

  const supplier = values.supplier.trim();
  if (supplier === "") errors.supplier = "Supplier is required.";
  else if (supplier.length > MAX_TEXT) errors.supplier = "Supplier must be 120 characters or fewer.";

  let purchaseCost: number | null = null;
  const costRaw = values.purchaseCost.trim();
  if (options.canWritePurchaseCost) {
    if (costRaw === "") {
      errors.purchaseCost = "Purchase cost is required.";
    } else if (!/^-?\d+(\.\d{1,2})?$/.test(costRaw)) {
      errors.purchaseCost = "Purchase cost must be a number with up to 2 decimals.";
    } else {
      // DEF-02: the sign is accepted by the pattern so a negative value reaches
      // the range check and gets the range message.
      const parsed = Number(costRaw);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > MAX_MONEY) {
        errors.purchaseCost = "Purchase cost is out of range.";
      } else {
        purchaseCost = parsed;
      }
    }
  } else if (costRaw !== "") {
    // D2-1: a non-Owner request carrying a cost is not a form mistake, it is a
    // restricted capability. Nothing is submitted to the RPC in this state.
    errors.purchaseCost = "Purchase cost is restricted to the Owner.";
  }

  const referenceNumber = values.referenceNumber.trim();
  if (referenceNumber === "") errors.referenceNumber = "Reference or receipt number is required.";
  else if (referenceNumber.length > MAX_TEXT) {
    errors.referenceNumber = "Reference must be 120 characters or fewer.";
  }

  let receivedDate: string | null = null;
  const dateRaw = values.receivedDate.trim();
  if (dateRaw === "") {
    // DEF-03: an empty date used to be sent as null and stored as today.
    errors.receivedDate = "Received date is required.";
  } else if (!DATE_PATTERN.test(dateRaw)) {
    errors.receivedDate = "Received date must be a valid date.";
  } else {
    // A regex match alone is not a real calendar date (e.g. month 13).
    const parsed = new Date(`${dateRaw}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== dateRaw) {
      errors.receivedDate = "Received date must be a valid date.";
    } else {
      receivedDate = dateRaw;
    }
  }

  if (
    Object.keys(errors).length > 0 ||
    quantity === null ||
    receivedDate === null ||
    errors.productId !== undefined
  ) {
    return { errors, input: null };
  }

  return {
    errors,
    input: {
      productId: Number(productIdRaw),
      quantity,
      supplier,
      purchaseCost,
      referenceNumber,
      receivedDate,
    },
  };
}

/** RPC parameter names for record_received_stock. */
export function toReceivingParams(input: ReceivingRpcInput, clientReference: string) {
  return {
    p_product_id: input.productId,
    p_quantity: input.quantity,
    p_supplier: input.supplier,
    p_purchase_cost: input.purchaseCost,
    p_reference_number: input.referenceNumber,
    p_received_date: input.receivedDate,
    p_client_reference: clientReference,
  };
}

/** Fail-closed parse of the RPC success payload. */
export function parseReceivingResult(value: unknown): ReceivingSuccess | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const movementId = record.movement_id;
  const productId = record.product_id;
  if (typeof movementId !== "number" && typeof movementId !== "string") return null;
  if (typeof productId !== "number" && typeof productId !== "string") return null;
  if (typeof record.quantity !== "number" || !Number.isInteger(record.quantity)) return null;
  if (typeof record.recorded_quantity !== "number" || !Number.isInteger(record.recorded_quantity)) {
    return null;
  }
  if (typeof record.idempotent_replay !== "boolean") return null;
  return {
    movementId: String(movementId),
    productId: String(productId),
    quantity: record.quantity,
    recordedQuantity: record.recorded_quantity,
    idempotentReplay: record.idempotent_replay,
  };
}

/**
 * Map a PostgREST RPC error to a user-safe outcome. Messages stay constant
 * and user-safe; raw PostgreSQL text is never rendered.
 */
export function mapReceivingError(error: { code?: string; message?: string } | null): ReceivingOutcome {
  if (!error) return { type: "error" };
  if (error.code === "42501") return { type: "denied" };
  if (error.code === "40001") return { type: "conflict" };
  if (error.code === "P0002") return { type: "not-found" };
  if (error.code === "22023") {
    return {
      type: "invalid",
      message: "Some receiving details are invalid. Check the highlighted fields and try again.",
    };
  }
  return { type: "error" };
}

/** Today's date as a YYYY-MM-DD string (date-field default, UTC). */
export function todayIsoDate(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** A client-generated idempotency UUID for one receiving attempt. */
export function newReceivingReference(): string {
  return crypto.randomUUID();
}
