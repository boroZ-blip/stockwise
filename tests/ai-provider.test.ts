import { afterEach, describe, expect, it, vi } from "vitest";

import { getGroqConfig, isAiProviderConfigured, polishBody } from "@/lib/ai/provider";

const saved = { ...process.env };

afterEach(() => {
  for (const key of Object.keys(process.env)) delete process.env[key];
  Object.assign(process.env, saved);
  vi.unstubAllGlobals();
});

describe("getGroqConfig", () => {
  it("returns null without GROQ_API_KEY (deterministic fallback)", () => {
    delete process.env.GROQ_API_KEY;
    expect(getGroqConfig()).toBeNull();
    expect(isAiProviderConfigured()).toBe(false);
  });

  it("defaults to the Groq base URL and verified model", () => {
    process.env.GROQ_API_KEY = "test-key-value";
    delete process.env.GROQ_BASE_URL;
    delete process.env.GROQ_MODEL;
    expect(getGroqConfig()).toEqual({
      apiKey: "test-key-value",
      baseUrl: "https://api.groq.com/openai/v1",
      model: "openai/gpt-oss-20b",
    });
  });

  it("honours overrides and trims trailing slashes", () => {
    process.env.GROQ_API_KEY = "test-key-value";
    process.env.GROQ_BASE_URL = "https://example.invalid/v1/";
    process.env.GROQ_MODEL = "custom/model";
    expect(getGroqConfig()?.baseUrl).toBe("https://example.invalid/v1");
    expect(getGroqConfig()?.model).toBe("custom/model");
  });

  it("treats a blank key as unconfigured", () => {
    process.env.GROQ_API_KEY = "   ";
    expect(getGroqConfig()).toBeNull();
  });
});

describe("polishBody fallback", () => {
  it("returns null without any network call when unconfigured", async () => {
    delete process.env.GROQ_API_KEY;
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    await expect(polishBody({ question: "low stock?", role: "Owner", body: "3 items", grounding: "" })).resolves.toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("returns null when the provider errors, never throwing", async () => {
    process.env.GROQ_API_KEY = "test-key-value";
    process.env.GROQ_BASE_URL = "https://example.invalid/v1";
    vi.stubGlobal("fetch", vi.fn(async () => new Response("nope", { status: 401 })));
    await expect(polishBody({ question: "low stock?", role: "Owner", body: "3 items", grounding: "" })).resolves.toBeNull();
  });
});
