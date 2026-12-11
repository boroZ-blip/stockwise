import type { ReactNode } from "react";

/**
 * Stockwise brand mark and wordmark (audit §8, approved direction).
 *
 * The Figma file contains no logo asset, so this is the approved reconstruction
 * and not a traced export: a 40 px rounded square in `sw/primary` with a white
 * simplified carton outline. The outline keeps the geometry of the exported
 * `icon-package` vector (box body, lid seam, centre seam) and drops the extra
 * detail that would blur at 24 px. No gradient, shadow, AI motif or second
 * colour is used; the literal teal stays with the dashboard inventory icon.
 *
 * Every screen that shows the brand uses these components, so the mark and the
 * wordmark cannot drift apart.
 */

/** The 40 px mark: brand-blue tile, radius 12, white carton outline. */
export function StockwiseMark({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={[
        "inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="#ffffff"
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="size-6"
      >
        <path d="M20.5 8.1 12 3.25 3.5 8.1v7.8L12 20.75l8.5-4.85z" />
        <path d="M3.7 8.05 12 12.8l8.3-4.75" />
        <path d="M12 20.75v-7.95" />
      </svg>
    </span>
  );
}

/** The wordmark on its own: Inter Bold, 28 px, ink, −0.01em. */
export function StockwiseWordmark() {
  return (
    <span className="text-[28px] font-bold leading-tight tracking-[-0.01em] text-ink">
      Stockwise
    </span>
  );
}

/**
 * The approved vertical lock-up: mark, a 12 px gap, then the wordmark.
 * A tagline is deliberately not part of the lock-up; it stays outside it.
 */
export function StockwiseLockUp({ after }: { after?: ReactNode }) {
  return (
    <div className="flex flex-col items-center">
      <StockwiseMark />
      <div className="mt-3">
        <StockwiseWordmark />
      </div>
      {after}
    </div>
  );
}
