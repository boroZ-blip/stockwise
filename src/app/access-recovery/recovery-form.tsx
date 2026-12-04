"use client";

import Link from "next/link";
import { useActionState } from "react";

import { requestAccessRecovery, type RecoveryState } from "@/app/access-recovery/actions";
import { SuccessCheckIcon } from "@/components/figma-icons";
import { Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";

const initialState: RecoveryState = { error: null, sent: false };

export function RecoveryForm() {
  const [state, formAction] = useActionState(requestAccessRecovery, initialState);

  if (state.sent) {
    // A confirmation state is not drawn in the Figma file. This uses the
    // approved success tint, type and button geometry so the screen stays in
    // the same design language; it is documented in the Phase 1.5 review.
    return (
      <div>
        <div className="rounded-xl bg-success-soft p-4">
          <SuccessCheckIcon />
          <p className="mt-2 text-base font-semibold text-ink">Check your email</p>
          <p className="mt-1 text-sm leading-relaxed text-body">
            If an account exists for that email address, Supabase will send a recovery link. Delivery
            depends on the project&apos;s configured mail settings.
          </p>
        </div>

        <Link
          href="/login"
          className="mt-6 inline-flex min-h-[54px] w-full items-center justify-center rounded-xl border border-line bg-surface px-4 text-base font-semibold text-ink transition-colors hover:bg-chip"
        >
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-5" noValidate>
      <Input
        label="Account Email"
        name="email"
        type="email"
        autoComplete="email"
        inputMode="email"
        placeholder="name@example.com"
        hint="Enter the email associated with your account."
        required
        invalid={Boolean(state.error)}
      />

      {state.error ? (
        <p role="alert" className="text-sm font-medium leading-5 text-danger">
          {state.error}
        </p>
      ) : null}

      <SubmitButton pendingLabel="Sending…" className="w-full">
        Continue
      </SubmitButton>
    </form>
  );
}
