import type { Metadata } from "next";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { AlertIcon } from "@/components/figma-icons";
import { MovementDateFilter } from "@/components/inventory/movement-date-filter";
import { MovementHistory } from "@/components/inventory/movement-history";
import { BackLink } from "@/components/ui/back-link";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkButton } from "@/components/ui/link-button";
import { can, canReadInventoryHistory } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { listMovements } from "@/lib/inventory/movements";
import {
  MOVEMENT_HISTORY_LIMIT,
  filterMovementsByWindow,
  pageMovements,
} from "@/lib/inventory/movement-paging";
import { nextPageLink, parseCursor } from "@/lib/pagination/cursor";
import {
  businessDayEndIsoFromKey,
  businessDayStartIsoFromKey,
  formatBusinessDayRange,
  isBusinessDateKey,
} from "@/lib/time/business-time";

export const metadata: Metadata = {
  title: "Stock Movement History",
};

/** Rows per page, server-rendered. The type filter still reveals 20 at a time. */
const PAGE_SIZE = 50;

/**
 * M3 — global stock movement history (read-only).
 *
 * Phase 1 (M-3): general movement history is readable only by Owner, Manager and
 * Inventory Staff — the `list_stock_movements()` RPC denies a Cashier with 42501.
 * Cashier therefore sees the in-app restriction message instead of a data list
 * or a misleading "try again" error; the database is the enforcement point
 * either way. There is no recording form.
 *
 * Wave 6 (6B-5): the screen takes a Philippine business-date range and pages the
 * result with a keyset cursor. Nothing about the stored quantity changes: the
 * row shows the recorded value and the recorded movement type, with no sign
 * invented by the UI.
 *
 * The window is the newest 500 movements, because the date and cursor arguments
 * belong to a migration that is prepared and not applied. That limit is stated
 * on the screen rather than hidden.
 */
export default async function MovementsPage(
  {
    searchParams,
  }: { searchParams?: Promise<{ from?: string; to?: string; before?: string }> } = {},
) {
  const account = await requireAccount();

  if (!can(account.role, "product.view") || !canReadInventoryHistory(account.role)) {
    return (
      <AppShell title="Stock Movement History" subtitle="Stock movements." width="wide">
        <AccessRestricted role={account.role} section="Stock movement history" />
      </AppShell>
    );
  }

  const params = searchParams ? await searchParams : {};
  const fromKey = isBusinessDateKey(params.from) ? params.from : null;
  const toKey = isBusinessDateKey(params.to) ? params.to : null;
  const halfRange = (params.from !== undefined || params.to !== undefined) && (fromKey === null || toKey === null);
  const rangeInvalid = fromKey !== null && toKey !== null && fromKey > toKey;

  const fromIso = fromKey === null ? null : businessDayStartIsoFromKey(fromKey);
  const toIso = toKey === null ? null : businessDayEndIsoFromKey(toKey);

  const result = await listMovements(MOVEMENT_HISTORY_LIMIT);
  const cursor = parseCursor(params.before);

  // A date range only filters when both ends are real. A half range shows the
  // whole window and says so, so the list must not be narrowed by one bound.
  const filterFrom = fromKey !== null && toKey !== null ? fromIso : null;
  const filterTo = fromKey !== null && toKey !== null ? toIso : null;

  const windowed =
    result.status === "ok" ? filterMovementsByWindow(result.movements, filterFrom, filterTo) : [];
  const page =
    result.status === "ok"
      ? pageMovements(windowed, rangeInvalid || halfRange ? null : cursor, PAGE_SIZE)
      : null;

  const olderHref =
    page !== null && page.nextCursor !== null
      ? nextPageLink(
          "/inventory/movements",
          { from: fromKey ?? undefined, to: toKey ?? undefined },
          page.nextCursor,
        )
      : null;

  const rangeLabel =
    fromKey !== null && toKey !== null ? formatBusinessDayRange(fromKey, toKey) : null;

  return (
    <AppShell title="Stock Movement History" subtitle="Recorded stock movements, newest first." width="wide">
      <BackLink href="/inventory" label="Inventory" className="mb-4" />

      <MovementDateFilter fromKey={fromKey} toKey={toKey} />

      {halfRange ? (
        <p role="alert" className="mt-3 rounded-xl bg-warning-soft p-3 text-sm font-medium leading-5 text-warning">
          Enter both dates to filter, using a real calendar date. The full window is shown.
        </p>
      ) : rangeInvalid ? (
        <p role="alert" className="mt-3 rounded-xl bg-warning-soft p-3 text-sm font-medium leading-5 text-warning">
          The start date is after the end date. Choose a valid range.
        </p>
      ) : null}

      <p className="mt-3 text-sm leading-5 text-body">
        {rangeLabel === null ? (
          "Showing movements from the newest recorded entries."
        ) : (
          <>
            Showing <span className="font-semibold text-ink">{rangeLabel}</span> in Philippine time.
          </>
        )}
      </p>

      {result.status === "error" || page === null ? (
        <EmptyState
          icon={AlertIcon}
          title="History unavailable"
          description="The movement history could not be loaded. Check the connection and try again."
          action={
            <LinkButton href="/inventory/movements" variant="secondary" height="compact">
              Try again
            </LinkButton>
          }
        />
      ) : (
        <>
          {cursor !== null && !page.cursorFound ? (
            <p className="mt-3 rounded-xl bg-warning-soft p-3 text-sm font-medium leading-5 text-warning">
              That page link is no longer valid, so the newest entries are shown.
            </p>
          ) : null}

          <div className="mt-3">
            <MovementHistory
              movements={page.rows}
              hasMore={page.hasMore}
              olderHref={olderHref}
              newestHref={cursor === null ? null : "/inventory/movements"}
              rangeLabel={rangeLabel}
              windowNote={`History covers the newest ${MOVEMENT_HISTORY_LIMIT} recorded movements.`}
              emptyTitle={rangeLabel === null ? undefined : "No movements in this range"}
              emptyDescription={
                rangeLabel === null
                  ? undefined
                  : "No stock movement was recorded in the selected dates. Choose another range."
              }
            />
          </div>
        </>
      )}
    </AppShell>
  );
}
