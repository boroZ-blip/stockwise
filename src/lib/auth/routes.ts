/**
 * Route protection map.
 *
 * `/dashboard` is the only authenticated area in Phase 1. Anything added under
 * it inherits protection from both the proxy and the server-side checks in
 * `src/lib/auth/session.ts`.
 */

export const PROTECTED_PREFIXES = ["/dashboard"] as const;

export function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/** Only same-origin absolute paths may be used as a post-login destination. */
export function safeRedirectPath(candidate: string | null | undefined, fallback = "/dashboard") {
  if (!candidate) return fallback;
  if (!candidate.startsWith("/") || candidate.startsWith("//")) return fallback;
  if (candidate.startsWith("/login")) return fallback;
  return candidate;
}
