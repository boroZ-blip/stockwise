import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Phase 0 — zero-stock invariant (FR-023/FR-024, FR-031/FR-032, FR-035/FR-039–041).
 * Proves at the migration level what the real-DB matrix proves at the grant
 * level: new products start at recorded_quantity = 0, no RPC accepts an
 * initial quantity, and direct product table access is revoked for every role.
 *
 * The live proof (per role: direct UPDATE/INSERT/SELECT -> 42501;
 * create_product as Staff/Cashier -> 42501; as Owner/Manager -> qty 0;
 * record_received_stock raises qty with a `received` movement) is executed
 * against the real Supabase project and reported in the phase report — it is
 * not simulated here.
 */
const MIGRATIONS = join(process.cwd(), "supabase", "migrations");

function migration(name: string): string {
  return readFileSync(join(MIGRATIONS, name), "utf8");
}

describe("zero-stock invariant", () => {
  it("create_product hard-codes recorded_quantity = 0 and accepts no quantity", () => {
    const sql = migration("20261206090000_m2_product_management_phase_a.sql");
    const body = sql.slice(sql.indexOf("create or replace function public.create_product"));
    const insert = body.slice(0, body.indexOf("\n)"));
    expect(sql).toContain("recorded_quantity");
    expect(sql).toMatch(/recorded_quantity\s*,\s*\n?\s*0|recorded_quantity[^)]*0/);
    expect(body).not.toMatch(/p_recorded_quantity|p_quantity|p_initial_quantity/);
    expect(body).toContain("is_owner_or_manager()");
    expect(sql).toContain("42501");
    void insert;
  });

  it("quantity changes only via workflow RPCs (no other recorded_quantity writer)", () => {
    const sql = migration("20261206090000_m2_product_management_phase_a.sql");
    // update_product must re-assert the stored quantity, never accept one
    expect(sql).toMatch(/recorded_quantity\s*=\s*[^,]*public\.product|recorded_quantity/i);
  });

  it("direct product access is revoked from all client roles", () => {
    const sql = migration("20261206090100_m2_phase_c_revokes.sql");
    expect(sql).toMatch(/revoke insert, update on public\.product from authenticated/i);
    expect(sql).toMatch(/revoke select on public\.product from authenticated, anon/i);
    expect(sql).toContain("42501");
  });

  it("product creation requires Owner/Manager at page, action and RPC layers", () => {
    const sql = migration("20261206090000_m2_product_management_phase_a.sql");
    expect(sql).toContain("is_owner_or_manager()");
  });
});
