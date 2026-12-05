"use client";

import { useFormStatus } from "react-dom";

import { buttonClasses, type ButtonHeight } from "@/components/ui/button";

/**
 * Submit control for the auth forms.
 *
 * Defaults to the `auth` height (52 px, measured from the A01/A02 exports).
 */
export function SubmitButton({
  children,
  pendingLabel = "Please wait…",
  variant = "primary",
  height = "auth",
  className = "",
}: {
  children: string;
  pendingLabel?: string;
  variant?: "primary" | "secondary" | "ghost";
  height?: ButtonHeight;
  className?: string;
}) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className={buttonClasses(variant, className, height)}
    >
      {pending ? pendingLabel : children}
    </button>
  );
}
