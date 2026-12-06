/**
 * Route protection map.
 *
 * Every authenticated section is listed here. The proxy only redirects
 * anonymous visitors; role authorization is re-checked on the server in each
 * page (`requireAccount` + `can`) and independently by PostgreSQL RLS.
 */

export const PROTECTED_PREFIXES = [
  "/dashboard",
  "/inventory",
  "/pos",
  "/reports",
  "/more",
  "/ai",
] as const;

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
