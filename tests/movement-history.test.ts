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
  orders: [] as Array<[string, { ascending: boolean }]>,
  eqs: [] as Array<[string, unknown]>,
  selects: [] as string[],
  rpcCalls: [] as Array<{ fn: string; args: unknown }>,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => {
      const chain: Record<string, unknown> = {
        select: (cols: string) => { mocks.selects.push(cols); return chain; },
        eq: (col: string, val: unknown) => { mocks.eqs.push([col, val]); return chain; },
        order: (col: string, opts: { ascending: boolean }) => { mocks.orders.push([col, opts]); return chain; },
        limit: () => chain,
        in: () => Promise.resolve({ data: [] }),
        then: (resolve: (v: unknown) => void) => resolve({ data: mocks.rows, error: null }),
      };
      return chain;
    },
    rpc: (fn: string, args: unknown) => {
      mocks.rpcCalls.push({ fn, args });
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
    expect(html).toContain("received");
    expect(html).toContain("adjustment");
    expect(html).toContain("Vape Device X");
    expect(html).toContain("Black");
    expect(html).toContain("Recorded by");
    expect(html).toContain("count discrepancy");
    expect(html).not.toContain("Supplier");
    expect(html).not.toContain("purchase_cost");
    expect(html).not.toContain("reference_number");
    expect(html).not.toContain("<button");
  });
});

describe("movement query ordering and scoping", () => {
  it("global history sorts by datetime then movement_id, both descending", async () => {
    mocks.rows = [{ ...ROW }];
    mocks.orders = [];
    const result = await listMovements();
    expect(result.status).toBe("ok");
    expect(mocks.orders[0]).toEqual(["movement_datetime", { ascending: false }]);
    expect(mocks.orders[1]).toEqual(["movement_id", { ascending: false }]);
  });

  it("product history scopes by product_id with the same sort", async () => {
    mocks.rows = [{ ...ROW }];
    mocks.orders = [];
    mocks.eqs = [];
    const result = await listProductMovements("7");
    expect(result.status).toBe("ok");
    expect(mocks.eqs[0]).toEqual(["product_id", "7"]);
    expect(mocks.orders[0]).toEqual(["movement_datetime", { ascending: false }]);
    expect(mocks.orders[1]).toEqual(["movement_id", { ascending: false }]);
  });

  it("returns an error status on a malformed row instead of a partial list", async () => {
    mocks.rows = [{ ...ROW }, { ...ROW, movement_id: 99, quantity: "lots" }];
    mocks.orders = [];
    const result = await listMovements();
    expect(result.status).toBe("error");
  });

  it("does not embed the product table (revoked by M2 Phase C) and resolves names via get_product RPC", async () => {
    mocks.rows = [{ ...ROW }];
    mocks.selects = [];
    mocks.rpcCalls = [];
    const result = await listMovements();
    expect(result.status).toBe("ok");
    expect(mocks.selects.every((s) => !s.includes("product("))).toBe(true);
    expect(mocks.rpcCalls).toEqual([
      { fn: "get_product", args: { p_product_id: 7 } },
    ]);
    if (result.status === "ok") {
      expect(result.movements[0].productName).toBe("Vape Device X");
    }
  });
});
