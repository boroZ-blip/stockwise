import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "ghost";

// Radius 12 and Inter SemiBold 16 come from the exports; secondary is a white
// surface with a 1 px sw/border.
//
// Heights are separate from the variants because the approved sources disagree
// on the auth button: the 2x A01/A02 exports measure 52 px, COMPONENT_INVENTORY
// records 48 px and the earlier Phase 1.5 review recorded 54 px. The auth submit
// path uses the measured 52 px (Stage 2, VQ-02); every other control keeps the
// 54 px it was reviewed with.
const HEIGHTS = {
  default: "min-h-[54px]",
  auth: "min-h-[52px]",
  /** Row and card actions keep the 44 px touch target (SW-UIX-27). */
  compact: "min-h-[44px]",
} as const;

export type ButtonHeight = keyof typeof HEIGHTS;

// A disabled control must not wear the primary fill (Wave 5C, A-05): at 60 %
// brand it still read as an available action. It now returns to the neutral
// `chip` surface with `muted` text, which is the same treatment the AI composer's
// send button already used, and keeps the text at 4.6:1 on the chip tint.
const VARIANTS: Record<Variant, string> = {
  primary:
    "bg-brand text-white hover:bg-brand-strong active:bg-brand-strong disabled:bg-chip disabled:text-muted",
  secondary:
    "border border-line bg-surface text-ink hover:bg-chip active:bg-chip disabled:border-line disabled:bg-surface disabled:text-muted",
  ghost:
    "text-brand hover:bg-brand-soft active:bg-brand-soft/70 disabled:text-muted disabled:hover:bg-transparent",
};

export function buttonClasses(
  variant: Variant = "primary",
  extra = "",
  height: ButtonHeight = "default",
) {
  return [
    "inline-flex items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold",
    HEIGHTS[height],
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
