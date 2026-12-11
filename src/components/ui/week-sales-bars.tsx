import type { DayPoint } from "@/lib/dashboard/summary";
import { formatPeso } from "@/lib/inventory/model";

const BAR_AREA_PX = 56;
const MIN_BAR_PX = 3;

/**
 * Seven business days of sales as a compact column chart (Wave 5A).
 *
 * Why columns and not a line: the data is a count per calendar day, and the week
 * is mostly zero days. A line would connect `₱0` to `₱0` and imply a trend that
 * is not there; seven columns show an empty day as an empty slot, which is the
 * honest reading. There is no chart library, no canvas and no client JavaScript:
 * the bars are divs sized from the values the server already computed.
 *
 * Accessibility: every bar's number and weekday labels are `aria-hidden` and
 * each column carries a `sr-only` sentence ("Mon 8: ₱25, 2 sales"), so a screen
 * reader hears the data rather than a decorative shape.
 */
export function WeekSalesBars({ days }: { days: readonly DayPoint[] }) {
  const max = days.reduce((highest, day) => Math.max(highest, day.total), 0);
  const total = Math.round(days.reduce((sum, day) => sum + day.total, 0) * 100) / 100;
  const sellingDays = days.filter((day) => day.count > 0).length;

  const caption =
    sellingDays === 0
      ? "No sales recorded in the last 7 days."
      : `${sellingDays} of the last 7 days had sales · ${formatPeso(total)} total`;

  return (
    <figure className="mt-4 border-t border-line pt-3">
      <figcaption className="flex items-baseline justify-between gap-3">
        <span className="text-xs font-medium leading-4 text-body">Last 7 days</span>
        <span className="text-xs leading-4 text-muted tabular-nums">{formatPeso(total)}</span>
      </figcaption>

      <ul className="mt-2 flex items-end gap-1.5">
        {days.map((day) => {
          const height =
            max > 0 ? Math.max(MIN_BAR_PX, Math.round((day.total / max) * BAR_AREA_PX)) : MIN_BAR_PX;
          const barTone = day.isToday
            ? "bg-brand"
            : day.count > 0
              ? "bg-brand/40"
              : "bg-line";

          return (
            <li key={day.key} className="flex min-w-0 flex-1 flex-col items-center gap-1">
              <span
                aria-hidden="true"
                className={`text-[10px] leading-none tabular-nums ${
                  day.count > 0 ? "text-body" : "text-muted"
                }`}
              >
                {formatPeso(day.total)}
              </span>
              <span
                aria-hidden="true"
                className="flex w-full items-end justify-center"
                style={{ height: BAR_AREA_PX }}
              >
                <span
                  className={`w-full rounded-t ${barTone}`}
                  style={{ height }}
                />
              </span>
              <span
                aria-hidden="true"
                className={`text-[10px] leading-none ${
                  day.isToday ? "font-semibold text-ink" : "text-muted"
                }`}
              >
                {day.weekday}
              </span>
              <span className="sr-only">
                {`${day.weekday} ${day.day}: ${formatPeso(day.total)}, ${day.count} ${
                  day.count === 1 ? "sale" : "sales"
                }${day.isToday ? ", today" : ""}`}
              </span>
            </li>
          );
        })}
      </ul>

      <p className="mt-1.5 text-xs leading-4 text-muted">{caption}</p>
    </figure>
  );
}
