"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { safeRedirectPath } from "@/lib/auth/routes";
import { createClient } from "@/lib/supabase/server";

export type LoginState = { error: string | null; email: string };

const credentialsSchema = z.object({
  email: z.string().trim().min(1).email(),
  password: z.string().min(1),
  next: z.string().optional(),
});

export async function signIn(_prevState: LoginState, formData: FormData): Promise<LoginState> {
  const submittedEmail = formData.get("email");
  const emailValue = typeof submittedEmail === "string" ? submittedEmail : "";

  const parsed = credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    next: formData.get("next") ?? undefined,
  });

  if (!parsed.success) {
    return { error: "Enter your email address and password.", email: emailValue.trim() };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error) {
    // Deliberately generic: never reveal whether the account exists.
    // A01 draws this row as the failed-sign-in state with the email retained.
    // The password is intentionally not returned to the client.
    return { error: "Invalid email or password.", email: parsed.data.email };
  }

  redirect(safeRedirectPath(parsed.data.next));
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
