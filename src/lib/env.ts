import { z } from "zod";

/**
 * Environment validation.
 *
 * Values are validated lazily (on first use) rather than at module load so that
 * a missing variable produces a clear, attributable error at the call site
 * instead of an opaque build-time crash.
 */

const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z
    .string()
    .trim()
    .url("NEXT_PUBLIC_SUPABASE_URL must be a valid URL, e.g. https://<ref>.supabase.co"),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z
    .string()
    .trim()
    .min(20, "NEXT_PUBLIC_SUPABASE_ANON_KEY looks too short to be a Supabase key"),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

let cachedPublicEnv: PublicEnv | null = null;

/** Browser-safe Supabase configuration. Throws a readable error if unset. */
export function getPublicEnv(): PublicEnv {
  if (cachedPublicEnv) return cachedPublicEnv;

  const parsed = publicEnvSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(
      `Invalid Supabase environment configuration (${details}). ` +
        "Copy .env.example to .env.local and fill in the project values.",
    );
  }

  cachedPublicEnv = parsed.data;
  return cachedPublicEnv;
}
