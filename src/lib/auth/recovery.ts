/**
 * Password recovery helpers (Wave 6, FR-007 / NFR-034).
 *
 * The recovery email arrives back at `/auth/confirm` in one of two shapes,
 * depending on the Supabase project's email template and flow settings:
 *
 *  - `?token_hash=…&type=recovery` — the template was changed to the token-hash
 *    form. The server verifies it with `verifyOtp({ type: "recovery" })`.
 *  - `?code=…` — the PKCE auth code (the `@supabase/ssr` default flow). The
 *    server exchanges it with `exchangeCodeForSession`.
 *  - `?error=…` (for example `otp_expired`) — the link is already dead.
 *
 * Both shapes are accepted, so the application does not depend on one dashboard
 * setting. A session delivered in a URL fragment cannot be read by a server and
 * is not handled here; the token-hash template avoids that case.
 *
 * Pure module: no Supabase, React or DOM access, so every rule is unit-testable.
 */

/**
 * App-side floor for a new password, in characters.
 *
 * The Supabase project may enforce a longer minimum (Authentication → Providers
 * → Email). That setting is the authority; this constant only gives the user a
 * clear message before the request is made.
 */
export const MIN_PASSWORD_LENGTH = 8;

export type RecoveryCallback =
  | { kind: "token"; tokenHash: string }
  | { kind: "code"; code: string }
  | { kind: "invalid"; reason: "missing" | "expired" | "unsupported" };

function clean(value: string | null): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/**
 * Read the callback parameters into one of the three outcomes.
 *
 * `error` wins over every other parameter: Supabase appends it when the link
 * has already been used or has expired, and a partially valid query must not be
 * treated as a fresh link.
 */
export function parseRecoveryCallback(params: URLSearchParams): RecoveryCallback {
  if (clean(params.get("error")) !== null) {
    return { kind: "invalid", reason: "expired" };
  }

  const tokenHash = clean(params.get("token_hash"));
  if (tokenHash !== null) {
    const type = clean(params.get("type"));
    if (type !== "recovery") return { kind: "invalid", reason: "unsupported" };
    return { kind: "token", tokenHash };
  }

  const code = clean(params.get("code"));
  if (code !== null) return { kind: "code", code };

  return { kind: "invalid", reason: "missing" };
}

export type PasswordValidation =
  | { ok: true }
  | { ok: false; field: "password" | "confirm"; message: string };

/**
 * Validate a new password and its confirmation.
 *
 * Passwords are never trimmed: a leading or trailing space is a real character
 * and silently removing it would change what the user typed.
 */
export function validateNewPassword(password: string, confirm: string): PasswordValidation {
  if (password === "") {
    return { ok: false, field: "password", message: "Enter a new password." };
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      ok: false,
      field: "password",
      message: `Use at least ${MIN_PASSWORD_LENGTH} characters.`,
    };
  }
  if (confirm !== password) {
    return { ok: false, field: "confirm", message: "The two passwords do not match." };
  }
  return { ok: true };
}
