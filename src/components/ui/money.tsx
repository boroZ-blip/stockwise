import { formatPeso } from "@/lib/inventory/model";

/**
 * Display-only money figure (SW-UIX-07).
 *
 * At display sizes the peso glyph's two crossbars reach into the first digit,
 * so the symbol and the number are drawn as separate spans with a 2 px gap.
 * `tabular-nums` keeps amounts aligned down a column.
 *
 * The value itself is `formatPeso` output, unchanged: no rounding, currency or
 * calculation is altered here. A missing amount still renders as an em dash.
 */
export function Money({ value, className = "" }: { value: number | null; className?: string }) {
  const text = formatPeso(value);
  const base = ["tabular-nums", className].filter(Boolean).join(" ");
  const parts = /^(-?₱)(.+)$/.exec(text);

  if (!parts) {
    return <span className={base}>{text}</span>;
  }

  return (
    <span className={`inline-flex items-baseline gap-[2px] ${base}`}>
      <span>{parts[1]}</span>
      <span>{parts[2]}</span>
    </span>
  );
}
