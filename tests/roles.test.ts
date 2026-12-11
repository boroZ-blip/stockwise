import { describe, expect, it } from "vitest";

import {
  NAV_TABS,
  PERMISSIONS,
  ROLES,
  can,
  canAccessTab,
  isRole,
  permissionsFor,
} from "@/lib/auth/roles";

const APPROVED_TAB_LABELS = ["Dashboard", "Inventory", "POS", "Reports", "More"];
const APPROVED_TAB_HREFS = ["/dashboard", "/inventory", "/pos", "/reports", "/more"];

function tab(href: string) {
  const match = NAV_TABS.find((item) => item.href === href);
  if (!match) throw new Error(`No navigation tab for ${href}`);
  return match;
}

describe("approved roles", () => {
  it("contains exactly the four roles from RDR Table 1.1 / ERD 4.15", () => {
    expect([...ROLES]).toEqual(["Owner", "Manager", "Cashier", "Inventory Staff"]);
  });

  it("does not treat the Figma-only 'Admin' label as a role", () => {
    expect(isRole("Admin")).toBe(false);
    expect(isRole("owner")).toBe(false);
  });

  it("grants the Owner every permission (FR-010)", () => {
    expect([...permissionsFor("Owner")].sort()).toEqual([...PERMISSIONS].sort());
  });

  it("withholds exactly the Owner-only permissions from the Manager (D2-1)", () => {
    const ownerOnly = ["finance.view", "user.manage", "audit.view"] as const;
    const manager = [...permissionsFor("Manager")].sort();
    const expected = PERMISSIONS.filter(
      (permission) => !(ownerOnly as readonly string[]).includes(permission),
    ).sort();
    expect(manager).toEqual(expected);
    for (const permission of ownerOnly) {
      expect(can("Manager", permission)).toBe(false);
    }
  });
});

describe("sensitive permissions", () => {
  it("keeps price and cost changes to Owner and Manager (FR-015, BR-05)", () => {
    expect(can("Owner", "product.price.change")).toBe(true);
    expect(can("Manager", "product.price.change")).toBe(true);
    expect(can("Cashier", "product.price.change")).toBe(false);
    expect(can("Inventory Staff", "product.price.change")).toBe(false);
  });

  it("keeps operational approvals with Owner and Manager (BR-06 clause 1)", () => {
    for (const permission of [
      "inventory.adjust",
      "return.refund.record",
      "transaction.correct",
      "transaction.cancel",
    ] as const) {
      expect(can("Cashier", permission)).toBe(false);
      expect(can("Inventory Staff", permission)).toBe(false);
      expect(can("Owner", permission)).toBe(true);
      expect(can("Manager", permission)).toBe(true);
    }
  });

  it("keeps account administration and audit records to the Owner only (D2-1)", () => {
    for (const permission of ["user.manage", "audit.view", "finance.view"] as const) {
      expect(can("Owner", permission)).toBe(true);
      expect(can("Manager", permission)).toBe(false);
      expect(can("Cashier", permission)).toBe(false);
      expect(can("Inventory Staff", permission)).toBe(false);
    }
  });

  it("keeps the Manager's operational surface intact", () => {
    for (const permission of [
      "product.view",
      "product.manage",
      "product.price.change",
      "stock.record",
      "stock.count",
      "sale.record",
      "report.view",
      "ai.chat.use",
    ] as const) {
      expect(can("Manager", permission)).toBe(true);
    }
  });

  it("denies everything to a missing role", () => {
    for (const permission of PERMISSIONS) {
      expect(can(null, permission)).toBe(false);
    }
  });
});

describe("bottom navigation", () => {
  it("uses the approved five tabs in order", () => {
    expect(NAV_TABS.map((item) => item.label)).toEqual(APPROVED_TAB_LABELS);
    expect(NAV_TABS.map((item) => item.href)).toEqual(APPROVED_TAB_HREFS);
  });

  it("does not filter, hide or reorder tabs by role", () => {
    // The navigation is a fixed list with no role parameter, so every role is
    // rendered the same five tabs in the same order.
    expect(NAV_TABS).toHaveLength(5);
    for (const role of ROLES) {
      expect(NAV_TABS.map((item) => item.label)).toEqual(APPROVED_TAB_LABELS);
      expect(canAccessTab(role, tab("/dashboard"))).toBe(true);
      expect(canAccessTab(role, tab("/more"))).toBe(true);
      expect(canAccessTab(role, tab("/inventory"))).toBe(true);
    }
  });

  it("restricts POS to roles that may record a sale", () => {
    expect(canAccessTab("Owner", tab("/pos"))).toBe(true);
    expect(canAccessTab("Manager", tab("/pos"))).toBe(true);
    expect(canAccessTab("Cashier", tab("/pos"))).toBe(true);
    expect(canAccessTab("Inventory Staff", tab("/pos"))).toBe(false);
  });

  it("restricts Reports to roles that may view reports", () => {
    expect(canAccessTab("Owner", tab("/reports"))).toBe(true);
    expect(canAccessTab("Manager", tab("/reports"))).toBe(true);
    expect(canAccessTab("Cashier", tab("/reports"))).toBe(false);
    expect(canAccessTab("Inventory Staff", tab("/reports"))).toBe(false);
  });
});
