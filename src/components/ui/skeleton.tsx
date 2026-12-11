import type { ReactNode } from "react";

/**
 * Loading skeleton primitives (Wave 4).
 *
 * One block (`Skeleton`) and two compositions (`SkeletonList`, `SkeletonScreen`)
 * built from the existing `line` token and the existing `animate-pulse`
 * behaviour. Nothing here draws a number, a name or a row of data: a skeleton
 * must never be mistaken for content. The pulse stops under
 * `prefers-reduced-motion: reduce` through the global rule in `globals.css`.
 *
 * Radius is left to the caller, so a block never fights the default.
 */
export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse bg-line/40 ${className}`.trim()} />;
}

/** Three stacked rows inside a card, matching the list surface around them. */
export function SkeletonList({ rows = 3, className = "" }: { rows?: number; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`divide-y divide-line rounded-xl border border-line bg-surface px-4 ${className}`.trim()}
    >
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="space-y-2 py-3.5">
          <Skeleton className="h-4 w-2/5 rounded-md" />
          <Skeleton className="h-3.5 w-3/4 rounded-md" />
        </div>
      ))}
    </div>
  );
}

/**
 * The loading wrapper. `aria-busy` marks the region as loading, and the
 * `sr-only` label is the only text a screen reader gets — the blocks themselves
 * are `aria-hidden`, so they are never read out as content.
 */
export function SkeletonScreen({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div aria-busy="true" aria-live="polite">
      <div aria-hidden="true" className="space-y-6">
        {children}
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}
