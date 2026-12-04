import { describe, expect, it } from "vitest";

import {
  PERMISSIONS,
  ROLES,
  can,
  isRole,
  navigationFor,
  permissionsFor,
  primaryNavigationFor,
} from "@/lib/auth/roles";

describe("approved roles", () => {
  it("contains exactly the four roles from RDR Table 1.1 / ERD 4.15", () => {
    expect([...ROLES]).toEqual(["Owner", "Manager", "Cashier", "Inventory Staff"]);
  });

  it("does not treat the Figma-only 'Admin' label as a role", () => {
    expect(isRole("Admin")).toBe(false);
    expect(isRole("owner")).toBe(false);
  });

  it("grants Owner and Manager every permission", () => {
    for (const role of ["Owner", "Manager"] as const) {
      expect([...permissionsFor(role)].sort()).toEqual([...PERMISSIONS].sort());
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

  it("keeps approvals and account administration to Owner and Manager", () => {
    for (const permission of ["inventory.adjust", "return.refund.record", "transaction.correct", "user.manage", "audit.view"] as const) {
      expect(can("Cashier", permission)).toBe(false);
      expect(can("Inventory Staff", permission)).toBe(false);
      expect(can("Owner", permission)).toBe(true);
    }
  });

  it("denies everything to a missing role", () => {
    for (const permission of PERMISSIONS) {
      expect(can(null, permission)).toBe(false);
    }
  });
});

describe("navigation", () => {
  it("only exposes destinations the role may use", () => {
    for (const role of ROLES) {
      for (const item of navigationFor(role)) {
        expect(can(role, item.permission)).toBe(true);
      }
    }
  });

  it("keeps the mobile bar to at most four destinations", () => {
    for (const role of ROLES) {
      expect(primaryNavigationFor(role).length).toBeLessThanOrEqual(4);
    }
  });

  it("marks every Phase 1 module as planned rather than shipped", () => {
    for (const role of ROLES) {
      expect(navigationFor(role).every((item) => item.planned)).toBe(true);
    }
  });

  it("gives the Cashier no reporting or user-management entries", () => {
    const hrefs = navigationFor("Cashier").map((item) => item.href);
    expect(hrefs).not.toContain("/reports");
    expect(hrefs).not.toContain("/settings/users");
  });
});
