import type { Metadata } from "next";
import Link from "next/link";

import { signOut } from "@/app/login/actions";
import { AlertIcon } from "@/components/figma-icons";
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

  const canReturn = account?.status === "active";

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[390px] flex-col justify-center bg-shell px-4 py-10 sm:border-x sm:border-line">
      <div className="rounded-xl border border-line bg-surface p-6 text-center">
        <span className="mx-auto flex size-11 items-center justify-center rounded-xl bg-danger-soft">
          <AlertIcon className="size-6 text-danger" />
        </span>
        <h1 className="mt-3 text-2xl font-bold leading-8 text-ink">You don&apos;t have access</h1>
        <p className="mt-2 text-sm leading-relaxed text-body">{reason}</p>

        {account ? (
          <p className="mt-3 text-xs leading-4 text-muted">
            Signed in as {account.email} · role {account.role}
          </p>
        ) : null}

        <div className="mt-6 flex flex-col gap-3">
          {canReturn ? (
            <Link
              href="/dashboard"
              className="inline-flex min-h-[54px] items-center justify-center rounded-xl bg-brand px-4 text-base font-semibold text-white transition-colors hover:bg-brand-strong"
            >
              Back to Dashboard
            </Link>
          ) : null}

          <form action={signOut}>
            <Button type="submit" variant="secondary" className="w-full">
              Sign out
            </Button>
          </form>
        </div>
      </div>
    </main>
  );
}
