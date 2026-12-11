/**
 * Phase 3 (FR-066–072) — reversal request building, canonical fingerprints,
 * error mapping and migration invariants.
 *
 * The live proof (per role: dispositions, quarantine never sellable, refund
 * ceiling from amount_charged, partial returns/refunds, cancellation
 * eligibility, corrections, grants with 24h expiry, self-approval denial,
 * idempotent replay, fingerprint mismatch, direct-write denial, Manager
 * isolation, Cashier narrow lookup) runs against the real Supabase project
 * and is reported in the phase report. This file pins the pure logic and
 * the migration text so regressions are caught locally.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  buildReversalRequest,
  canonicalFingerprint,
  mapReversalError,
  parseReversalResult,
} from "@/lib/reversals/request";
import { scopeForKind, permissionForKind } from "@/lib/reversals/model";
import { can } from "@/lib/auth/roles";

const MIGRATIONS = [
  "20261209120000_p3_reversal_schema.sql",
  "20261209120100_p3_reversal_guards.sql",
  "20261209120200_p3_reversal_rpcs.sql",
  "20261209120300_p3_reversal_read.sql",
  "20261209120400_p3_create_sale_sellable.sql",
].map((f) =>
  readFileSync(join(process.cwd(), "supabase", "migrations", f), "utf8"),
);

describe("buildReversalRequest", () => {
  const base = {
    kind: "return" as const,
    saleId: "8",
    reason: "customer return",
    lines: [{ lineId: "8", quantity: 1, disposition: "quarantine" as const }],
    refund: null,
    correction: null,
  };

  it("builds a valid return with quarantine as the default disposition", () => {
    const out = buildReversalRequest(base);
    expect(out.ok).toBe(true);
    if (out.ok) {
      expect(out.request.lines).toEqual([
        { line_id: 8, quantity: 1, disposition: "quarantine" },
      ]);
      expect(out.request.saleId).toBe(8);
    }
  });

  it("rejects an unknown disposition", () => {
    const out = buildReversalRequest({
      ...base,
      lines: [{ lineId: "8", quantity: 1, disposition: "restockk" as never }],
    });
    expect(out.ok).toBe(false);
  });

  it("rejects duplicate lines and non-positive quantities", () => {
    expect(buildReversalRequest({
      ...base,
      lines: [
        { lineId: "8", quantity: 1, disposition: "restock" },
        { lineId: "8", quantity: 1, disposition: "restock" },
      ],
    }).ok).toBe(false);
    expect(buildReversalRequest({
      ...base,
      lines: [{ lineId: "8", quantity: 0, disposition: "restock" }],
    }).ok).toBe(false);
  });

  it("rejects a refund with a non-positive amount or bad method", () => {
    expect(buildReversalRequest({
      ...base,
      refund: { amount: 0, methodId: 1 },
    }).ok).toBe(false);
    expect(buildReversalRequest({
      ...base,
      refund: { amount: 10, methodId: 0 },
    }).ok).toBe(false);
  });

  it("allows a refund-only request with no lines", () => {
    const out = buildReversalRequest({
      ...base,
      lines: [],
      refund: { amount: 10, methodId: 1 },
    });
    expect(out.ok).toBe(true);
  });

  it("rejects a return with neither lines nor refund", () => {
    expect(buildReversalRequest({ ...base, lines: [], refund: null }).ok).toBe(false);
  });

  it("rejects a missing reason and an over-long reason", () => {
    expect(buildReversalRequest({ ...base, reason: "  " }).ok).toBe(false);
    expect(buildReversalRequest({ ...base, reason: "x".repeat(501) }).ok).toBe(false);
  });

  it("builds a quantity correction", () => {
    const out = buildReversalRequest({
      kind: "correction",
      saleId: "8",
      reason: "keyed wrong",
      lines: [],
      refund: null,
      correction: { targetKind: "sale_line", targetId: "8", field: "quantity", newValue: 2 },
    });
    expect(out.ok).toBe(true);
  });

  it("sorts lines in the canonical fingerprint", () => {
    const a = buildReversalRequest({
      ...base,
      lines: [
        { lineId: "9", quantity: 1, disposition: "restock" },
        { lineId: "8", quantity: 1, disposition: "restock" },
      ],
    });
    const b = buildReversalRequest({
      ...base,
      lines: [
        { lineId: "8", quantity: 1, disposition: "restock" },
        { lineId: "9", quantity: 1, disposition: "restock" },
      ],
    });
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) {
      expect(a.fingerprint).toBe(b.fingerprint);
    }
  });

  it("changes the fingerprint when the disposition changes", () => {
    const a = buildReversalRequest(base);
    const b = buildReversalRequest({
      ...base,
      lines: [{ lineId: "8", quantity: 1, disposition: "restock" }],
    });
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) {
      expect(a.fingerprint).not.toBe(b.fingerprint);
    }
  });

  it("canonicalFingerprint is stable for the same input", () => {
    const out = buildReversalRequest(base);
    expect(out.ok).toBe(true);
    if (out.ok) {
      expect(canonicalFingerprint(out.request)).toBe(out.fingerprint);
    }
  });
});

describe("parseReversalResult and mapReversalError", () => {
  it("parses a result with numeric and string ids", () => {
    const out = parseReversalResult({
      kind: "return",
      return_refund_id: 3,
      refund_id: null,
      cancellation_id: null,
      correction_id: null,
      authorization_id: null,
      reversal_group_id: "g",
      idempotent_replay: false,
    });
    expect(out).toMatchObject({ kind: "return", returnRefundId: "3" });
  });

  it("rejects malformed results fail-closed", () => {
    expect(parseReversalResult(null)).toBeNull();
    expect(parseReversalResult({ kind: "nope" })).toBeNull();
    expect(parseReversalResult({ kind: "return", return_refund_id: {} })).toBeNull();
  });

  it("maps codes to stable outcomes", () => {
    expect(mapReversalError({ code: "42501" }).kind).toBe("denied");
    expect(mapReversalError({ code: "22023" }).kind).toBe("invalid");
    expect(mapReversalError({ code: "40001" }).kind).toBe("conflict");
    expect(mapReversalError({ code: "P0002" }).kind).toBe("not-found");
    expect(mapReversalError(null).kind).toBe("error");
  });
});

describe("role permissions for reversals", () => {
  it("Owner and Manager hold all reversal permissions; staff hold none", () => {
    for (const p of ["return.refund.record", "transaction.correct", "transaction.cancel"] as const) {
      expect(can("Owner", p)).toBe(true);
      expect(can("Manager", p)).toBe(true);
      expect(can("Cashier", p)).toBe(false);
      expect(can("Inventory Staff", p)).toBe(false);
    }
  });

  it("maps kinds to permissions and grant scopes", () => {
    expect(permissionForKind("return")).toBe("return.refund.record");
    expect(permissionForKind("cancellation")).toBe("transaction.cancel");
    expect(permissionForKind("correction")).toBe("transaction.correct");
    expect(scopeForKind("return")).toBe("return");
    expect(scopeForKind("cancellation")).toBe("cancellation");
    expect(scopeForKind("correction")).toBe("correction");
  });
});

describe("Phase 3 migration invariants", () => {
  const all = MIGRATIONS.join("\n");

  it("preserves the three reversal entities (no transaction_action model)", () => {
    expect(all).not.toMatch(/create table if not exists public\.transaction_action/);
    expect(all).toMatch(/alter table public\.return_refund/);
    expect(all).toMatch(/alter table public\.cancellation/);
    expect(all).toMatch(/alter table public\.correction/);
  });

  it("stores quarantined stock separately and guards its bounds", () => {
    expect(all).toMatch(/quarantined_quantity integer not null default 0/);
    expect(all).toMatch(/product_quarantine_non_negative/);
    expect(all).toMatch(/product_quarantine_within_stock/);
  });

  it("adds reversal movement types and keeps the sale-link rule", () => {
    expect(all).toMatch(/'return'::text, 'quarantine'::text/);
    expect(all).toMatch(/'quarantine_writeoff'::text, 'cancellation'::text, 'correction'::text/);
  });

  it("enforces grant expiry of at most 24 hours in the schema", () => {
    expect(all).toMatch(/expires_at <= granted_at \+ interval '24 hours'/);
    expect(all).toMatch(/staff_action_grant_live_scope_unique/);
  });

  it("enforces refund ceiling and cumulative return limits in guards", () => {
    expect(all).toMatch(/guard_refund_ceiling/);
    expect(all).toMatch(/guard_return_line_quantity/);
    // The ceiling uses amount_charged, never amount_received (code, not comments).
    expect(all).toMatch(/p\.amount_charged/);
        // Guards + write RPCs must never read amount_received (create_sale may).
    const codeOnly = [MIGRATIONS[1], MIGRATIONS[2]]
      .join("\n")
      .split("\n")
      .filter((l) => !l.trimStart().startsWith("--"))
      .join("\n");
    expect(codeOnly).not.toMatch(/amount_received/);
  });

  it("checks idempotency before approval consumption", () => {
    const rpcs = MIGRATIONS[2];
    const replayIdx = rpcs.indexOf("idempotent replay fast path");
    const approvalIdx = rpcs.indexOf("STEP 3: authorization");
    expect(replayIdx).toBeGreaterThan(-1);
    expect(approvalIdx).toBeGreaterThan(replayIdx);
  });

  it("locks in a consistent order and rejects self-approval by delegated staff", () => {
    expect(all).toMatch(/for update/);
    expect(all).toMatch(/cannot approve their own|requested_by = v_actor and v_role not in \('Owner', 'Manager'\)/);
  });

  it("keeps authenticated write access denied on reversal tables", () => {
    expect(all).toMatch(/revoke all on public\.return_line from authenticated/);
    expect(all).toMatch(/revoke all on public\.staff_action_grant from authenticated/);
    expect(all).toMatch(/grant select on public\.return_line to authenticated/);
  });

  it("exposes no cost or margin in reversal reads", () => {
        const read = MIGRATIONS[3]
      .split("\n")
      .filter((l) => !l.trimStart().startsWith("--"))
      .join("\n");
    expect(read).not.toMatch(/product\.cost|profit|margin/);
    expect(read).not.toMatch(/amount_received/);
  });

  it("makes create_sale use sellable stock", () => {
    expect(MIGRATIONS[4]).toMatch(/v_locked_qty - v_locked_quarantined/);
  });

  it("requires Owner-only grants and approvals", () => {
    expect(all).toMatch(/public\.is_owner\(\)/);
    expect(all).toMatch(/public\.is_owner_or_manager\(\)/);
  });
});
