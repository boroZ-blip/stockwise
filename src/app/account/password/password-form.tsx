"use client";

import { useActionState } from "react";

import { updatePassword, type PasswordState } from "@/app/account/password/actions";
import { Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";

const initialState: PasswordState = { status: "idle" };

/**
 * New-password form (Wave 6, FR-007).
 *
 * Two fields, one primary action. Messages are attached to the field they
 * belong to, and the whole form is a normal server action so it works with the
 * same browser behaviour on a phone and on a desktop.
 */
export function PasswordForm() {
  const [state, formAction] = useActionState(updatePassword, initialState);

  const passwordError =
    state.status === "invalid" && state.field === "password" ? state.message : null;
  const confirmError =
    state.status === "invalid" && state.field === "confirm" ? state.message : null;
  const generalError = state.status === "error" ? state.message : null;

  return (
    <form action={formAction} className="flex flex-col gap-5" noValidate>
      <Input
        label="New password"
        name="password"
        type="password"
        autoComplete="new-password"
        hint="At least 8 characters."
        required
        invalid={passwordError !== null}
      />
      {passwordError ? (
        <p role="alert" className="-mt-3 text-sm font-medium leading-5 text-danger">
          {passwordError}
        </p>
      ) : null}

      <Input
        label="Confirm new password"
        name="confirm"
        type="password"
        autoComplete="new-password"
        required
        invalid={confirmError !== null}
      />
      {confirmError ? (
        <p role="alert" className="-mt-3 text-sm font-medium leading-5 text-danger">
          {confirmError}
        </p>
      ) : null}

      {generalError ? (
        <p role="alert" className="text-sm font-medium leading-5 text-danger">
          {generalError}
        </p>
      ) : null}

      <SubmitButton pendingLabel="Saving…" className="w-full">
        Save new password
      </SubmitButton>
    </form>
  );
}
