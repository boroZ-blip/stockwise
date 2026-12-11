/**
 * Phase 2.1 remediation A — purchase cost is Owner-only in stock receiving.
 *
 * The live proof (per role: Manager/Staff receive without a cost, movement
 * stores NULL, existing product cost unchanged, manipulated cost rejected with
 * 42501, idempotent replay still works, Owner receive-with-cost intact) runs
 * against the real Supabase project and is reported in the phase report. This
 * file pins the migration, the application boundary and the rendered form so
 * the regression is caught locally.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ReceivingForm } from "@/components/inventory/receiving-form";

vi.mock("@/app/inventory/movements/actions", () => ({
  recordReceived: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({
    children,
    href,
  }: {
    children?: React.ReactNode;
    href: string;
  }) => createElement("a", { href }, children),
}));

const MIGRATION = readFileSync(
  join(
    process.cwd(),
    "supabase",
    "migrations",
    "20261208110000_receiving_purchase_cost_owner_only.sql",
  ),
  "utf8",
);

const OPTIONS = [{ productId: "7", label: "Vape Device X — Black" }];
const INITIAL = {
  productId: "",
  quantity: "",
  supplier: "",
  purchaseCost: "",
  referenceNumber: "",
  receivedDate: "2026-12-08",
};

function render(showPurchaseCost: boolean): string {
  return renderToStaticMarkup(
    createElement(ReceivingForm, {
      products: OPTIONS,
      productsError: false,
      initial: INITIAL,
      showPurchaseCost,
    }),
  );
}

describe("receiving form (rendered)", () => {
  it("renders the purchase-cost field for the Owner", () => {
    const html = render(true);
    expect(html).toContain("Purchase cost");
    expect(html).toContain("Reference or receipt number");
  });

  it("does not render the purchase-cost field at all for a Manager", () => {
    const html = render(false);
    expect(html).not.toContain("Purchase cost");
    expect(html).not.toContain("purchaseCost");
    expect(html).toContain("Reference or receipt number");
    expect(html).toContain("Quantity received");
    expect(html).toContain("Supplier");
  });
});

describe("receiving migration invariants (remediation A)", () => {
  it("redefines record_received_stock with the Owner gate on purchase cost", () => {
    expect(MIGRATION).toContain(
      "create or replace function public.record_received_stock(",
    );
    expect(MIGRATION).toContain("v_is_owner := public.is_owner();");
  });

  it("rejects a non-Owner purchase cost with 42501", () => {
    expect(MIGRATION).toContain(
      "if p_purchase_cost is not null then\n      raise exception 'Purchase cost is Owner-only (BR-06, D2-1).' using errcode = '42501';",
    );
  });

  it("keeps the Owner range rule unchanged", () => {
    expect(MIGRATION).toContain(
      "if p_purchase_cost is null or p_purchase_cost < 0 or p_purchase_cost > 99999999.99 then",
    );
  });

  it("stores the effective (owner-or-null) cost on the movement and in the audit row", () => {
    expect(MIGRATION).toContain("v_effective_cost := p_purchase_cost;");
    expect(MIGRATION).toContain("v_effective_cost := null;");
    expect(MIGRATION).toContain("null, v_supplier, v_effective_cost, v_reference, v_actor,");
    expect(MIGRATION).toContain("'purchase_cost', v_effective_cost,");
  });

  it("keeps idempotent replay working for null costs (IS NOT DISTINCT FROM)", () => {
    expect(MIGRATION).toContain("sm.purchase_cost is not distinct from v_effective_cost");
    expect(MIGRATION).not.toContain("and sm.purchase_cost = p_purchase_cost");
  });

  it("narrows the received-movement CHECK so a null purchase cost is legal", () => {
    expect(MIGRATION).toContain(
      "drop constraint if exists stock_movement_received_details;",
    );
    expect(MIGRATION).toContain(
      "or (supplier is not null and reference_number is not null)",
    );
    expect(MIGRATION).toMatch(
      /alter table public\.stock_movement\s+add constraint stock_movement_received_details check \(\s*\n\s*movement_type <> 'received'/,
    );
  });

  it("never writes product.cost from receiving", () => {
    expect(MIGRATION).toContain(
      "update public.product p\n  set recorded_quantity = v_after,",
    );
    expect(MIGRATION).not.toMatch(/update public\.product[\s\S]*?cost =/);
  });

  it("keeps the receiving permission for Owner, Manager and Inventory Staff", () => {
    expect(MIGRATION).toContain(
      "if v_role not in ('Owner', 'Manager', 'Inventory Staff') then",
    );
  });

  it("returns no cost in the RPC response payload", () => {
    const finalReturn = MIGRATION.slice(MIGRATION.lastIndexOf("return jsonb_build_object("));
    const end = finalReturn.indexOf(");");
    const block = finalReturn.slice(0, end);
    expect(block).not.toContain("purchase_cost");
    expect(block).toContain("'idempotent_replay', false");
  });

  it("keeps the response payload shape (movement id, quantity, replay flag)", () => {
    for (const key of ["movement_id", "product_id", "quantity", "recorded_quantity", "idempotent_replay"]) {
      expect(MIGRATION).toContain(`'${key}'`);
    }
  });
});
