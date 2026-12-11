import type { StockSummary } from "@/lib/dashboard/summary";
import { plural } from "@/lib/plural";

const TONES = {
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
} as const;

/**
 * One 100 % bar for the three stock states (Wave 5A).
 *
 * The segments are sized by the counts the page already computed, so the bar
 * cannot disagree with the figures beside it. It is decorative for assistive
 * technology and carries the same facts in words through `role="img"` and
 * `aria-label`; the visible counts and labels sit outside this component.
 *
 * A zero-count state is not drawn (a 0 % segment would be invisible anyway) and
 * the bar falls back to the neutral `chip` track, which reads as "nothing to
 * show" rather than as an empty success.
 */
export function StockStatusBar({ summary }: { summary: StockSummary }) {
  const segments = [
    { key: "in", count: summary.inStock, tone: TONES.success },
    { key: "low", count: summary.low, tone: TONES.warning },
    { key: "out", count: summary.out, tone: TONES.danger },
  ];

  const label =
    summary.total === 0
      ? "No products recorded"
      : `${summary.total} ${plural(summary.total, "product")}: ${summary.inStock} in stock, ${summary.low} low stock, ${summary.out} out of stock`;

  return (
    <div
      role="img"
      aria-label={label}
      className="flex h-2 w-full overflow-hidden rounded-full bg-chip"
    >
      {segments.map((segment) =>
        segment.count > 0 ? (
          <span
            key={segment.key}
            className={`h-full ${segment.tone}`}
            style={{ flexGrow: segment.count, flexBasis: 0 }}
          />
        ) : null,
      )}
    </div>
  );
}
