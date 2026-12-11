import type { ReactNode } from "react";

/**
 * The product row recipe (SW-UIX-16).
 *
 * Used by the inventory list, the POS picker and the inventory count rows so a
 * long product name behaves the same way everywhere: the name clamps to two
 * lines, the subtitle stays on one line, money sits in a stable right column
 * and the row height no longer jumps between products.
 *
 * The primitive only draws layout. Tap targets, links, stock status and role
 * behaviour stay with the caller, and the whole row is never a single line: two
 * lines are allowed so a real product name is not cut off.
 */
export function ProductRow({
  children,
  trailing,
  className = "",
}: {
  children: ReactNode;
  /** The right column: price, status or an action. */
  trailing?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex min-w-0 items-start justify-between gap-3 ${className}`.trim()}>
      <div className="min-w-0 flex-1">{children}</div>
      {trailing ? <div className="shrink-0 text-right">{trailing}</div> : null}
    </div>
  );
}

/**
 * Name + subtitle (+ optional secondary line) for a product row.
 *
 * `name` clamps at two lines and breaks long words, so a synthetic or very long
 * product name can never stretch the row; `subtitle` is one truncated line.
 * Extra content (availability, recorded quantity, warnings) goes in `children`
 * as secondary lines.
 */
export function ProductRowIdentity({
  name,
  subtitle,
  children,
}: {
  name: string;
  subtitle: string;
  children?: ReactNode;
}) {
  return (
    <>
      <p className="line-clamp-2 break-words text-base font-semibold leading-5 text-ink">{name}</p>
      <p className="mt-0.5 truncate text-sm leading-5 text-body">{subtitle}</p>
      {children}
    </>
  );
}
