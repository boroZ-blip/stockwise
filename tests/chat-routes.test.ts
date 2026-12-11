import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  requireAccount: vi.fn(),
  listConversations: vi.fn(),
  getConversation: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  notFound: mocks.notFound,
  redirect: vi.fn(),
  usePathname: () => "/ai",
}));

vi.mock("@/lib/auth/session", () => ({ requireAccount: mocks.requireAccount }));
vi.mock("@/lib/ai/conversations", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai/conversations")>();
  return {
    ...actual,
    listConversations: mocks.listConversations,
    getConversation: mocks.getConversation,
  };
});
vi.mock("@/app/ai/actions", () => ({
  sendAiMessage: vi.fn(),
  startConversation: vi.fn(),
  trashConversation: vi.fn(),
  restoreConversation: vi.fn(),
}));

const AiPage = (await import("@/app/ai/page")).default;
const AiConversationPage = (await import("@/app/ai/[sessionId]/page")).default;

const ACTIVE = {
  sessionId: "11",
  title: "Low stock",
  startedAt: "2026-12-08T01:00:00Z",
  lastActivityAt: "2026-12-08T01:05:00Z",
  deletedAt: null,
  trashed: false,
  messageCount: 4,
  daysRemaining: null,
  restorable: true,
};

const TRASHED = {
  ...ACTIVE,
  sessionId: "12",
  title: "Old question",
  deletedAt: "2026-11-20T01:00:00Z",
  trashed: true,
  messageCount: 6,
  daysRemaining: 12,
};

function account(role: "Owner" | "Manager" | "Cashier" | "Inventory Staff" = "Owner") {
  return {
    userId: "00000000-0000-4000-8000-000000000001",
    fullName: "Test Account",
    username: "test",
    email: "test@example.com",
    role,
    status: "active" as const,
  };
}

async function renderConversation(sessionId: string): Promise<string> {
  return renderToStaticMarkup(
    await AiConversationPage({ params: Promise.resolve({ sessionId }) }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAccount.mockResolvedValue(account("Owner"));
});

describe("/ai conversation list", () => {
  it("lists active conversations with a New Chat action and a Trash section", async () => {
    mocks.listConversations.mockResolvedValue({
      status: "ok",
      active: [ACTIVE],
      trashed: [TRASHED],
    });
    const html = renderToStaticMarkup(await AiPage());
    expect(html).toContain("New Chat");
    expect(html).toContain("Low stock");
    expect(html).toContain('href="/ai/11"');
    expect(html).toContain("Old question");
    expect(html).toContain("Restorable for 12 more days");
    expect(html).toContain("Restore");
  });

  it("shows honest empty states for both lists", async () => {
    mocks.listConversations.mockResolvedValue({ status: "ok", active: [], trashed: [] });
    const html = renderToStaticMarkup(await AiPage());
    expect(html).toContain("No conversations yet");
    expect(html).toContain("No conversations in trash");
  });

  it("does not render a restore action for a conversation past retention", async () => {
    mocks.listConversations.mockResolvedValue({
      status: "ok",
      active: [],
      trashed: [{ ...TRASHED, restorable: false, daysRemaining: 0 }],
    });
    const html = renderToStaticMarkup(await AiPage());
    expect(html).toContain("Retention period passed");
    expect(html).not.toContain(">Restore<");
  });

  it("shows an error card instead of a partial list", async () => {
    mocks.listConversations.mockResolvedValue({ status: "error" });
    const html = renderToStaticMarkup(await AiPage());
    expect(html).toContain("Conversations unavailable");
  });
});

describe("/ai/[sessionId]", () => {
  it("renders only that conversation's messages with a Trash control", async () => {
    mocks.getConversation.mockResolvedValue({
      status: "ok",
      conversation: {
        ...ACTIVE,
        messages: [
          {
            messageId: "1",
            senderType: "user" as const,
            content: "Low stock?",
            sentAt: "2026-12-08T01:00:00Z",
          },
          {
            messageId: "2",
            senderType: "assistant" as const,
            content: JSON.stringify({ v: 1, title: "Low stock", body: "Two products are low.", rows: [], footnote: null, restricted: false }),
            sentAt: "2026-12-08T01:00:01Z",
          },
        ],
      },
    });
    const html = await renderConversation("11");
    expect(html).toContain("Low stock?");
    expect(html).toContain("Two products are low.");
    expect(html).toContain("Trash");
    expect(html).toContain('name="sessionId" value="11"');
    expect(html).toContain('href="/ai"');
  });

  it("treats another account's conversation as not found", async () => {
    mocks.getConversation.mockResolvedValue({ status: "not-found" });
    await expect(renderConversation("999")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.notFound).toHaveBeenCalledTimes(1);
  });

  it("shows a trashed conversation read-only with Restore and no composer", async () => {
    mocks.getConversation.mockResolvedValue({
      status: "ok",
      conversation: { ...TRASHED, messages: [] },
    });
    const html = await renderConversation("12");
    expect(html).toContain("This conversation is in trash");
    expect(html).toContain("Restore conversation");
    expect(html).not.toContain("Ask about stock or sales");
  });

  it("explains that an expired trashed conversation cannot be restored", async () => {
    mocks.getConversation.mockResolvedValue({
      status: "ok",
      conversation: { ...TRASHED, restorable: false, daysRemaining: 0, messages: [] },
    });
    const html = await renderConversation("12");
    expect(html).toContain("30-day retention period has passed");
    expect(html).not.toContain("Restore conversation");
  });

  it("renders a safe error card when the conversation cannot be loaded", async () => {
    mocks.getConversation.mockResolvedValue({ status: "error" });
    const html = await renderConversation("11");
    expect(html).toContain("Conversation unavailable");
  });
});
