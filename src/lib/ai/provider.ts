/**
 * Stockwise AI — optional language-model layer (server only).
 *
 * The model never reads the database and never decides what may be said: it
 * receives one already-authorized, already-computed answer and may rephrase its
 * `body` in plainer language. Numbers, result-card rows, restrictions and
 * refusals are rendered from the server-computed answer and are not model
 * output, so a prompt cannot talk the assistant into new data or new powers.
 *
 * Configuration is optional. Without OPENAI_API_KEY the assistant answers from
 * the deterministic builder alone (the app never depends on the provider).
 * Never log, return, or commit the key.
 */

const DEFAULT_BASE_URL = "https://api.openai.com/v1";
const DEFAULT_MODEL = "gpt-4o-mini";
const TIMEOUT_MS = 9000;
const MAX_BODY_CHARS = 900;

/** True when a server-side key is present. Never reveals the value. */
export function isAiProviderConfigured(): boolean {
  return typeof process.env.OPENAI_API_KEY === "string" && process.env.OPENAI_API_KEY.trim() !== "";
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

/**
 * Ask the configured model to rephrase `body`. Returns null on any problem
 * (no key, network error, timeout, empty or oversized reply) so the caller can
 * fall back to the deterministic text.
 */
export async function polishBody(args: {
  question: string;
  role: string;
  body: string;
  grounding: string;
}): Promise<string | null> {
  if (!isAiProviderConfigured()) return null;

  const baseUrl = (process.env.OPENAI_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, "");
  const model = process.env.OPENAI_MODEL?.trim() || DEFAULT_MODEL;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 220,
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

    if (!response.ok) return null;

    const payload = (await response.json()) as {
      choices?: { message?: { content?: unknown } }[];
    };
    const content = payload.choices?.[0]?.message?.content;
    if (typeof content !== "string") return null;

    const cleaned = content.trim();
    if (cleaned === "" || cleaned.length > MAX_BODY_CHARS) return null;
    return cleaned;
  } catch {
    // Network failure, timeout or malformed response: the deterministic answer stands.
    return null;
  } finally {
    clearTimeout(timer);
  }
}
