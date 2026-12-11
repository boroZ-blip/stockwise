import { formatPeso } from "@/lib/inventory/model";
import type { ReportPoint, ReportSeries } from "@/lib/reports/series";

const BAR_AREA_PX = 64;
const MIN_BAR_PX = 3;

/**
 * Sales by day, by week or by month, as columns (Wave 5B, regrouped in Wave 5C).
 *
 * Columns, not a line: the data is a total per calendar bucket and most days in
 * a small store have no sale at all. A line would join zeros and imply a trend;
 * a column per bucket shows an empty bucket as an empty slot.
 *
 * Scale, labels and accessibility:
 *  - heights are proportional to the largest bucket in the period, which is
 *    stated in the caption;
 *  - up to seven buckets every bucket is labelled (`Sun 6`, `1–7 Dec`);
 *  - after that the axis prints fewer labels: day buckets keep every other day,
 *    while week and month buckets print only the month boundaries, so a long
 *    range still reads as a timeline;
 *  - with more than 10 buckets the value label is dropped (there is no room for
 *    it) but every bucket keeps an `sr-only` sentence, so no figure is lost;
 *  - a period with no sales says so in words instead of drawing an empty chart.
 *
 * The grain is never guessed by the reader: the caller's caption and title state
 * it, and the component only draws what the series already computed.
 *
 * Server-rendered divs: no canvas, no chart library, no client JavaScript.
 */
export function DayBars({
  series,
  title,
  caption,
}: {
  series: ReportSeries;
  title: string;
  caption: string;
}) {
  const max = series.points.reduce((highest, point) => Math.max(highest, point.value), 0);
  const showValues = series.points.length <= 10;
  const dense = series.points.length > 7;
  const dayStride = series.points.length > 14 ? 2 : 1;

  /** The axis text for one bucket: full labels when there is room, else markers. */
  function axisLabel(index: number, point: ReportPoint): string {
    if (!dense) return point.label;
    if (series.grain === "day") return index % dayStride === 0 ? point.axis : "";
    return point.boundary ? point.axis : "";
  }

  return (
    <figure className="mt-3 rounded-xl border border-line bg-surface p-4">
      <figcaption className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-semibold leading-5 text-ink">{title}</span>
        <span className="text-xs leading-4 text-muted tabular-nums">
          {formatPeso(series.total)}
        </span>
      </figcaption>

      {series.total === 0 ? (
        <p className="mt-2 text-sm leading-5 text-body">
          No sales were recorded in this range, so there is no shape to draw.
        </p>
      ) : (
        <ul className="mt-2 flex items-end gap-1">
          {series.points.map((point, index) => {
            const height =
              max > 0
                ? Math.max(MIN_BAR_PX, Math.round((point.value / max) * BAR_AREA_PX))
                : MIN_BAR_PX;
            const tone = point.count > 0 ? "bg-brand/60" : "bg-line";

            return (
              <li key={point.key} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                {/* An empty bucket is drawn as an empty slot, so it needs no ₱0
                    label; the caption already says how many buckets had sales. */}
                {showValues && point.count > 0 ? (
                  <span aria-hidden="true" className="text-[10px] leading-none text-body tabular-nums">
                    {formatPeso(point.value)}
                  </span>
                ) : showValues ? (
                  <span aria-hidden="true" className="text-[10px] leading-none text-transparent">
                    ·
                  </span>
                ) : null}
                <span
                  aria-hidden="true"
                  className="flex w-full items-end justify-center"
                  style={{ height: BAR_AREA_PX }}
                >
                  <span className={`w-full max-w-[28px] rounded-t ${tone}`} style={{ height }} />
                </span>
                <span aria-hidden="true" className="whitespace-nowrap text-[10px] leading-none text-muted">
                  {axisLabel(index, point)}
                </span>
                <span className="sr-only">
                  {`${point.longLabel}: ${formatPeso(point.value)}, ${point.count} ${
                    point.count === 1 ? "sale" : "sales"
                  }`}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <p className="mt-2 text-xs leading-4 text-muted">{caption}</p>
    </figure>
  );
}

/**
 * Ranked horizontal bars (Wave 5B, C6).
 *
 * Used for product performance and the payment mix. The bar encodes the value
 * printed beside it, so the rank, the sort and the emphasised figure are the
 * same measure. `label` and `detail` are text, not colour, so a row is readable
 * without seeing the bar.
 */
export function BarList({
  items,
  emptyMessage,
}: {
  items: readonly { key: string; label: string; detail: string; value: number; valueText: string }[];
  emptyMessage: string;
}) {
  const max = items.reduce((highest, item) => Math.max(highest, item.value), 0);

  if (items.length === 0) {
    return <p className="mt-3 text-sm leading-5 text-body">{emptyMessage}</p>;
  }

  return (
    <ul className="mt-3 space-y-3">
      {items.map((item) => (
        <li key={item.key}>
          <div className="flex items-baseline justify-between gap-3">
            <p className="min-w-0 truncate text-sm font-semibold leading-5 text-ink">{item.label}</p>
            <p className="shrink-0 text-sm font-semibold leading-5 text-ink tabular-nums">
              {item.valueText}
            </p>
          </div>
          <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-chip">
            <div
              className="h-full rounded-full bg-brand/60"
              style={{ width: `${max > 0 ? Math.max(2, Math.round((item.value / max) * 100)) : 0}%` }}
            />
          </div>
          <p className="mt-0.5 text-xs leading-4 text-muted">{item.detail}</p>
        </li>
      ))}
    </ul>
  );
}
