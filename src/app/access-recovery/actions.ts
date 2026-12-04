"use server";

import { z } from "zod";

import { createClient } from "@/lib/supabase/server";

export type RecoveryState = { error: string | null; sent: boolean };

const emailSchema = z.object({
  email: z.string().trim().min(1).email(),
});

/**
 * Requests a Supabase password-recovery email (FR-007).
 *
 * Supabase deliberately answers the same way for unknown addresses, so the
 * screen never reveals whether an account exists. No backend schema, policy or
 * auth architecture is changed here.
 */
export async function requestAccessRecovery(
  _prevState: RecoveryState,
  formData: FormData,
): Promise<RecoveryState> {
  const parsed = emailSchema.safeParse({ email: formData.get("email") });

  if (!parsed.success) {
    return { error: "Enter the email address associated with your account.", sent: false };
  }

  const supabase = await createClient();
  // The recovery link target is the Supabase project's configured Site URL;
  // no request-derived origin is trusted here.
  await supabase.auth.resetPasswordForEmail(parsed.data.email);

  return { error: null, sent: true };
}
