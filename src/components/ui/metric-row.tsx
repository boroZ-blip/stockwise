import type { ReactNode } from "react";

/**
 * Label left, value right (SW-UIX-30 / SW-UIX-39).
 *
 * Money, quantity and totals align into one column so they can be checked
 * quickly at the counter. Values use `ink` and `tabular-nums`; no figure is
 * recalculated here — the caller passes the same value it already computed.
 *
 * Put `MetricRow`s inside a `<dl>` so each label is programmatically tied to
 * its value.
 */
export function MetricRow({
  label,
  value,
  emphasis = false,
  className = "",
}: {
  label: string;
  value: ReactNode;
  /** The row the reader must check first (for example change due). */
  emphasis?: boolean;
  className?: string;
}) {
  return (
    <div className={`flex items-baseline justify-between gap-3 py-1.5 ${className}`.trim()}>
      <dt className="min-w-0 text-sm leading-5 text-body">{label}</dt>
      <dd
        className={[
          "shrink-0 text-right tabular-nums text-ink",
          emphasis ? "text-lg font-bold leading-6" : "text-base font-semibold leading-5",
        ].join(" ")}
      >
        {value}
      </dd>
    </div>
  );
}

/**
 * A single summary figure for a 2×2 metric grid (SW-UIX-39).
 *
 * 13 px label over a 24 px bold value, using the same card surface as the
 * dashboard metric cards.
 */
export function MetricCard({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <p className="text-[13px] font-medium leading-5 text-body">{label}</p>
      <p className="mt-1 text-2xl font-bold leading-8 text-ink tabular-nums">{value}</p>
    </div>
  );
}
