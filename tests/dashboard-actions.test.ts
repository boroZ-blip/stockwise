import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { can } from "@/lib/auth/roles";

/**
 * Wave 6, 6A-3 — the Dashboard quick actions.
 *
 * "Inventory Count" used to open the Inventory list, even though the count
 * session screen exists at `/inventory/count`. The destination and the
 * permission that reveals it are pinned here so the stale link cannot return.
 */

const source = readFileSync(join(process.cwd(), "src/app/dashboard/page.tsx"), "utf8");

const quickActions = (() => {
  const start = source.indexOf("const QUICK_ACTIONS");
  const end = source.indexOf("];", start);
  return source.slice(start, end);
})();

describe("dashboard quick actions", () => {
  it("defines the three approved actions", () => {
    expect(quickActions).toContain('label: "New Sale"');
    expect(quickActions).toContain('label: "Add Stock"');
    expect(quickActions).toContain('label: "Inventory Count"');
  });

  it("sends Inventory Count to the count session screen", () => {
    expect(quickActions).toContain('href: "/inventory/count"');
    expect(quickActions).not.toContain('href: "/inventory",');
  });

  it("keeps the approved destinations for the other two actions", () => {
    expect(quickActions).toContain('href: "/pos"');
    expect(quickActions).toContain('href: "/inventory/movements/new"');
  });

  it("gates the count action on stock.count, which excludes the Cashier", () => {
    expect(quickActions).toContain('permission: "stock.count"');
    expect(can("Owner", "stock.count")).toBe(true);
    expect(can("Manager", "stock.count")).toBe(true);
    expect(can("Inventory Staff", "stock.count")).toBe(true);
    expect(can("Cashier", "stock.count")).toBe(false);
  });
});
