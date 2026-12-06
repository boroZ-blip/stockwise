"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import {
  mapMutationError,
  toCreateParams,
  toUpdateParams,
  validateProductForm,
  type MutationOutcome,
  type ProductFormErrors,
  type ProductFormValues,
} from "@/lib/inventory/management";

export type ProductActionState = {
  status: "idle" | "invalid" | "denied" | "stale" | "not-found" | "error";
  errors?: ProductFormErrors;
  message?: string;
  values?: ProductFormValues;
};

const IDLE: ProductActionState = { status: "idle" };

const PRODUCT_ID_PATTERN = /^\d{1,18}$/;

function valuesFrom(formData: FormData): ProductFormValues {
  const field = (name: string) => {
    const v = formData.get(name);
    return typeof v === "string" ? v : "";
  };
  return {
    productName: field("productName"),
    brandName: field("brandName"),
    variant: field("variant"),
    sellingPrice: field("sellingPrice"),
    cost: field("cost"),
    lowStockLevel: field("lowStockLevel"),
    supplier: field("supplier"),
  };
}

function outcomeToState(outcome: MutationOutcome, values: ProductFormValues): ProductActionState {
  switch (outcome.type) {
    case "invalid":
      return { status: "invalid", message: outcome.message, values };
    case "denied":
      return { status: "denied", message: "You don't have permission to manage products.", values };
    case "stale":
      return { status: "stale", message: "This product was changed by someone else. Reload and try again.", values };
    case "not-found":
      return { status: "not-found", message: "This product no longer exists.", values };
    default:
      return { status: "error", message: "The product could not be saved. Check the connection and try again.", values };
  }
}

export async function createProduct(
  _prevState: ProductActionState,
  formData: FormData,
): Promise<ProductActionState> {
  const account = await requireAccount();
  const values = valuesFrom(formData);

  // Owner and Manager only (M2 D-1). The RPC enforces the same gate; this
  // check keeps the form UI honest without relying on it for security.
  if (!can(account.role, "product.price.change")) return { ...IDLE, status: "denied" };

  const { errors, input } = validateProductForm(values);
  if (input === null) return { status: "invalid", errors, values };

  const supabase = await createClient();
  const { data: newId, error } = await supabase.rpc("create_product", toCreateParams(input));

  if (error || newId === null || newId === undefined) {
    return outcomeToState(mapMutationError(error), values);
  }

  revalidatePath("/inventory");
  redirect(`/inventory/${String(newId)}`);
}

export async function updateProduct(
  productId: string,
  expectedUpdatedAt: string,
  _prevState: ProductActionState,
  formData: FormData,
): Promise<ProductActionState> {
  const account = await requireAccount();
  const values = valuesFrom(formData);

  if (!can(account.role, "product.price.change")) return { ...IDLE, status: "denied" };
  if (!PRODUCT_ID_PATTERN.test(productId)) return { ...IDLE, status: "not-found" };

  const { errors, input } = validateProductForm(values);
  if (input === null) return { status: "invalid", errors, values };

  const supabase = await createClient();
  const { error } = await supabase.rpc(
    "update_product",
    toUpdateParams(input, productId, expectedUpdatedAt),
  );

  if (error) return outcomeToState(mapMutationError(error), values);

  revalidatePath("/inventory");
  revalidatePath(`/inventory/${productId}`);
  redirect(`/inventory/${productId}`);
}
