/**
 * Phase 3.1 regression tests: sellable-stock consistency, quarantine release
 * model, and the delegated request queue.
 *
 * These cover the pure logic and the migration invariants. Live database
 * behaviour is verified separately by the rolled-back probes.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  isLowStock,
  parseProductRpcPayload,
  sellableQuantity,
  toProductSummaryRpc,
} from "@/lib/inventory/model";
import { parseQuarantineLines } from "@/lib/reversals/quarantine";
import { parsePendingRequests } from "@/lib/reversals/requests";

const MIGRATION = readFileSync(
  "supabase/migrations/20261209130000_p31_sellable_and_requests.sql",
  "utf8",
);

const PAYLOAD = {
  product_id: 7,
  product_name: "Glass Tank",
  brand_name: "VaporLab",
  variant: "Standard",
  selling_price: 25,
  recorded_quantity: 10,
  quarantined_quantity: 4,
  low_stock_level: 6,
  is_low_stock: true,
  cost: null,
  supplier: null,
  updated_at: "2026-12-09T00:00:00.000001Z",
};

describe("sellable quantity", () => {
  it("is on-hand minus quarantined", () => {
    expect(sellableQuantity(10, 4)).toBe(6);
    expect(sellableQuantity(10, 0)).toBe(10);
  });

  it("never goes below zero", () => {
    expect(sellableQuantity(3, 5)).toBe(0);
  });

  it("returns zero for non-finite input instead of NaN", () => {
    expect(sellableQuantity(Number.NaN, 1)).toBe(0);
    expect(sellableQuantity(5, Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe("low-stock basis (Phase 3.1)", () => {
  it("uses sellable quantity, so quarantine can trigger a warning", () => {
    // 10 on-hand, 4 quarantined => 6 sellable, level 6 => at the level.
    expect(isLowStock(sellableQuantity(10, 4), 6)).toBe(true);
    // The same product on raw on-hand would not be low.
    expect(isLowStock(10, 6)).toBe(false);
  });

  it("is not low when sellable stock is above the level", () => {
    expect(isLowStock(sellableQuantity(10, 1), 6)).toBe(false);
  });

  it("returns false for non-finite values", () => {
    expect(isLowStock(Number.NaN, 5)).toBe(false);
    expect(isLowStock(5, Number.NaN)).toBe(false);
  });
});

describe("product RPC payload with quarantine", () => {
  it("parses quarantined_quantity and derives sellable", () => {
    const parsed = parseProductRpcPayload(PAYLOAD);
    expect(parsed).not.toBeNull();
    const summary = toProductSummaryRpc(parsed!);
    expect(summary.recordedQuantity).toBe(10);
    expect(summary.quarantinedQuantity).toBe(4);
    expect(summary.sellableQuantity).toBe(6);
    expect(summary.isLowStock).toBe(true);
  });

  it("rejects a payload that omits quarantined_quantity", () => {
    const rest: Record<string, unknown> = { ...PAYLOAD };
    delete rest.quarantined_quantity;
    expect(parseProductRpcPayload(rest)).toBeNull();
  });

  it("rejects a non-numeric quarantined_quantity", () => {
    expect(parseProductRpcPayload({ ...PAYLOAD, quarantined_quantity: "many" })).toBeNull();
  });
});

describe("quarantine release model", () => {
  const ROW = {
    return_line_id: 3,
    return_refund_id: 2,
    product_id: 7,
    product_name: "Glass Tank",
    product_variant: "Standard",
    product_recorded_quantity: 10,
    product_quarantined_quantity: 4,
    quantity: 4,
    sale_id: 8,
    returned_at: "2026-12-09T01:00:00Z",
  };

  it("parses a quarantined line", () => {
    const lines = parseQuarantineLines([ROW]);
    expect(lines).toHaveLength(1);
    expect(lines![0]).toMatchObject({
      returnLineId: "3",
      productName: "Glass Tank",
      quantity: 4,
      productOnHand: 10,
      productQuarantined: 4,
    });
  });

  it("rejects a zero or negative quantity", () => {
    expect(parseQuarantineLines([{ ...ROW, quantity: 0 }])).toBeNull();
  });

  it("rejects a row without a product name", () => {
    expect(parseQuarantineLines([{ ...ROW, product_name: "" }])).toBeNull();
  });

  it("rejects a non-array payload", () => {
    expect(parseQuarantineLines({ rows: [] })).toBeNull();
  });
});

describe("reversal request queue model", () => {
  const ROW = {
    authorization_id: 9,
    kind: "refund",
    sale_id: 8,
    status: "pending",
    requested_by: "00000000-0000-4000-8000-000000000002",
    requested_by_username: "cashier",
    request_datetime: "2026-12-09T01:00:00Z",
    decision_datetime: null,
    request_reason: "Customer changed their mind",
  };

  it("parses a pending request", () => {
    const requests = parsePendingRequests([ROW]);
    expect(requests).toHaveLength(1);
    expect(requests![0]).toMatchObject({
      authorizationId: "9",
      kind: "refund",
      saleId: "8",
      status: "pending",
      requestedByUsername: "cashier",
    });
  });

  it("rejects a row without a kind", () => {
    expect(parsePendingRequests([{ ...ROW, kind: "" }])).toBeNull();
  });

  it("rejects a non-array payload", () => {
    expect(parsePendingRequests(null)).toBeNull();
  });
});

describe("Phase 3.1 migration invariants", () => {
  it("computes is_low_stock from sellable quantity in both read RPCs", () => {
    const matches = MIGRATION.match(
      /'is_low_stock', \(\((?:p|v_row)\.recorded_quantity - (?:p|v_row)\.quarantined_quantity\) <= (?:p|v_row)\.low_stock_level\)/g,
    );
    expect(matches).toHaveLength(2);
    expect(MIGRATION).not.toMatch(/'is_low_stock', \((?:p|v_row)\.recorded_quantity <=/);
  });

  it("exposes quarantined_quantity in both read RPCs", () => {
    expect(MIGRATION.match(/'quarantined_quantity',/g)).toHaveLength(2);
  });

  it("keeps cost Owner-only", () => {
    expect(MIGRATION).toContain("'cost', case when v_role = 'Owner' then");
  });

  it("widens authorization status to allow rejected", () => {
    expect(MIGRATION).toContain("check (status in ('pending', 'approved', 'rejected'))");
  });

  it("restricts reject_reversal to Owner/Manager", () => {
    const body = MIGRATION.slice(MIGRATION.indexOf("create or replace function public.reject_reversal"));
    expect(body).toContain("if v_role not in ('Owner', 'Manager') then");
  });

  it("restricts quarantine listing to Owner/Manager", () => {
    const body = MIGRATION.slice(MIGRATION.indexOf("create or replace function public.list_quarantined_lines"));
    expect(body).toContain("if v_role not in ('Owner', 'Manager') then");
  });

  it("scopes the request queue by role and requester", () => {
    const body = MIGRATION.slice(MIGRATION.indexOf("create or replace function public.list_pending_reversals"));
    expect(body).toContain("v_role in ('Owner', 'Manager')");
    expect(body).toContain("a.requested_by = v_actor");
    // Inventory-adjustment requests are never included.
    expect(body).toContain("a.request_payload ->> 'kind' in ('return', 'cancellation', 'correction')");
  });

  it("does not add a second inventory write path", () => {
    expect(MIGRATION).not.toMatch(/update public\.product/i);
    expect(MIGRATION).not.toMatch(/insert into public\.stock_movement/i);
  });
});
