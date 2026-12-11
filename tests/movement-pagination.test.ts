import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  MOVEMENT_HISTORY_LIMIT,
  filterMovementsByWindow,
  pageMovements,
} from "@/lib/inventory/movement-paging";
import type { StockMovement } from "@/lib/inventory/movements";
import {
  businessDayEndIsoFromKey,
  businessDayStartIsoFromKey,
} from "@/lib/time/business-time";

/**
 * Wave 6, 6B-5 — movement history window and paging (FR-080).
 *
 * The read RPC still returns the newest 500 rows and has no date or cursor
 * argument, so the window and the paging are applied in the application. These
 * tests pin the Manila day boundaries, the keyset behaviour and the quantity that
 * must stay exactly as recorded. The prepared migration is pinned by text.
 */

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

function movement(overrides: Partial<StockMovement> & { movementId: string }): StockMovement {
  return {
    productId: "7",
    productName: "Vape Device X",
    productVariant: "Black",
    movementType: "received",
    quantity: 10,
    movementDatetime: "2026-12-10T02:00:00Z",
    recordedBy: "u-1",
    recordedByLabel: "owner",
    reason: null,
    ...overrides,
  };
}

const DAY_START = businessDayStartIsoFromKey("2026-12-10")!;
const DAY_END = businessDayEndIsoFromKey("2026-12-10")!;

describe("the Manila day window", () => {
  it("is midnight to midnight in Asia/Manila", () => {
    expect(DAY_START).toBe("2026-12-09T16:00:00.000Z");
    expect(DAY_END).toBe("2026-12-10T15:59:59.999Z");
  });

  it("includes both edges and the early morning", () => {
    const rows = [
      movement({ movementId: "1", movementDatetime: "2026-12-09T15:59:59.999Z" }),
      movement({ movementId: "2", movementDatetime: DAY_START }),
      movement({ movementId: "3", movementDatetime: "2026-12-09T16:30:00Z" }),
      movement({ movementId: "4", movementDatetime: DAY_END }),
      movement({ movementId: "5", movementDatetime: "2026-12-10T16:00:00Z" }),
    ];
    const kept = filterMovementsByWindow(rows, DAY_START, DAY_END);
    expect(kept.map((row) => row.movementId)).toEqual(["2", "3", "4"]);
  });

  it("passes everything through when no bound is given", () => {
    const rows = [movement({ movementId: "1" }), movement({ movementId: "2" })];
    expect(filterMovementsByWindow(rows, null, null)).toHaveLength(2);
    expect(filterMovementsByWindow(rows, DAY_START, null)).toHaveLength(2);
  });

  it("drops a row whose timestamp cannot be read", () => {
    const rows = [movement({ movementId: "1", movementDatetime: "not-a-date" })];
    expect(filterMovementsByWindow(rows, DAY_START, DAY_END)).toEqual([]);
  });

  it("keeps a negative quantity exactly as recorded", () => {
    const rows = [movement({ movementId: "1", quantity: -3, movementType: "damaged" })];
    expect(filterMovementsByWindow(rows, null, null)[0].quantity).toBe(-3);
  });
});

describe("keyset paging over the loaded window", () => {
  const rows = Array.from({ length: 5 }, (_, index) =>
    movement({
      movementId: String(5 - index),
      movementDatetime: `2026-12-10T0${5 - index}:00:00Z`,
    }),
  );

  it("returns the first page and offers more", () => {
    const page = pageMovements(rows, null, 2);
    expect(page.rows.map((row) => row.movementId)).toEqual(["5", "4"]);
    expect(page.hasMore).toBe(true);
    expect(page.nextCursor).toEqual({ at: rows[1].movementDatetime, id: "4" });
    expect(page.cursorFound).toBe(true);
  });

  it("continues after the cursor without a repeat", () => {
    const page = pageMovements(rows, { at: rows[1].movementDatetime, id: "4" }, 2);
    expect(page.rows.map((row) => row.movementId)).toEqual(["3", "2"]);
    expect(page.hasMore).toBe(true);
  });

  it("reaches the oldest row and stops", () => {
    const page = pageMovements(rows, { at: rows[3].movementDatetime, id: "2" }, 2);
    expect(page.rows.map((row) => row.movementId)).toEqual(["1"]);
    expect(page.hasMore).toBe(false);
    expect(page.nextCursor).toBeNull();
  });

  it("falls back to the first page when the cursor is not in the window", () => {
    const page = pageMovements(rows, { at: "2020-01-01T00:00:00Z", id: "999" }, 2);
    expect(page.rows.map((row) => row.movementId)).toEqual(["5", "4"]);
    expect(page.cursorFound).toBe(false);
  });

  it("never returns a duplicate id across pages", () => {
    const seen: string[] = [];
    let cursor: { at: string; id: string } | null = null;
    for (let step = 0; step < 5; step += 1) {
      const page = pageMovements(rows, cursor, 2);
      seen.push(...page.rows.map((row) => row.movementId));
      cursor = page.nextCursor;
      if (cursor === null) break;
    }
    expect(seen).toEqual(["5", "4", "3", "2", "1"]);
    expect(new Set(seen).size).toBe(seen.length);
  });
});

describe("the movement screen", () => {
  const page = read("src/app/inventory/movements/page.tsx");
  const component = read("src/components/inventory/movement-history.tsx");

  it("reads the newest window and states its limit", () => {
    expect(page).toContain("listMovements(MOVEMENT_HISTORY_LIMIT)");
    expect(page).toContain("MOVEMENT_HISTORY_LIMIT");
    expect(MOVEMENT_HISTORY_LIMIT).toBe(500);
  });

  it("filters and pages with the shared rules", () => {
    expect(page).toContain("filterMovementsByWindow");
    expect(page).toContain("pageMovements");
    expect(page).toContain("businessDayStartIsoFromKey");
    expect(page).toContain("businessDayEndIsoFromKey");
    expect(page).not.toContain("T00:00:00Z");
  });

  it("keeps the Cashier restriction", () => {
    expect(page).toContain("canReadInventoryHistory(account.role)");
  });

  it("shows quantity as recorded, with no sign applied by the UI", () => {
    expect(component).toContain("formatQuantity(movement.quantity)");
    expect(component).not.toContain("Math.abs(");
    expect(component).not.toContain("-movement.quantity");
  });

  it("links pages through the shared cursor", () => {
    expect(page).toContain("nextPageLink");
    expect(page).toContain("parseCursor");
  });
});

describe("the prepared migration", () => {
  const sql = read("supabase/migrations/20261210120000_wave6_movement_history_paging.sql");
  const sqlNoComments = sql.replace(/--[ \t].*$/gm, "");

  it("replaces the two-argument signature with the six-argument one", () => {
    expect(sqlNoComments).toContain("drop function if exists public.list_stock_movements(integer, bigint);");
    expect(sqlNoComments).toContain("p_from timestamptz default null");
    expect(sqlNoComments).toContain("p_to timestamptz default null");
    expect(sqlNoComments).toContain("p_before_movement_id bigint default null");
  });

  it("keeps the role gate exactly", () => {
    expect(sqlNoComments).toContain("if not public.is_active_account() then");
    expect(sqlNoComments).toContain("v_role not in ('Owner', 'Manager', 'Inventory Staff') then");
    expect(sqlNoComments).toContain("errcode = '42501'");
  });

  it("uses a keyset tuple comparison, not an offset", () => {
    expect(sqlNoComments).toContain(
      "(sm.movement_datetime, sm.movement_id) < (p_before_datetime, p_before_movement_id)",
    );
    expect(sqlNoComments).not.toContain("offset ");
  });

  it("keeps the projection and the clamp unchanged", () => {
    expect(sqlNoComments).toContain("least(coalesce(p_limit, 100), 500)");
    expect(sqlNoComments).toContain("sm.reason");
    expect(sqlNoComments).not.toContain("sm.supplier");
    expect(sqlNoComments).not.toContain("sm.purchase_cost");
    expect(sqlNoComments).not.toContain("sm.reference_number");
  });

  it("changes no table, column, policy or grant", () => {
    expect(sqlNoComments).not.toContain("alter table");
    expect(sqlNoComments).not.toContain("create table");
    expect(sqlNoComments).not.toContain("drop policy");
    expect(sqlNoComments).not.toContain("create policy");
    expect(sqlNoComments).not.toContain("grant select");
  });
});
