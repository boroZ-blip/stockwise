"use client";

import { useFormStatus } from "react-dom";

import { buttonClasses } from "@/components/ui/button";

export function SubmitButton({
  children,
  pendingLabel = "Please wait…",
  variant = "primary",
  className = "",
}: {
  children: string;
  pendingLabel?: string;
  variant?: "primary" | "secondary" | "ghost";
  className?: string;
}) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className={buttonClasses(variant, className)}
    >
      {pending ? pendingLabel : children}
    </button>
  );
}
