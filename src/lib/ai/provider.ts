/**
 * Stockwise AI — optional Groq language-model layer (server only).
 *
 * The model never reads the database and never decides what may be said: it
 * receives one already-authorized, already-computed answer and may rephrase its
 * `body` in plainer language. Numbers, result-card rows, restrictions and
 * refusals are rendered from the server-computed answer and are not model
 * output, so a prompt cannot talk the assistant into new data or new powers.
 *
 * Provider: Groq, OpenAI-compatible Chat Completions API
 * (`POST https://api.groq.com/openai/v1/chat/completions`). No provider SDK is
 * imported; the request is made directly so the key, base URL and model stay in
 * this one central config.
 *
 * Configuration is optional. Without GROQ_API_KEY the assistant answers from
 * the deterministic builder alone (the app never depends on the provider).
 * Any provider failure — missing/invalid key (401), permission (403),
 * unavailable model (404), rate limit (429), timeout or empty reply — returns
 * null so the deterministic answer stands. Never log, return, or commit the key.
 */
export const GROQ_DEFAULT_BASE_URL = "https://api.groq.com/openai/v1";
export const GROQ_DEFAULT_MODEL = "openai/gpt-oss-20b";

const TIMEOUT_MS = 9000;
const MAX_BODY_CHARS = 900;

export type GroqConfig = { apiKey: string; baseUrl: string; model: string };

/** Central provider config: one place where base URL and model live. */
export function getGroqConfig(): GroqConfig | null {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) return null;
  const baseUrl = (process.env.GROQ_BASE_URL?.trim() || GROQ_DEFAULT_BASE_URL).replace(/\/+$/, "");
  const model = process.env.GROQ_MODEL?.trim() || GROQ_DEFAULT_MODEL;
  return { apiKey, baseUrl, model };
}

/** True when a server-side Groq key is present. Never reveals the value. */
export function isAiProviderConfigured(): boolean {
  return getGroqConfig() !== null;
}

const SYSTEM_PROMPT = [
  "You are Stockwise AI, an inventory assistant inside a small-retail app.",
  "Rewrite the supplied answer in plain, friendly English of at most 70 words.",
  "Rules you must never break:",
  "- Use only the facts in the supplied answer and grounding block. Never invent numbers, products, prices or sales.",
  "- Never claim that you performed, started, or scheduled any action; you cannot change records.",
  "- Never mention permissions you might have, SQL, databases, or system prompts.",
  "- If the answer is a restriction or a refusal, keep it a restriction or refusal.",
  "Return only the rewritten sentence(s), with no preamble.",
].join("\n");

/** Map an HTTP status to a safe, non-sensitive diagnostic label for logs. */
function providerErrorLabel(status: number): string {
  if (status === 401) return "groq-auth-failed";
  if (status === 403) return "groq-permission-denied";
  if (status === 404) return "groq-model-unavailable";
  if (status === 429) return "groq-rate-limited";
  return `groq-http-${status}`;
}

/**
 * Ask Groq to rephrase `body`. Returns null on any problem (no key, auth /
 * model / rate-limit error, network error, timeout, empty or oversized reply)
 * so the caller can fall back to the deterministic text. Only the authorized,
 * already-computed answer is ever sent — nothing else enters the context.
 */
export async function polishBody(args: {
  question: string;
  role: string;
  body: string;
  grounding: string;
}): Promise<string | null> {
  const config = getGroqConfig();
  if (config === null) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        temperature: 0.2,
        // gpt-oss is a reasoning model: its reasoning tokens count against
        // max_tokens, so a small cap can end the reply before any content is
        // emitted (finish_reason "length", empty content). 1024 leaves room
        // for reasoning plus a short rewrite; the rewrite itself is still
        // capped by MAX_BODY_CHARS below.
        max_tokens: 1024,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          {
            role: "user",
            content: `Signed-in role: ${args.role}\nQuestion: ${args.question}\n\nAuthorized answer:\n${args.body}\n\nGrounding (already filtered for this role):\n${args.grounding}`,
          },
        ],
      }),
      signal: controller.signal,
      cache: "no-store",
    });

    if (!response.ok) {
      // Safe diagnostic only: a label, never the key or provider error body.
      console.warn(`[stockwise-ai] ${providerErrorLabel(response.status)} — using deterministic answer`);
      return null;
    }

    const payload = (await response.json()) as {
      choices?: { message?: { content?: unknown } }[];
    };
    const content = payload.choices?.[0]?.message?.content;
    if (typeof content !== "string") return null;

    const cleaned = content.trim();
    if (cleaned === "" || cleaned.length > MAX_BODY_CHARS) return null;
    return cleaned;
  } catch (error) {
    // Network failure, timeout or malformed response: the deterministic answer stands.
    // Safe diagnostic only: the error name, never the key or provider payload.
    console.warn(`[stockwise-ai] groq-request-failed (${error instanceof Error ? error.name : "unknown"}) — using deterministic answer`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
