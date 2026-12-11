import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Phase 1 (M-3) — Cashier direct-API security boundary.
 *
 * The live proof (per role: direct SELECT on the three tables denied;
 * RPC allow/deny matrix; Cashier POS + own sales/receipts intact; anonymous
 * denied) runs against the real Supabase project and is reported in the
 * phase report — it is never simulated here. This test pins the migration
 * and application invariants so regressions are caught locally.
 */
const MIGRATIONS = join(process.cwd(), "supabase", "migrations");

describe("Phase 1 read RPCs", () => {
  const sql = readFileSync(join(MIGRATIONS, "20261208090000_m3_cashier_api_security.sql"), "utf8");

  const sqlNoComments = sql.replace(/--[ \t].*$/gm, "");

  it("defines all three read RPCs as SECURITY DEFINER with pinned search_path", () => {
    for (const fn of ["list_stock_movements", "list_inventory_counts", "get_inventory_count"]) {
      expect(sql).toContain(`function public.${fn}`);
    }
    expect(sql).toMatch(/security definer\s*\n\s*set search_path = pg_catalog/g);
  });

  it("gates every RPC to Owner/Manager/Inventory Staff with 42501", () => {
    const gates = sql.match(/not in \('Owner', 'Manager', 'Inventory Staff'\)/g) ?? [];
    expect(gates.length).toBe(3);
    expect(sql).toMatch(/raise exception 'Not signed in\.' using errcode = '42501'/g);
    expect(sql).toMatch(/is_active_account\(\)/g);
  });

  it("never projects supplier/purchase_cost/reference_number", () => {
    const body = sql.slice(sql.indexOf("create or replace function public.list_stock_movements"));
    const countsBody = sql.slice(body.indexOf("create or replace function public.list_inventory_counts"));
    expect(countsBody).not.toMatch(/supplier|purchase_cost|reference_number/);
  });

  it("grants EXECUTE only to authenticated and revokes the direct SELECT", () => {
    expect(sql).toMatch(/grant execute on function public\.list_stock_movements\(integer, bigint\) to authenticated/);
    expect(sql).toMatch(/grant execute on function public\.list_inventory_counts\(integer\) to authenticated/);
    expect(sql).toMatch(/grant execute on function public\.get_inventory_count\(bigint\) to authenticated/);
    expect(sql).toMatch(/revoke select on public\.stock_movement from authenticated, anon/);
    expect(sql).toMatch(/revoke select on public\.inventory_count from authenticated, anon/);
    expect(sql).toMatch(/revoke select on public\.count_line from authenticated, anon/);
    expect(sql).toContain("drop policy if exists stock_movement_select_active_account");
    expect(sql).toContain("drop policy if exists inventory_count_select_active_account");
    expect(sql).toContain("drop policy if exists count_line_select_active_account");
  });

  it("keeps Cashier POS/own-sale surface untouched (no sale/receipt policy changes)", () => {
    expect(sqlNoComments).not.toMatch(/policy\b[^;]*\bsale\b|grant\b[^;]*\bsale\b/i);
  });
});

describe("Phase 1 application call sites", () => {
  it("no client code reads the three tables directly", () => {
    const files = [
      "src/lib/inventory/movements.ts",
      "src/lib/inventory/count-queries.ts",
      "src/lib/ai/facts.ts",
    ];
    for (const file of files) {
      const raw = readFileSync(join(process.cwd(), file), "utf8"); // strip comments below
      const source = raw.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
      expect(source, file).not.toMatch(/from\(\"stock_movement\"\)|from\(\"inventory_count\"\)|from\(\"count_line\"\)/);
    }
  });

  it("call sites use the new RPC names", () => {
    const movements = readFileSync(join(process.cwd(), "src/lib/inventory/movements.ts"), "utf8");
    const counts = readFileSync(join(process.cwd(), "src/lib/inventory/count-queries.ts"), "utf8");
    const facts = readFileSync(join(process.cwd(), "src/lib/ai/facts.ts"), "utf8");
    expect(movements).toContain('rpc("list_stock_movements"');
    expect(counts).toContain('rpc("list_inventory_counts"');
    expect(counts).toContain('rpc("get_inventory_count"');
    expect(facts).toContain('rpc("list_inventory_counts"');
    expect(facts).toContain('rpc("get_inventory_count"');
  });
});
