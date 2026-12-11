"use client";

import Link from "next/link";
import { useState } from "react";

import { ListIcon } from "@/components/ui/section-icons";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDayMonthYear } from "@/lib/format-date";
import { formatQuantity } from "@/lib/inventory/model";
import {
  MOVEMENT_FILTERS,
  MOVEMENT_TYPE_LABEL,
  MOVEMENT_TYPE_TONE,
  filterMovements,
  type MovementFilter,
} from "@/lib/inventory/movement-view";
import type { StockMovement } from "@/lib/inventory/movements";
import { plural } from "@/lib/plural";

/**
 * Stock movement history (SW-UIX-12).
 *
 * Read-only. The page has already loaded one page of movements through the
 * role-gated `list_stock_movements()` RPC, so the type filter and "Load more"
 * work on those rows only: no extra query, no new endpoint and no wider read.
 * The stored type and quantity are shown as recorded.
 *
 * There is no heading here: the page title (or the parent section on Reports)
 * already names the list, so a second heading would only repeat it (SW-UIX-14).
 */

const PAGE_SIZE = 20;

export function MovementHistory({
  movements,
  hasMore = false,
  olderHref = null,
  newestHref = null,
  rangeLabel = null,
  windowNote = null,
  emptyTitle,
  emptyDescription,
}: {
  movements: StockMovement[];
  /** True when the page has more movements beyond the ones handed in. */
  hasMore?: boolean;
  olderHref?: string | null;
  newestHref?: string | null;
  rangeLabel?: string | null;
  windowNote?: string | null;
  emptyTitle?: string;
  emptyDescription?: string;
}) {
  const [filter, setFilter] = useState<MovementFilter>("all");
  const [limit, setLimit] = useState(PAGE_SIZE);

  if (movements.length === 0) {
    return (
      <EmptyState
        icon={ListIcon}
        title={emptyTitle ?? "No movements recorded"}
        description={
          emptyDescription ??
          "No stock movements have been recorded yet. Movements appear here when stock is received, damaged, missing, sold, or adjusted through the approved workflow."
        }
      />
    );
  }

  const filtered = filterMovements(movements, filter);
  const visible = filtered.slice(0, limit);
  const remaining = filtered.length - visible.length;

  return (
    <section aria-label="Stock movements">
      <div role="group" aria-label="Filter by movement type" className="flex flex-wrap gap-2">
        {MOVEMENT_FILTERS.map((chip) => {
          const active = chip.id === filter;
          return (
            <button
              key={chip.id}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setFilter(chip.id);
                setLimit(PAGE_SIZE);
              }}
              className={[
                "inline-flex min-h-[44px] items-center rounded-full border px-4 text-sm font-medium transition-colors",
                active
                  ? "border-brand bg-brand-soft text-brand"
                  : "border-line bg-surface text-body hover:bg-chip",
              ].join(" ")}
            >
              {chip.label}
            </button>
          );
        })}
      </div>

      {visible.length === 0 ? (
        <EmptyState
          className="mt-3"
          level={3}
          icon={ListIcon}
          title="No movements in this view"
          description={`Nothing loaded matches the ${
            filter === "all"
              ? "selected"
              : MOVEMENT_FILTERS.find((chip) => chip.id === filter)?.label.toLowerCase()
          } type. Choose another type to see more.`}
        />
      ) : (
        <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface px-4">
          {visible.map((movement) => (
            <li key={movement.movementId} className="py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <span
                    className={[
                      "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium",
                      MOVEMENT_TYPE_TONE[movement.movementType],
                    ].join(" ")}
                  >
                    {MOVEMENT_TYPE_LABEL[movement.movementType]}
                  </span>
                  <p className="mt-1 text-base font-semibold leading-5 text-ink">
                    {movement.productName}
                  </p>
                  <p className="mt-0.5 text-sm leading-5 text-body">
                    {movement.productVariant ? `${movement.productVariant} • ` : ""}
                    {formatQuantity(movement.quantity)}{" "}
                    {plural(movement.quantity, "unit")}
                  </p>
                  <p className="mt-0.5 text-sm leading-5 text-muted">
                    Recorded by: {movement.recordedByLabel}
                  </p>
                  {movement.reason ? (
                    <p className="mt-0.5 text-sm leading-5 text-body">Reason: {movement.reason}</p>
                  ) : null}
                </div>
                <time
                  dateTime={movement.movementDatetime}
                  className="shrink-0 text-sm leading-5 text-body"
                >
                  {formatDayMonthYear(movement.movementDatetime)}
                </time>
              </div>
            </li>
          ))}
        </ul>
      )}

      {remaining > 0 ? (
        <button
          type="button"
          onClick={() => setLimit((current) => current + PAGE_SIZE)}
          className="mt-3 inline-flex min-h-[48px] w-full items-center justify-center rounded-xl border border-brand bg-surface px-4 text-base font-semibold text-brand transition-colors hover:bg-brand-soft"
        >
          Load {Math.min(PAGE_SIZE, remaining)} more
        </button>
      ) : null}

      {olderHref !== null || newestHref !== null || windowNote !== null ? (
        <div className="mt-3">
          <p className="text-sm leading-5 text-body">
            Showing {formatQuantity(visible.length)} of {formatQuantity(filtered.length)} loaded{" "}
            {plural(filtered.length, "movement")}
            {rangeLabel === null ? "" : ` in ${rangeLabel}`}.
          </p>
          {windowNote === null ? null : (
            <p className="mt-1 text-xs leading-4 text-muted">{windowNote}</p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            {olderHref === null ? null : (
              <Link
                href={olderHref}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-xl border border-brand bg-surface px-4 text-base font-semibold text-brand transition-colors hover:bg-brand-soft"
              >
                Older movements
              </Link>
            )}
            {newestHref === null ? null : (
              <Link
                href={newestHref}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-xl border border-line bg-surface px-4 text-base font-semibold text-ink transition-colors hover:bg-chip"
              >
                Newest movements
              </Link>
            )}
          </div>
          {hasMore ? null : (
            <p className="mt-2 text-xs leading-4 text-muted">
              The oldest movement in this window is on this page.
            </p>
          )}
        </div>
      ) : null}
    </section>
  );
}
