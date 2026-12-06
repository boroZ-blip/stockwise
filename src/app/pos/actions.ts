"use server";

import { revalidatePath } from "next/cache";

import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import {
  buildSaleParams,
  mapSaleError,
  parseClientReference,
  parseSaleResult,
  parseSubmittedSaleLines,
  type SaleError,
  type SaleResult,
} from "@/lib/pos/sale";

export type SaleActionState =
  | { status: "idle" }
  | { status: "ok"; sale: SaleResult }
  | SaleError;

/**
 * POS-2 — record one sale through the atomic `create_sale` RPC.
 *
 * The server re-checks `requireAccount()` + `sale.record` (the RPC enforces
 * the same gate inside the database; this check keeps failures honest without
 * relying on it for security). No direct table write exists on this path.
 * The client-supplied idempotency key is the one generated for this checkout
 * attempt and reused on every retry of it (POS2-IDEM).
 */
export async function completeSale(
  _prevState: SaleActionState,
  formData: FormData,
): Promise<SaleActionState> {
  const account = await requireAccount();

  if (!can(account.role, "sale.record")) {
    return { status: "denied", kind: "denied", message: "You don't have permission to record a sale." };
  }

  const field = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };

  const clientReference = parseClientReference(field("clientReference"));
  if (!clientReference) {
    return { status: "invalid", kind: "invalid", message: "This checkout attempt is missing its reference. Start a new checkout." };
  }

  let rawLines: unknown;
  try {
    rawLines = JSON.parse(field("lines"));
  } catch {
    return { status: "invalid", kind: "invalid", message: "Some sale details are invalid. Review the cart and try again." };
  }
  const lines = parseSubmittedSaleLines(rawLines);
  if (!lines) {
    return { status: "invalid", kind: "invalid", message: "Some sale details are invalid. Review the cart and try again." };
  }

  const paymentMethodId = Number(field("paymentMethodId"));
  const amountReceived = Number(field("amountReceived"));
  const params = buildSaleParams(
    lines,
    {
      paymentMethodId,
      amountReceived,
      providerName: field("providerName"),
      referenceNumber: field("referenceNumber"),
      accountName: field("accountName"),
      accountNumber: field("accountNumber"),
    },
    clientReference,
  );
  if (!params) {
    return { status: "invalid", kind: "invalid", message: "Some sale details are invalid. Review the cart and try again." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_sale", params);

  if (error) return mapSaleError(error);

  const sale = parseSaleResult(data);
  if (!sale) {
    return { status: "error", kind: "error", message: "The sale result could not be verified. Check the connection and try again." };
  }

  revalidatePath("/inventory");
  revalidatePath("/inventory/movements");
  revalidatePath("/pos");
  return { status: "ok", sale };
}
