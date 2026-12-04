import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { LoginForm } from "@/app/login/login-form";
import { safeRedirectPath } from "@/lib/auth/routes";
import { getCurrentAccount } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Sign in",
};

/**
 * A01 — Login.
 *
 * Layout, type, colours, field geometry and the error treatment follow
 * design-reference/figma/screenshots/a01-login.png. The screen is centred in a
 * 390 px column so the mobile composition is preserved on wider screens.
 */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const account = await getCurrentAccount();
  if (account?.status === "active") redirect("/dashboard");

  const { next } = await searchParams;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[390px] flex-col justify-center bg-shell px-4 py-10 sm:border-x sm:border-line">
      <div className="text-center">
        <h1 className="text-[28px] font-bold leading-tight text-ink">Stockwise</h1>
        <p className="mt-2 text-base leading-6 text-body">
          Inventory &amp; POS for small retail businesses
        </p>
      </div>

      <div className="mt-16">
        <LoginForm next={safeRedirectPath(next, "")} />

        <Link
          href="/access-recovery"
          className="mt-10 block text-center text-sm font-semibold text-brand"
        >
          Forgot password?
        </Link>
      </div>
    </main>
  );
}
