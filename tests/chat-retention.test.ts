import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Phase 5 (D5-1 / D5-2) — conversation model + retention invariants.
 *
 * The live proof (real ownership isolation, real trash/restore, a real purge
 * through the configured pg_cron job, and the anonymous/denied matrix) runs
 * against the Supabase project and is reported separately. These tests pin the
 * read-model contract and the migration's security properties.
 */

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ rpc: mocks.rpc }),
}));

const { listConversations, getConversation, titleFromQuestion } = await import(
  "@/lib/ai/conversations"
);

const ACTIVE = {
  session_id: 11,
  session_title: "Low stock",
  started_at: "2026-12-08T01:00:00Z",
  last_activity_at: "2026-12-08T01:05:00Z",
  deleted_at: null,
  trashed: false,
  message_count: 4,
  days_remaining: null,
  restorable: true,
};

const TRASHED = {
  session_id: 12,
  session_title: "Old question",
  started_at: "2026-11-10T01:00:00Z",
  last_activity_at: "2026-11-10T01:05:00Z",
  deleted_at: "2026-11-20T01:00:00Z",
  trashed: true,
  message_count: 6,
  days_remaining: 12,
  restorable: true,
};

const EXPIRED = { ...TRASHED, session_id: 13, days_remaining: 0, restorable: false };

beforeEach(() => {
  mocks.rpc.mockReset();
});

describe("listConversations", () => {
  it("splits the caller's conversations into active and trash", async () => {
    mocks.rpc.mockResolvedValue({ data: [ACTIVE, TRASHED], error: null });
    const result = await listConversations();
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.active.map((c) => c.sessionId)).toEqual(["11"]);
    expect(result.trashed.map((c) => c.sessionId)).toEqual(["12"]);
    expect(result.trashed[0].daysRemaining).toBe(12);
    expect(mocks.rpc).toHaveBeenCalledWith("list_chat_conversations");
  });

  it("keeps an expired conversation visible but not restorable", async () => {
    mocks.rpc.mockResolvedValue({ data: [EXPIRED], error: null });
    const result = await listConversations();
    if (result.status !== "ok") throw new Error("expected ok");
    expect(result.trashed[0].restorable).toBe(false);
  });

  it("reports an error instead of a partial list when a row is malformed", async () => {
    mocks.rpc.mockResolvedValue({ data: [ACTIVE, { session_id: 99 }], error: null });
    expect((await listConversations()).status).toBe("error");
  });

  it("reports an error when the RPC fails (e.g. signed out)", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "42501" } });
    expect((await listConversations()).status).toBe("error");
  });
});

describe("getConversation", () => {
  it("returns one conversation with only its own messages", async () => {
    mocks.rpc.mockResolvedValue({
      data: {
        ...ACTIVE,
        messages: [
          { message_id: 1, sender_type: "user", message_content: "Low stock?", sent_at: "2026-12-08T01:00:00Z" },
          { message_id: 2, sender_type: "assistant", message_content: "{\"body\":\"ok\"}", sent_at: "2026-12-08T01:00:01Z" },
        ],
      },
      error: null,
    });
    const result = await getConversation("11");
    if (result.status !== "ok") throw new Error("expected ok");
    expect(result.conversation.sessionId).toBe("11");
    expect(result.conversation.messages.map((m) => m.messageId)).toEqual(["1", "2"]);
    expect(mocks.rpc).toHaveBeenCalledWith("get_chat_conversation", { p_session_id: 11 });
  });

  it("treats a foreign or missing conversation (NULL) as not-found, not as an error", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    expect((await getConversation("9999")).status).toBe("not-found");
  });

  it("treats a denied (42501) read as not-found so ids cannot be probed", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "42501" } });
    expect((await getConversation("12")).status).toBe("not-found");
  });

  it("rejects a malformed session id without a database call", async () => {
    expect((await getConversation("abc")).status).toBe("not-found");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("does not silently accept unknown sender types", async () => {
    mocks.rpc.mockResolvedValue({
      data: {
        ...ACTIVE,
        messages: [{ message_id: 1, sender_type: "system", message_content: "x", sent_at: "2026-12-08T01:00:00Z" }],
      },
      error: null,
    });
    expect((await getConversation("11")).status).toBe("error");
  });
});

describe("titleFromQuestion", () => {
  it("derives a bounded deterministic title without an AI call", () => {
    expect(titleFromQuestion("  Low   stock  ")).toBe("Low stock");
    expect(titleFromQuestion("")).toBe("New conversation");
    const long = titleFromQuestion("x".repeat(200));
    expect(long.length).toBeLessThanOrEqual(60);
    expect(long.endsWith("…")).toBe(true);
  });
});

describe("Phase 5 migration invariants", () => {
  const sql = readFileSync(
    join(process.cwd(), "supabase", "migrations", "20261208091000_phase5_chat_retention.sql"),
    "utf8",
  );

  it("adds the trash column and a partial index", () => {
    expect(sql).toMatch(/alter table public\.chat_session\s+add column if not exists deleted_at timestamptz/i);
    expect(sql).toMatch(/create index if not exists chat_session_deleted_at_idx/i);
  });

  it("guards against orphaned messages and cascades message deletion", () => {
    expect(sql).toMatch(/orphaned chat_message row/i);
    expect(sql).toMatch(/on delete cascade/i);
  });

  it("purges only conversations trashed before the retention cutoff", () => {
    expect(sql).toMatch(/cs\.deleted_at is not null\s+and cs\.deleted_at < v_cutoff/i);
  });

  it("fails closed on restore after the window", () => {
    expect(sql).toMatch(/v_deleted_at <= pg_catalog\.now\(\) - interval '30 days'/i);
    expect(sql).toContain("22023");
  });

  it("never grants the purge function to clients", () => {
    expect(sql).toMatch(/revoke all on function public\.purge_expired_chats\(integer\) from anon, authenticated/i);
    expect(sql).not.toMatch(/grant execute on function public\.purge_expired_chats\(integer\) to authenticated/i);
  });

  it("schedules a daily job", () => {
    expect(sql).toContain("stockwise-chat-purge");
    expect(sql).toMatch(/'15 3 \* \* \*'/);
    expect(sql).toMatch(/cron\.schedule\(/);
  });

  it("enforces ownership inside every conversation RPC", () => {
    const ownershipChecks = sql.match(/cs\.user_id = v_actor/g) ?? [];
    expect(ownershipChecks.length).toBeGreaterThanOrEqual(4);
  });
});
