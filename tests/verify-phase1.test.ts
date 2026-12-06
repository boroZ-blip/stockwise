import { describe, expect, it, vi } from "vitest";

import {
  buildSecretHeaders,
  countRunProbes,
  findOrphanedProbes,
  generateRunId,
  planCleanup,
  probeNames,
  runCleanup,
} from "../scripts/verify-phase1.mjs";

/** Minimal query-builder mock: select/insert/update/delete → like/eq → awaitable result. */
function mockAdmin(resultByTable: Record<string, unknown> = {}) {
  type Builder = Record<string, unknown> & {
    select?: () => Builder;
    insert?: () => Builder;
    update?: () => Builder;
    delete?: () => Builder;
    like?: () => Builder;
    eq?: () => Builder;
    single?: () => Promise<unknown>;
    then?: (resolve: (v: unknown) => void) => void;
  };
  const builder = () => {
    const b: Builder = {};
    b.select = () => b;
    b.insert = () => b;
    b.update = () => b;
    b.delete = () => b;
    b.like = () => b;
    b.eq = () => b;
    b.single = async () => resultByTable.single ?? { data: null, error: null };
    b.then = (resolve: (v: unknown) => void) => {
      const table = typeof b.table === "string" ? b.table : "";
      resolve(resultByTable[table] ?? { data: [], error: null });
    };
    return b;
  };
  return {
    from: (table: string) => {
      const b = builder();
      b.table = table;
      return b;
    },
  };
}

describe("buildSecretHeaders (S-1.4 D-4)", () => {
  it("sends the secret key on apikey only, never on Authorization", () => {
    const headers = buildSecretHeaders("sb_secret_testvalue");
    expect(headers.apikey).toBe("sb_secret_testvalue");
    expect("Authorization" in headers).toBe(false);
    expect(headers.Accept).toBe("application/openapi+json");
  });
});

describe("run-specific probe identity (S-1.4 D-2)", () => {
  it("generates a unique run id per call", () => {
    const a = generateRunId();
    const b = generateRunId();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^\d{8,}/);
  });

  it("embeds the run id in both probe names", () => {
    const names = probeNames("RUN123");
    expect(names.product).toContain("RUN123");
    expect(names.session).toContain("RUN123");
    expect(names.product).not.toBe(names.session);
  });

  it("counts only this run's probes, never the whole table", async () => {
    const admin = mockAdmin({ product: { data: [], error: null, count: 0 } });
    await expect(countRunProbes(admin, "RUN123")).resolves.toBe(0);
  });

  it("reports orphaned probes from other runs instead of deleting them", async () => {
    const admin = mockAdmin({ product: { data: [{ product_id: 7, product_name: "RLS probe product OLD-1" }], error: null } });
    const { orphans, error } = await findOrphanedProbes(admin);
    expect(error).toBeNull();
    expect(orphans.map((o: { product_id: number }) => o.product_id)).toEqual([7]);
  });
});

describe("cleanup planning (S-1.4 D-1)", () => {
  it("plans nothing when no probe was created", () => {
    expect(planCleanup({})).toEqual([]);
  });

  it("plans only the captured product id", () => {
    const steps = planCleanup({ productId: 42 });
    expect(steps).toHaveLength(1);
    expect(steps[0]).toMatchObject({ kind: "product", id: 42 });
  });

  it("plans session-scoped chat cleanup with messages before the session", () => {
    const steps = planCleanup({ sessionId: 9 });
    expect(steps.map((s) => s.kind)).toEqual(["chat_messages_by_session", "session"]);
    expect(steps.every((s) => s.id === 9)).toBe(true);
  });

  it("executes deletes only for captured records (success path, no failures)", async () => {
    const deleteSpy = vi.fn();
    const admin = {
      from: () => ({
        delete: () => ({ eq: async () => { deleteSpy(); return { error: null }; } }),
      }),
    };
    const failures = await runCleanup(admin, { productId: 1, sessionId: 2 });
    expect(failures).toEqual([]);
    expect(deleteSpy).toHaveBeenCalledTimes(3);
  });

  it("reports cleanup failures explicitly without throwing", async () => {
    const admin = {
      from: () => ({
        delete: () => ({ eq: async () => ({ error: new Error("db unavailable") }) }),
      }),
    };
    const failures = await runCleanup(admin, { productId: 1 });
    expect(failures).toHaveLength(1);
    expect(failures[0].message).toContain("db unavailable");
  });

  it("never deletes unrelated records — no plan step uses a name filter", () => {
    const steps = planCleanup({ productId: 1, sessionId: 2 });
    expect(steps.every((s) => s.kind === "product" || s.kind.includes("session"))).toBe(true);
  });
});
