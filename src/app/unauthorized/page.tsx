import type { Metadata } from "next";
import Link from "next/link";

import { signOut } from "@/app/login/actions";
import { Button } from "@/components/ui/button";
import { getCurrentAccount } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "No access",
};

export default async function UnauthorizedPage() {
  const account = await getCurrentAccount();

  const reason = !account
    ? "This account is not provisioned in Stockwise. Ask the Owner or Manager to create your staff account."
    : account.status !== "active"
      ? "This account has been deactivated and can no longer sign in or access recorded data."
      : "Your role does not include the page you tried to open.";

  return (
    <main className="flex min-h-dvh flex-col justify-center bg-shell px-4 py-10">
      <div className="mx-auto w-full max-w-sm rounded-2xl border border-line bg-surface p-6 text-center">
        <span className="mx-auto inline-flex size-11 items-center justify-center rounded-2xl bg-danger-soft text-lg font-bold text-danger">
          !
        </span>
        <h1 className="mt-3 text-xl font-semibold text-ink">You do not have access</h1>
        <p className="mt-2 text-sm text-muted">{reason}</p>

        {account ? (
          <p className="mt-3 text-xs text-muted">
            Signed in as {account.email} · role {account.role}
          </p>
        ) : null}

        <div className="mt-5 flex flex-col gap-2">
          <form action={signOut}>
            <Button type="submit" variant="secondary" className="w-full">
              Sign out
            </Button>
          </form>
          <Link
            href="/dashboard"
            className="inline-flex min-h-11 items-center justify-center rounded-xl text-sm font-semibold text-brand hover:bg-brand-soft"
          >
            Back to dashboard
          </Link>
        </div>
      </div>
    </main>
  );
}
