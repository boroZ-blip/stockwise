import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { LoginForm } from "@/app/login/login-form";
import { safeRedirectPath } from "@/lib/auth/routes";
import { getCurrentAccount } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Sign in",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const account = await getCurrentAccount();
  if (account?.status === "active") redirect("/dashboard");

  const { next } = await searchParams;

  return (
    <main className="flex min-h-dvh flex-col justify-center bg-shell px-4 py-10">
      <div className="mx-auto w-full max-w-sm">
        <div className="mb-6 flex flex-col gap-1">
          <span className="inline-flex size-11 items-center justify-center rounded-2xl bg-brand text-lg font-bold text-white">
            S
          </span>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight text-ink">Stockwise</h1>
          <p className="text-sm text-muted">Inventory and point of sale. Sign in with your staff account.</p>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-5 shadow-[0_1px_2px_rgba(20,32,28,0.05)]">
          <LoginForm next={safeRedirectPath(next, "")} />
        </div>

        <p className="mt-4 text-center text-xs leading-relaxed text-muted">
          Accounts are created by the Owner or Manager. There is no self-registration.
          <br />
          Lost access? Ask the Owner to reset your password or{" "}
          <Link href="/unauthorized" className="font-medium text-brand underline-offset-2 hover:underline">
            read about access
          </Link>
          .
        </p>
      </div>
    </main>
  );
}
