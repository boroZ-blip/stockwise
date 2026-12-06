import { describe, expect, it } from "vitest";

import { isProtectedPath, safeRedirectPath } from "@/lib/auth/routes";

describe("isProtectedPath", () => {
  it("protects the dashboard and its children", () => {
    expect(isProtectedPath("/dashboard")).toBe(true);
    expect(isProtectedPath("/dashboard/products")).toBe(true);
  });

  it("protects every authenticated section reached from the five tabs", () => {
    for (const path of ["/inventory", "/pos", "/reports", "/more", "/ai"]) {
      expect(isProtectedPath(path)).toBe(true);
    }
  });

  it("leaves public pages open", () => {
    expect(isProtectedPath("/login")).toBe(false);
    expect(isProtectedPath("/access-recovery")).toBe(false);
    expect(isProtectedPath("/unauthorized")).toBe(false);
    expect(isProtectedPath("/")).toBe(false);
  });

  it("does not treat a lookalike prefix as protected", () => {
    expect(isProtectedPath("/dashboardish")).toBe(false);
    expect(isProtectedPath("/inventoryish")).toBe(false);
    expect(isProtectedPath("/moreish")).toBe(false);
  });
});

describe("safeRedirectPath", () => {
  it("keeps a same-origin path", () => {
    expect(safeRedirectPath("/dashboard/products")).toBe("/dashboard/products");
  });

  it("rejects absolute URLs and protocol-relative paths", () => {
    expect(safeRedirectPath("https://evil.example")).toBe("/dashboard");
    expect(safeRedirectPath("//evil.example")).toBe("/dashboard");
  });

  it("never loops back to the login page", () => {
    expect(safeRedirectPath("/login")).toBe("/dashboard");
  });

  it("falls back for empty values", () => {
    expect(safeRedirectPath(undefined)).toBe("/dashboard");
    expect(safeRedirectPath("")).toBe("/dashboard");
  });
});
