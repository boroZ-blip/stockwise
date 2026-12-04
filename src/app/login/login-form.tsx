"use client";

import { useActionState } from "react";

import { signIn, type LoginState } from "@/app/login/actions";
import { AlertIcon } from "@/components/figma-icons";
import { Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";

const initialState: LoginState = { error: null, email: "" };

export function LoginForm({ next }: { next?: string }) {
  const [state, formAction] = useActionState(signIn, initialState);
  const invalid = Boolean(state.error);

  return (
    <form action={formAction} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="next" value={next ?? ""} />

      <Input
        label="Email address"
        name="email"
        type="email"
        autoComplete="email"
        inputMode="email"
        defaultValue={state.email}
        required
        invalid={invalid}
      />

      <Input
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
        invalid={invalid}
      />

      {state.error ? (
        <p
          role="alert"
          className="flex items-start gap-2 text-sm font-medium leading-5 text-danger"
        >
          <AlertIcon className="mt-px size-[18px] shrink-0" />
          <span>{state.error}</span>
        </p>
      ) : null}

      <SubmitButton pendingLabel="Signing in…" className="w-full">
        Sign In
      </SubmitButton>
    </form>
  );
}
