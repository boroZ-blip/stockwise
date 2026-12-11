/**
 * Movement history window and paging (Wave 6, 6B-5 / FR-080).
 *
 * The read RPC available today (`list_stock_movements(p_limit, p_product_id)`)
 * returns the newest rows only, clamped to 500, with no date and no cursor
 * argument. The migration that adds both is prepared in
 * `supabase/migrations/20261210120000_wave6_movement_history_paging.sql` and is
 * NOT applied, so this module works on the rows the current database can return.
 *
 * Consequence, stated on the screen as well: the history is reviewable back to
 * the oldest of the newest 500 movements. When the migration is approved and
 * applied, `listMovementHistoryWindow()` in `movements.ts` switches to the
 * server-side window and these helpers become a thin pass-through; nothing in
 * the screen changes.
 *
 * Pure module: no Supabase, React or DOM access.
 */

import type { StockMovement } from "@/lib/inventory/movements";
import type { PageCursor } from "@/lib/pagination/cursor";

/**
 * Largest window the movement read can return today.
 *
 * The RPC clamps `p_limit` to 500 server-side, so asking for more changes
 * nothing. Wave 6 (6B-5) reads this window and pages it here, because the date
 * and cursor arguments live in a migration that is prepared but not applied
 * (`20261210120000_wave6_movement_history_paging.sql`).
 *
 * When that migration is applied, `src/lib/inventory/movements.ts` can pass
 * `p_from`, `p_to`, `p_before_datetime` and `p_before_movement_id` instead, and
 * these helpers become a thin pass-through. The screen does not change.
 */
export const MOVEMENT_HISTORY_LIMIT = 500;

/**
 * Keep only the movements inside an inclusive [fromIso, toIso] instant range.
 * A null bound means "no bound on that side".
 */
export function filterMovementsByWindow(
  movements: readonly StockMovement[],
  fromIso: string | null,
  toIso: string | null,
): StockMovement[] {
  if (fromIso === null && toIso === null) return [...movements];
  const from = fromIso === null ? null : new Date(fromIso).getTime();
  const to = toIso === null ? null : new Date(toIso).getTime();

  return movements.filter((movement) => {
    const at = new Date(movement.movementDatetime).getTime();
    if (!Number.isFinite(at)) return false;
    if (from !== null && Number.isFinite(from) && at < from) return false;
    if (to !== null && Number.isFinite(to) && at > to) return false;
    return true;
  });
}

export type MovementPage = {
  rows: StockMovement[];
  hasMore: boolean;
  /** Cursor of the last rendered row, or null when there is nothing more. */
  nextCursor: PageCursor | null;
  /** False when the supplied cursor was not found in this window. */
  cursorFound: boolean;
};

/**
 * One page of an already-loaded, newest-first window.
 *
 * Keyset, not offset: the cursor names the last row of the previous page, so a
 * movement recorded between two requests cannot shift the reader onto a row they
 * already saw. A cursor that is no longer in the window (for example after 500
 * newer movements arrived) falls back to the first page and says so.
 */
export function pageMovements(
  movements: readonly StockMovement[],
  cursor: PageCursor | null,
  pageSize: number,
): MovementPage {
  const size = Math.max(1, Math.floor(pageSize));
  let start = 0;
  let cursorFound = cursor === null;

  if (cursor !== null) {
    const index = movements.findIndex(
      (movement) =>
        movement.movementId === cursor.id && movement.movementDatetime === cursor.at,
    );
    if (index >= 0) {
      start = index + 1;
      cursorFound = true;
    }
  }

  const rows = movements.slice(start, start + size);
  const hasMore = movements.length > start + rows.length;
  const last = rows.length > 0 ? rows[rows.length - 1] : null;

  return {
    rows,
    hasMore,
    nextCursor:
      hasMore && last !== null
        ? { at: last.movementDatetime, id: last.movementId }
        : null,
    cursorFound,
  };
}
