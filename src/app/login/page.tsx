import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { LoginForm } from "@/app/login/login-form";
import { StockwiseLockUp } from "@/components/brand/stockwise-brand";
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
 *
 * The plain wordmark is replaced by the approved brand lock-up (§8): mark,
 * 12 px gap, wordmark, then the existing tagline beneath it. Sign-in logic,
 * fields and validation are unchanged.
 */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; password?: string }>;
}) {
  const account = await getCurrentAccount();
  if (account?.status === "active") redirect("/dashboard");

  const { next, password } = await searchParams;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[390px] flex-col justify-center bg-shell px-4 py-10 sm:border-x sm:border-line">
      <div className="text-center">
        <h1>
          <span className="sr-only">Stockwise</span>
          <StockwiseLockUp />
        </h1>
        <p className="mt-3 text-base leading-6 text-body">
          Inventory &amp; POS for small retail businesses
        </p>
      </div>

      <div className="mt-10">
        {password === "updated" ? (
          <p
            role="status"
            className="rounded-xl bg-success-soft p-3 text-sm font-medium leading-5 text-success"
          >
            Password updated. Sign in with your new password.
          </p>
        ) : null}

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
