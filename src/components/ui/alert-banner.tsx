"use client";

import { useEffect, useRef, useState } from "react";

import { AlertIcon, SuccessCheckIcon, WarningIcon } from "@/components/figma-icons";
import { InfoIcon } from "@/components/ui/section-icons";

type Tone = "success" | "error" | "info" | "warning";

/**
 * One feedback pattern for success and error (SW-UIX-22).
 *
 * Every write workflow ends in this banner: same position (first block under the
 * page header), same spacing, same icon geometry, one sentence. The soft tints
 * are the existing token tints — no new colour is introduced.
 *
 * Semantics: success and information are `role="status"`, so they are announced
 * politely after the write; a failure is `role="alert"`, so it interrupts.
 *
 * Dismissal is optional and never automatic: the message stays until the reader
 * closes it, and the close control is a 44 px target with its own label. Pass a
 * changing `key` from the caller when the message can be replaced, so a new
 * message starts expanded again.
 *
 * SW-UIX-32: the banner enters with a fade and a 4 px rise (150 ms) and leaves
 * with a fade (150 ms). Under `prefers-reduced-motion: reduce` both are zeroed
 * by the global rule and the banner is removed in the same click.
 *
 * `focusOnAppear` is for a failure that has no invalid field to point at: the
 * banner takes focus (and is scrolled into view) so the message is not missed.
 * It only runs when the banner appears, never on later renders.
 */
const TONES: Record<
  Tone,
  { role: "status" | "alert"; icon: typeof AlertIcon; box: string; iconColor: string }
> = {
  success: {
    role: "status",
    icon: SuccessCheckIcon,
    box: "bg-success-soft",
    iconColor: "text-success",
  },
  error: { role: "alert", icon: AlertIcon, box: "bg-danger-soft", iconColor: "text-danger" },
  warning: { role: "alert", icon: WarningIcon, box: "bg-warning-soft", iconColor: "text-warning" },
  info: { role: "status", icon: InfoIcon, box: "bg-info-soft", iconColor: "text-info" },
};

const EXIT_MS = 150;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function AlertBanner({
  tone = "success",
  message,
  dismissible = true,
  action,
  focusOnAppear = false,
  className = "",
}: {
  tone?: Tone;
  message: string;
  dismissible?: boolean;
  /** An optional next step (for example "Back to the AI conversation"). */
  action?: React.ReactNode;
  /** Take focus when the banner appears (a form-level failure with no field). */
  focusOnAppear?: boolean;
  className?: string;
}) {
  const [visibility, setVisibility] = useState<"open" | "closing" | "closed">("open");
  const ref = useRef<HTMLDivElement>(null);
  const exitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const node = ref.current;
    if (!focusOnAppear || !node) return;
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: "nearest" });
  }, [focusOnAppear]);

  useEffect(() => {
    return () => {
      if (exitTimer.current) clearTimeout(exitTimer.current);
    };
  }, []);

  if (visibility === "closed") return null;

  const config = TONES[tone];
  const Icon = config.icon;

  function dismiss() {
    if (prefersReducedMotion()) {
      setVisibility("closed");
      return;
    }
    setVisibility("closing");
    exitTimer.current = setTimeout(() => setVisibility("closed"), EXIT_MS);
  }

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role={config.role}
      aria-live={config.role === "alert" ? "assertive" : "polite"}
      className={[
        "flex items-start gap-3 rounded-xl border border-line p-3",
        config.box,
        visibility === "closing" ? "sw-exit" : "sw-enter",
        className,
      ]
        .join(" ")
        .trim()}
    >
      <Icon className={`mt-0.5 size-5 shrink-0 ${config.iconColor}`} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium leading-5 text-ink">{message}</p>
        {action ? <div className="mt-2">{action}</div> : null}
      </div>
      {dismissible ? (
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss message"
          className="-m-1 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-chip"
        >
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="size-4">
            <path
              d="M6 6l12 12M18 6L6 18"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
            />
          </svg>
        </button>
      ) : null}
    </div>
  );
}
