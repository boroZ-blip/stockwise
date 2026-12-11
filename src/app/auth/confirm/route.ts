import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";

import { parseRecoveryCallback } from "@/lib/auth/recovery";
import { safeRedirectPath } from "@/lib/auth/routes";
import { createClient } from "@/lib/supabase/server";

/**
 * Password-recovery callback (Wave 6, FR-007).
 *
 * Public route: the proxy does not protect it, and it must stay reachable while
 * the visitor is signed out. It turns a recovery link into one authenticated
 * session and nothing else.
 *
 * Two link shapes are accepted (see `src/lib/auth/recovery.ts`): a token hash
 * from the recovery email template, or the PKCE auth code. On success the
 * browser is redirected so it receives the session cookie with the response.
 * A plain 200 would leave the cookie unset and the next screen would report a
 * missing session.
 *
 * No token, code, email or provider error text is logged, returned in a URL or
 * stored anywhere.
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const callback = parseRecoveryCallback(url.searchParams);

  if (callback.kind === "invalid") {
    redirect("/access-recovery?state=expired");
  }

  const supabase = await createClient();

  const { error } =
    callback.kind === "token"
      ? await supabase.auth.verifyOtp({ type: "recovery", token_hash: callback.tokenHash })
      : await supabase.auth.exchangeCodeForSession(callback.code);

  if (error) {
    redirect("/access-recovery?state=expired");
  }

  // Only a same-origin path may be used, and the default is the set-password
  // screen rather than the dashboard: a recovery session exists to change the
  // password, not to browse.
  redirect(safeRedirectPath(url.searchParams.get("next"), "/account/password"));
}
