import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { MovementHistory } from "@/components/inventory/movement-history";
import {
  listMovements,
  listProductMovements,
  toStockMovement,
  MOVEMENT_TYPES,
  type StockMovement,
} from "@/lib/inventory/movements";

const mocks = vi.hoisted(() => ({
  rows: [] as unknown[],
  rpcError: null as { code?: string } | null,
  rpcCalls: [] as Array<{ fn: string; args: unknown }>,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => {
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: () => chain,
        order: () => chain,
        limit: () => chain,
        in: () => Promise.resolve({ data: [] }),
        then: (resolve: (v: unknown) => void) => resolve({ data: [], error: null }),
      };
      return chain;
    },
    rpc: (fn: string, args: unknown) => {
      mocks.rpcCalls.push({ fn, args });
      if (fn === "list_stock_movements") {
        return Promise.resolve({ data: mocks.rows, error: mocks.rpcError ?? null });
      }
      return Promise.resolve({
        data: { product_name: "Vape Device X", variant: "Black" },
        error: null,
      });
    },
  }),
}));

const ROW = {
  movement_id: 1,
  product_id: 7,
  movement_type: "received",
  quantity: 10,
  movement_datetime: "2026-12-06T08:00:00Z",
  recorded_by: "00000000-0000-4000-8000-000000000001",
  reason: null,
  product: { product_name: "Vape Device X", variant: "Black" },
};

function markup(element: ReactElement) {
  return renderToStaticMarkup(element);
}

describe("stock movement row mapping", () => {
  it("maps an approved movement row with variant and attribution", () => {
    expect(toStockMovement(ROW)).toMatchObject({
      movementId: "1",
      productId: "7",
      productName: "Vape Device X",
      productVariant: "Black",
      movementType: "received",
      quantity: 10,
      recordedBy: "00000000-0000-4000-8000-000000000001",
      recordedByLabel: "Recorded user",
    });
  });

  it("accepts every movement type in the schema check", () => {
    for (const type of MOVEMENT_TYPES) {
      expect(toStockMovement({ ...ROW, movement_type: type })).not.toBeNull();
    }
  });

  it("accepts the joined product delivered as an array", () => {
    expect(toStockMovement({ ...ROW, product: [{ product_name: "Vape Device X", variant: "Black" }] })).not.toBeNull();
  });

  it("rejects unknown movement types", () => {
    expect(toStockMovement({ ...ROW, movement_type: "stolen" })).toBeNull();
  });

  it("rejects rows with a missing quantity, product, datetime, or recorder", () => {
    expect(toStockMovement({ ...ROW, quantity: "lots" })).toBeNull();
    expect(toStockMovement({ ...ROW, product: null })).toBeNull();
    expect(toStockMovement({ ...ROW, movement_datetime: "" })).toBeNull();
    expect(toStockMovement({ ...ROW, recorded_by: null })).toBeNull();
  });

  it("trims an empty reason to null and keeps a real one", () => {
    expect(toStockMovement({ ...ROW, reason: "  " })?.reason).toBeNull();
    expect(toStockMovement({ ...ROW, reason: "damaged in transit" })?.reason).toBe("damaged in transit");
  });

  it("preserves quantities exactly as stored (no sign invention)", () => {
    expect(toStockMovement({ ...ROW, quantity: -3 })?.quantity).toBe(-3);
    expect(toStockMovement({ ...ROW, quantity: 0 })?.quantity).toBe(0);
  });
});

describe("movement history surface", () => {
  it("shows an honest empty state", () => {
    const html = markup(createElement(MovementHistory, { movements: [] }));
    expect(html).toContain("No movements recorded");
    // An empty history offers nothing to filter or load.
    expect(html).not.toContain("<button");
  });

  it("renders product, variant, type, quantity, recorder, reason — nothing sensitive", () => {
    const movements: StockMovement[] = [
      {
        movementId: "1",
        productId: "7",
        productName: "Vape Device X",
        productVariant: "Black",
        movementType: "received",
        quantity: 10,
        movementDatetime: "2026-12-06T08:00:00Z",
        recordedBy: "00000000-0000-4000-8000-000000000001",
        recordedByLabel: "owner",
        reason: null,
      },
      {
        movementId: "2",
        productId: "7",
        productName: "Vape Device X",
        productVariant: "Black",
        movementType: "adjustment",
        quantity: -2,
        movementDatetime: "2026-12-06T09:00:00Z",
        recordedBy: "00000000-0000-4000-8000-000000000001",
        recordedByLabel: "owner",
        reason: "count discrepancy",
      },
    ];
    const html = markup(createElement(MovementHistory, { movements }));
    // Wave 2 (SW-UIX-12) shows the readable type label, not the raw enum value.
    expect(html).toContain(">Received<");
    expect(html).toContain(">Adjustment<");
    expect(html).toContain("Vape Device X");
    expect(html).toContain("Black");
    expect(html).toContain("Recorded by");
    expect(html).toContain("count discrepancy");
    // Readable dates replace the raw ISO timestamp on screen (the machine-readable
    // value stays in the <time dateTime> attribute).
    expect(html).toContain("6 Dec 2026");
    expect(html).not.toContain(">2026-12-06");
    expect(html).not.toContain("Supplier");
    expect(html).not.toContain("purchase_cost");
    expect(html).not.toContain("reference_number");
    // Re-targeted: the type filter and "Load more" are view controls, so the rule
    // is "no writable form" rather than "no button element".
    expect(html).toContain('type="button"');
    expect(html).not.toContain("<form");
    expect(html).not.toContain('type="submit"');
  });
});

describe("movement query ordering and scoping (Phase 1 RPC path)", () => {
  it("global history calls the list_stock_movements RPC with the caller limit", async () => {
    mocks.rows = [{ ...ROW }];
    mocks.rpcCalls = [];
    mocks.rpcError = null;
    const result = await listMovements(100);
    expect(result.status).toBe("ok");
    expect(mocks.rpcCalls[0]).toEqual({
      fn: "list_stock_movements",
      args: { p_limit: 100, p_product_id: null },
    });
  });

  it("product history scopes by product_id through the same RPC", async () => {
    mocks.rows = [{ ...ROW }];
    mocks.rpcCalls = [];
    mocks.rpcError = null;
    const result = await listProductMovements("7");
    expect(result.status).toBe("ok");
    expect(mocks.rpcCalls[0]).toEqual({
      fn: "list_stock_movements",
      args: { p_limit: 100, p_product_id: 7 },
    });
  });

  it("returns an error status on a malformed row instead of a partial list", async () => {
    mocks.rows = [{ ...ROW }, { ...ROW, movement_id: 99, quantity: "lots" }];
    mocks.rpcError = null;
    const result = await listMovements();
    expect(result.status).toBe("error");
  });

  it("degrades to error status when the RPC denies the caller (42501 Cashier path)", async () => {
    mocks.rows = [];
    mocks.rpcError = { code: "42501" };
    const result = await listMovements();
    expect(result.status).toBe("error");
    mocks.rpcError = null;
  });

  it("resolves product names via get_product RPC", async () => {
    mocks.rows = [{ ...ROW }];
    mocks.rpcCalls = [];
    mocks.rpcError = null;
    const result = await listMovements();
    expect(result.status).toBe("ok");
    expect(mocks.rpcCalls).toEqual([
      { fn: "list_stock_movements", args: { p_limit: 100, p_product_id: null } },
      { fn: "get_product", args: { p_product_id: 7 } },
    ]);
    if (result.status === "ok") {
      expect(result.movements[0].productName).toBe("Vape Device X");
    }
  });
});
