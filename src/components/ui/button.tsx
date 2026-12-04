import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "ghost";

const VARIANTS: Record<Variant, string> = {
  primary:
    "bg-brand text-white hover:bg-brand-strong active:bg-brand-strong disabled:bg-brand/60",
  secondary:
    "border border-line bg-surface text-ink hover:bg-shell active:bg-line/60 disabled:text-muted",
  ghost: "text-brand hover:bg-brand-soft active:bg-brand-soft/70",
};

export function buttonClasses(variant: Variant = "primary", extra = "") {
  return [
    "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold",
    "transition-colors disabled:cursor-not-allowed",
    VARIANTS[variant],
    extra,
  ]
    .join(" ")
    .trim();
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant };

export function Button({ variant = "primary", className = "", type = "button", ...props }: ButtonProps) {
  return <button type={type} className={buttonClasses(variant, className)} {...props} />;
}
