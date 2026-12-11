import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  MIN_PASSWORD_LENGTH,
  parseRecoveryCallback,
  validateNewPassword,
} from "@/lib/auth/recovery";

/**
 * Wave 6, 6A-1 — the recovery link parser, the password rules and the safety
 * properties of the route and the action.
 *
 * The live flow (email delivery, real token exchange, cookie propagation)
 * depends on Supabase project settings and is recorded separately as evidence.
 * These tests pin everything that can be proven without a database.
 */

const params = (query: string) => new URLSearchParams(query);

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("parseRecoveryCallback", () => {
  it("accepts a recovery token hash", () => {
    expect(parseRecoveryCallback(params("token_hash=abc123&type=recovery"))).toEqual({
      kind: "token",
      tokenHash: "abc123",
    });
  });

  it("rejects a token hash for a different email type", () => {
    expect(parseRecoveryCallback(params("token_hash=abc123&type=signup"))).toEqual({
      kind: "invalid",
      reason: "unsupported",
    });
    expect(parseRecoveryCallback(params("token_hash=abc123"))).toEqual({
      kind: "invalid",
      reason: "unsupported",
    });
  });

  it("accepts a PKCE auth code", () => {
    expect(parseRecoveryCallback(params("code=8f2c"))).toEqual({ kind: "code", code: "8f2c" });
  });

  it("treats a provider error as an expired link", () => {
    expect(parseRecoveryCallback(params("error=otp_expired"))).toEqual({
      kind: "invalid",
      reason: "expired",
    });
  });

  it("lets the provider error win over a code or a token", () => {
    expect(
      parseRecoveryCallback(params("error=access_denied&code=8f2c&token_hash=abc&type=recovery")),
    ).toEqual({ kind: "invalid", reason: "expired" });
  });

  it("reports a link with no parameters as missing", () => {
    expect(parseRecoveryCallback(params(""))).toEqual({ kind: "invalid", reason: "missing" });
    expect(parseRecoveryCallback(params("type=recovery"))).toEqual({
      kind: "invalid",
      reason: "missing",
    });
    expect(parseRecoveryCallback(params("code=%20"))).toEqual({
      kind: "invalid",
      reason: "missing",
    });
  });
});

describe("validateNewPassword", () => {
  it("rejects an empty password", () => {
    expect(validateNewPassword("", "")).toEqual({
      ok: false,
      field: "password",
      message: "Enter a new password.",
    });
  });

  it("rejects a short password", () => {
    const short = "a".repeat(MIN_PASSWORD_LENGTH - 1);
    expect(validateNewPassword(short, short)).toEqual({
      ok: false,
      field: "password",
      message: `Use at least ${MIN_PASSWORD_LENGTH} characters.`,
    });
  });

  it("rejects a mismatched confirmation", () => {
    expect(validateNewPassword("correct horse battery", "correct horse batterY")).toEqual({
      ok: false,
      field: "confirm",
      message: "The two passwords do not match.",
    });
  });

  it("accepts a valid pair, including spaces", () => {
    expect(validateNewPassword("correct horse battery", "correct horse battery")).toEqual({
      ok: true,
    });
  });

  it("does not trim, so a padded password is judged as typed", () => {
    expect(validateNewPassword("  12345678  ", "12345678")).toEqual({
      ok: false,
      field: "confirm",
      message: "The two passwords do not match.",
    });
  });
});

describe("recovery route and action safety", () => {
  const route = read("src/app/auth/confirm/route.ts");
  const action = read("src/app/account/password/actions.ts");
  const page = read("src/app/account/password/page.tsx");

  it("handles both link shapes and validates the redirect target", () => {
    expect(route).toContain("verifyOtp");
    expect(route).toContain("exchangeCodeForSession");
    expect(route).toContain("safeRedirectPath");
    expect(route).toContain('"/account/password"');
    expect(route).toContain('"/access-recovery?state=expired"');
  });

  it("never logs the code, the token or the provider error", () => {
    expect(route).not.toContain("console.log");
    expect(route).not.toContain("console.error");
    expect(route).not.toContain("console.warn");
  });

  it("uses no privileged client and creates no account", () => {
    for (const source of [route, action, page]) {
      expect(source).not.toContain("service_role");
      expect(source).not.toContain("createUser");
      expect(source).not.toContain("inviteUserByEmail");
      expect(source).not.toContain("resetPasswordForEmail");
    }
  });

  it("updates the signed-in account only, then ends the recovery session", () => {
    expect(action).toContain("updateUser({ password })");
    expect(action).toContain("getCurrentAccount");
    expect(action).toContain("signOut");
    expect(action).toContain('redirect("/login?password=updated")');
  });

  it("shows an expired state instead of redirecting away from the reason", () => {
    expect(page).toContain("This link is no longer valid");
    expect(page).toContain('href="/access-recovery"');
    expect(page).not.toContain("redirect(");
  });
});
