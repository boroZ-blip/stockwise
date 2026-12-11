"use server";

import { redirect } from "next/navigation";

import { validateNewPassword } from "@/lib/auth/recovery";
import { getCurrentAccount } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export type PasswordState =
  | { status: "idle" }
  | { status: "invalid"; field: "password" | "confirm"; message: string }
  | { status: "expired" }
  | { status: "error"; message: string };

/**
 * Saves a new password for the account that is already signed in (Wave 6,
 * FR-007 / NFR-034).
 *
 * The only identity in play is the session created by the recovery link. There
 * is no email lookup, no account creation, no invitation and no service-role
 * client, so this action cannot reach another account.
 *
 * On success the session is signed out and the user signs in again with the new
 * password. That keeps the recovery session short-lived and makes the result
 * unambiguous: the new password either works or it does not.
 */
export async function updatePassword(
  _prevState: PasswordState,
  formData: FormData,
): Promise<PasswordState> {
  const passwordRaw = formData.get("password");
  const confirmRaw = formData.get("confirm");
  const password = typeof passwordRaw === "string" ? passwordRaw : "";
  const confirm = typeof confirmRaw === "string" ? confirmRaw : "";

  const validation = validateNewPassword(password, confirm);
  if (!validation.ok) {
    return { status: "invalid", field: validation.field, message: validation.message };
  }

  const account = await getCurrentAccount();
  if (account === null) {
    return { status: "expired" };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });

  if (error) {
    const message = error.message ?? "";
    if (/same password|different from the old|should be different/i.test(message)) {
      return {
        status: "invalid",
        field: "password",
        message: "Choose a password you have not used before.",
      };
    }
    if (/weak|at least|too short/i.test(message)) {
      return {
        status: "invalid",
        field: "password",
        message: `That password is too weak. Use at least 8 characters.`,
      };
    }
    return {
      status: "error",
      message: "The password could not be saved. Request a new recovery link and try again.",
    };
  }

  await supabase.auth.signOut();
  redirect("/login?password=updated");
}
