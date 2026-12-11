import { describe, expect, it } from "vitest";

import {
  auditFieldRows,
  formatAuditValue,
  hasAuditValues,
  isMaskedField,
} from "@/lib/audit/presentation";

/**
 * Wave 6, 6B-3 — audit before/after values (FR-098).
 *
 * The stored payloads are untrusted: they come from many write paths, including
 * pre-M2 rows with no payload at all. These tests pin the order, the null
 * handling, the length cap and the masking rule.
 */

describe("auditFieldRows", () => {
  it("returns one row per changed field, in the stored order", () => {
    const rows = auditFieldRows(
      ["selling_price", "product_name"],
      { selling_price: 100, product_name: "Old name" },
      { selling_price: 120, product_name: "New name" },
    );
    expect(rows).toEqual([
      { field: "selling_price", before: "100", after: "120" },
      { field: "product_name", before: "Old name", after: "New name" },
    ]);
  });

  it("shows an em dash for a missing or null value", () => {
    const rows = auditFieldRows(["brand_name", "variant"], {}, { variant: "Mint" });
    expect(rows).toEqual([
      { field: "brand_name", before: "—", after: "—" },
      { field: "variant", before: "—", after: "Mint" },
    ]);
  });

  it("shows an em dash for an empty string and for a boolean as Yes or No", () => {
    const rows = auditFieldRows(["supplier", "is_low_stock"], { supplier: "   " }, { is_low_stock: true });
    expect(rows).toEqual([
      { field: "supplier", before: "—", after: "—" },
      { field: "is_low_stock", before: "—", after: "Yes" },
    ]);
  });

  it("caps a long value and marks the cut", () => {
    const long = "a".repeat(300);
    const rows = auditFieldRows(["product_name"], {}, { product_name: long });
    expect(rows[0].after).toHaveLength(201);
    expect(rows[0].after.endsWith("…")).toBe(true);
  });

  it("renders a nested object as compact JSON", () => {
    const rows = auditFieldRows(["payment"], {}, { payment: { method: "cash", charged: 26 } });
    expect(rows[0].after).toBe('{"method":"cash","charged":26}');
  });

  it("hides a sensitive field on both sides and never prints the value", () => {
    const secret = "super-secret-value";
    const rows = auditFieldRows(["password"], { password: secret }, { password: `${secret}-2` });
    expect(rows).toEqual([{ field: "password", before: "Hidden", after: "Hidden" }]);
    expect(JSON.stringify(rows)).not.toContain(secret);
  });

  it("returns no rows for an absent, empty or malformed field list", () => {
    expect(auditFieldRows(null, {}, {})).toEqual([]);
    expect(auditFieldRows([], {}, {})).toEqual([]);
    expect(auditFieldRows([""], {}, {})).toEqual([]);
  });

  it("returns no rows when the payloads are malformed, so the chips can stand in", () => {
    expect(auditFieldRows(["product_name"], "not-an-object", ["also", "not"])).toEqual([
      { field: "product_name", before: "—", after: "—" },
    ]);
  });
});

describe("formatAuditValue", () => {
  it("handles the scalar shapes used by the write paths", () => {
    expect(formatAuditValue(26)).toBe("26");
    expect(formatAuditValue(26.5)).toBe("26.5");
    expect(formatAuditValue(false)).toBe("No");
    expect(formatAuditValue("cash")).toBe("cash");
    expect(formatAuditValue(null)).toBe("—");
    expect(formatAuditValue(undefined)).toBe("—");
    expect(formatAuditValue(Number.NaN)).toBe("—");
  });
});

describe("masking", () => {
  it("matches the sensitive names and leaves business fields alone", () => {
    expect(isMaskedField("password")).toBe(true);
    expect(isMaskedField("service_role_key")).toBe(true);
    expect(isMaskedField("Token_Hash")).toBe(true);
    expect(isMaskedField("account_number")).toBe(true);
    expect(isMaskedField("product_name")).toBe(false);
    expect(isMaskedField("reason")).toBe(false);
    expect(isMaskedField("purchase_cost")).toBe(false);
  });
});

describe("hasAuditValues", () => {
  it("reports whether the row carries a payload at all", () => {
    expect(hasAuditValues(null, null)).toBe(false);
    expect(hasAuditValues(undefined, undefined)).toBe(false);
    expect(hasAuditValues({}, null)).toBe(true);
    expect(hasAuditValues(null, {})).toBe(true);
  });
});
