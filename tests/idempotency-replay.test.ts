import { describe, expect, it } from "vitest";

/**
 * Regression coverage for H-1 / M-1 / M-2 — IMPORTANT LABELLING:
 *
 * These tests do NOT touch a database. There is no local Supabase database
 * available in this environment, so concurrent behaviour cannot be proven
 * here. What follows is:
 *   1. a pure-logic simulation of the migration's post-correction ordering
 *      (idempotency compare BEFORE the D8 ceiling; race-path canonical
 *      compare; per-count-line request serialization), and
 *   2. structural assertions over the actual migration source so the
 *      ordering cannot silently regress.
 * Real DB concurrency (two flows holding locks simultaneously) remains
 * inspection-verified only. Any claim of database-proven concurrency would
 * be false — see the final correction report.
 */

import { readFileSync } from "node:fs";

const MIGRATION = readFileSync(
  "supabase/migrations/20261207090000_gap_closure_movements_count_adjust.sql",
  "utf8",
);

function indexOf(haystack: string, needle: string): number {
  const at = haystack.indexOf(needle);
  if (at < 0) throw new Error(`marker not found: ${needle.slice(0, 60)}`);
  return at;
}

// ---------------------------------------------------------------------------
// Simulated record_non_sale_stock_movement (mirrors post-correction order:
// lock -> idempotency compare -> D8 -> insert -> decrement).
// ---------------------------------------------------------------------------

type MovementRow = {
  movementId: number;
  productId: number;
  movementType: string;
  quantity: number;
  reason: string | null;
  clientReference: string;
};

type SimulateResult =
  | { ok: true; movementId: number; recordedQuantity: number; idempotentReplay: boolean }
  | { ok: false; code: "22023" | "40001" };

function simulateNonSale(
  store: { products: Map<number, number>; movements: Map<string, MovementRow>; nextId: number },
  input: { productId: number; movementType: string; quantity: number; reason: string | null; clientReference: string },
): SimulateResult {
  const before = store.products.get(input.productId);
  if (before === undefined) return { ok: false, code: "22023" };

  // Idempotency compare BEFORE D8 (H-1).
  const existing = store.movements.get(input.clientReference);
  if (existing) {
    const identical =
      existing.productId === input.productId &&
      existing.movementType === input.movementType &&
      existing.quantity === -input.quantity &&
      existing.reason === input.reason;
    if (!identical) return { ok: false, code: "40001" };
    return {
      ok: true,
      movementId: existing.movementId,
      recordedQuantity: store.products.get(input.productId) as number,
      idempotentReplay: true,
    };
  }

  // D8 ceiling for NEW movements only.
  if (input.quantity > before) return { ok: false, code: "22023" };

  const movementId = store.nextId++;
  store.movements.set(input.clientReference, {
    movementId,
    productId: input.productId,
    movementType: input.movementType,
    quantity: -input.quantity,
    reason: input.reason,
    clientReference: input.clientReference,
  });
  const after = before - input.quantity;
  store.products.set(input.productId, after);
  return { ok: true, movementId, recordedQuantity: after, idempotentReplay: false };
}

describe("SIMULATED H-1 — damaged 5 from 5, then identical replay", () => {
  it("returns the original as a replay on qty 0 instead of rejecting by D8", () => {
    const store = {
      products: new Map([[7, 5]]),
      movements: new Map<string, MovementRow>(),
      nextId: 1,
    };
    const request = {
      productId: 7,
      movementType: "damaged",
      quantity: 5,
      reason: null,
      clientReference: "ref-5-to-0",
    };

    const first = simulateNonSale(store, request);
    expect(first).toEqual({ ok: true, movementId: 1, recordedQuantity: 0, idempotentReplay: false });
    expect(store.products.get(7)).toBe(0);

    const replay = simulateNonSale(store, request);
    expect(replay).toEqual({ ok: true, movementId: 1, recordedQuantity: 0, idempotentReplay: true });
    expect(store.movements.size).toBe(1);

    // A NEW movement of 1 from 0 must still be rejected by D8.
    const tooMuch = simulateNonSale(store, {
      ...request,
      quantity: 1,
      clientReference: "ref-new",
    });
    expect(tooMuch).toEqual({ ok: false, code: "22023" });

    // A genuinely different payload on the same key must conflict (40001).
    const conflict = simulateNonSale(store, { ...request, quantity: 3 });
    expect(conflict).toEqual({ ok: false, code: "40001" });
  });
});

// ---------------------------------------------------------------------------
// Simulated concurrent-key race resolution (M-1): after a unique-violation,
// the winner is re-read and compared canonically.
// ---------------------------------------------------------------------------

function resolveRace(
  winner: MovementRow,
  input: { productId: number; movementType: string; quantity: number; reason: string | null },
): { replay: boolean } | { code: "40001" } {
  const identical =
    winner.productId === input.productId &&
    winner.movementType === input.movementType &&
    winner.quantity === -input.quantity &&
    winner.reason === input.reason;
  return identical ? { replay: true } : { code: "40001" };
}

describe("SIMULATED M-1 — concurrent same-key requests", () => {
  const winner = {
    movementId: 1,
    productId: 7,
    movementType: "damaged",
    quantity: -5,
    reason: null,
    clientReference: "ref-race",
  };

  it("identical latecomer replays the winner", () => {
    expect(
      resolveRace(winner, { productId: 7, movementType: "damaged", quantity: 5, reason: null }),
    ).toEqual({ replay: true });
  });

  it("different payload on the same key conflicts", () => {
    expect(
      resolveRace(winner, { productId: 7, movementType: "damaged", quantity: 3, reason: null }),
    ).toEqual({ code: "40001" });
    expect(
      resolveRace(winner, { productId: 9, movementType: "damaged", quantity: 5, reason: null }),
    ).toEqual({ code: "40001" });
  });
});

// ---------------------------------------------------------------------------
// Simulated M-2 — requests for one count line serialize; second sees pending.
// ---------------------------------------------------------------------------

describe("SIMULATED M-2 — duplicate pending requests on one count line", () => {
  it("the second concurrent request observes the pending row and conflicts", () => {
    const pendingByLine = new Map<string, string>();
    function request(countLineId: number): "pending" | "40001" {
      const key = `count_line:${countLineId}`;
      if (pendingByLine.has(key)) return "40001";
      pendingByLine.set(key, "pending");
      return "pending";
    }
    expect(request(101)).toBe("pending");
    expect(request(101)).toBe("40001");
    // A different count line is unaffected.
    expect(request(102)).toBe("pending");
  });
});

// ---------------------------------------------------------------------------
// Source-structure guards over the actual migration text.
// ---------------------------------------------------------------------------

describe("migration source ordering guards", () => {
  it("non-sale: idempotency compare precedes the D8 ceiling", () => {
    const lockAt = indexOf(MIGRATION, "for update;\n  if not found then");
    const replayAt = indexOf(MIGRATION, "Idempotent-retry fast path: field-by-field payload compare");
    const d8At = indexOf(MIGRATION, "D8: a NEW movement must not exceed");
    expect(lockAt).toBeLessThan(replayAt);
    expect(replayAt).toBeLessThan(d8At);
  });

  it("non-sale and count exhaustion paths repeat the canonical compare", () => {
    // Both race paths re-run the same comparisons (no unconditional 40001).
    expect(MIGRATION).toContain("a concurrent same-key winner committed");
    expect(MIGRATION).toContain("Re-run the SAME canonical");
    expect(MIGRATION).toContain("count date + sorted product/count line set");
  });

  it("request_adjustment locks the count line FOR UPDATE before the pending check", () => {
    const requestFn = MIGRATION.slice(
      indexOf(MIGRATION, "create or replace function public.request_adjustment"),
      indexOf(MIGRATION, "create or replace function public.approve_adjustment"),
    );
    const lockAt = indexOf(requestFn, "where cl.count_line_id = p_count_line_id\n  for update;");
    const pendingAt = indexOf(requestFn, "An adjustment for this count line is already pending.");
    expect(lockAt).toBeGreaterThan(-1);
    expect(lockAt).toBeLessThan(pendingAt);
  });

  it("approve_adjustment still locks authorization FOR UPDATE first", () => {
    const approveFn = MIGRATION.slice(
      indexOf(MIGRATION, "create or replace function public.approve_adjustment"),
      indexOf(MIGRATION, "create or replace function public.list_adjustment_requests"),
    );
    expect(approveFn).toContain("for update;");
    expect(approveFn).toContain("v_auth.status <> 'pending'");
  });
});
