import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  formatCursor,
  keysetFilter,
  nextPageLink,
  normalizeInstant,
  parseCursor,
} from "@/lib/pagination/cursor";

/**
 * Wave 6, 6B-4 — audit pagination.
 *
 * A keyset cursor must round-trip exactly, reject anything hand-edited, and
 * produce a PostgREST filter that keeps rows strictly older than the cursor.
 * The page itself is pinned by source assertions: no 100-row cap, page size plus
 * one, and both orders kept.
 */

const HREF = "/more/audit-trail";

describe("cursor round-trip", () => {
  it("keeps the instant and the id", () => {
    const at = "2026-12-10T04:12:00.123456+00:00";
    const cursor = parseCursor(formatCursor(at, 114));
    expect(cursor).toEqual({ at: "2026-12-10T04:12:00.123456Z", id: "114" });
  });

  it("normalises the UTC offset so a plus sign never reaches a query value", () => {
    expect(normalizeInstant("2026-12-10T04:12:00+00:00")).toBe("2026-12-10T04:12:00Z");
    expect(formatCursor("2026-12-10T04:12:00+00:00", 7)).not.toContain("+");
  });

  it("accepts a string id and normalises leading zeros", () => {
    expect(parseCursor(formatCursor("2026-12-10T04:12:00Z", "0012"))).toEqual({
      at: "2026-12-10T04:12:00Z",
      id: "12",
    });
  });
});

describe("cursor rejection", () => {
  it("falls back to the first page for anything malformed", () => {
    for (const value of [
      null,
      undefined,
      "",
      "   ",
      "abc",
      "2026-12-10T04:12:00Z_",
      "_12",
      "2026-12-10T04:12:00Z_abc",
      "not-a-date_12",
      "2026-13-45T99:99:00Z_12",
    ]) {
      expect(parseCursor(value as string | null | undefined)).toBeNull();
    }
  });

  it("ignores a value that is not a cursor at all", () => {
    expect(parseCursor("page=2")).toBeNull();
  });
});

describe("filter and links", () => {
  it("keeps rows older than the cursor, with an id tie-break", () => {
    expect(keysetFilter("action_datetime", "log_id", { at: "2026-12-10T04:12:00Z", id: "114" })).toBe(
      "action_datetime.lt.2026-12-10T04:12:00Z,and(action_datetime.eq.2026-12-10T04:12:00Z,log_id.lt.114)",
    );
  });

  it("keeps the current filters and adds the cursor", () => {
    const href = nextPageLink(HREF, { from: "2026-12-01", to: "2026-12-10" }, {
      at: "2026-12-10T04:12:00Z",
      id: "114",
    });
    const url = new URL(href, "https://example.test");
    expect(url.pathname).toBe(HREF);
    expect(url.searchParams.get("from")).toBe("2026-12-01");
    expect(url.searchParams.get("to")).toBe("2026-12-10");
    expect(url.searchParams.get("before")).toBe("2026-12-10T04:12:00Z_114");
    expect(href).toContain("before=2026-12-10T04%3A12%3A00Z_114");
  });

  it("drops empty filter values", () => {
    const href = nextPageLink(HREF, { from: "", to: undefined }, {
      at: "2026-12-10T04:12:00Z",
      id: "9",
    });
    expect(href).toBe(`${HREF}?before=2026-12-10T04%3A12%3A00Z_9`);
  });
});

describe("audit page", () => {
  const source = readFileSync(join(process.cwd(), "src/app/more/audit-trail/page.tsx"), "utf8");

  it("no longer stops at 100 rows", () => {
    expect(source).not.toContain("limit(100)");
    expect(source).toContain("limit(PAGE_SIZE + 1)");
    expect(source).toContain("const PAGE_SIZE = 50;");
  });

  it("keeps a deterministic newest-first order on every page", () => {
    expect(source).toContain('.order("action_datetime", { ascending: false })');
    expect(source).toContain('.order("log_id", { ascending: false })');
  });

  it("applies the keyset filter only when a cursor is present", () => {
    expect(source).toContain("keysetFilter(\"action_datetime\", \"log_id\", cursor)");
    expect(source).toContain("if (cursor !== null)");
  });

  it("stays Owner-only through the existing permission", () => {
    expect(source).toContain('can(account.role, "audit.view")');
  });
});
