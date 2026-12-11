import type { Metadata } from "next";
import Link from "next/link";

import { PasswordForm } from "@/app/account/password/password-form";
import { StockwiseMark } from "@/components/brand/stockwise-brand";
import { ChevronLeftIcon } from "@/components/figma-icons";
import { getCurrentAccount } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Set a new password",
};

/**
 * Set a new password (Wave 6, FR-007 / NFR-034).
 *
 * Reachable only with the session that the recovery link created. The page does
 * not redirect when there is no session: it says why, and offers a new link.
 * A redirect would hide the reason and leave the user at the login screen with
 * no explanation.
 *
 * The layout reuses the access-recovery column (390 px, the same mark, the same
 * 44 px back target and the same field geometry), so the two auth screens stay
 * one family on a phone and on a desktop.
 */
export default async function SetPasswordPage() {
  const account = await getCurrentAccount();

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[390px] flex-col bg-shell px-4 pb-10 pt-8 sm:border-x sm:border-line">
      <div className="mb-6 flex justify-center">
        <StockwiseMark />
      </div>

      <div className="flex items-center gap-2">
        <Link
          href="/login"
          aria-label="Back to sign in"
          className="-ml-2 flex size-11 shrink-0 items-center justify-center rounded-xl text-body transition-colors hover:bg-chip"
        >
          <ChevronLeftIcon className="size-6" />
        </Link>
        <h1 className="min-w-0 flex-1 text-center text-2xl font-bold leading-8 text-ink">
          New Password
        </h1>
        <span aria-hidden="true" className="size-11 shrink-0" />
      </div>

      {account === null ? (
        <>
          <p className="mt-1 text-sm leading-5 text-body">Set a new password for your account.</p>

          <div className="mt-10 rounded-xl border border-line bg-surface p-4">
            <h2 className="text-base font-semibold leading-6 text-ink">
              This link is no longer valid
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-body">
              Recovery links work once and expire. Request a new link, then open it on this device.
            </p>
            <Link
              href="/access-recovery"
              className="mt-4 inline-flex min-h-[54px] w-full items-center justify-center rounded-xl bg-brand px-4 text-base font-semibold text-white transition-colors hover:bg-brand-strong"
            >
              Request a new link
            </Link>
            <Link
              href="/login"
              className="mt-2 inline-flex min-h-[54px] w-full items-center justify-center rounded-xl border border-line bg-surface px-4 text-base font-semibold text-ink transition-colors hover:bg-chip"
            >
              Back to sign in
            </Link>
          </div>
        </>
      ) : (
        <>
          <p className="mt-1 text-sm leading-5 text-body">
            Choose a new password for {account.username}.
          </p>

          <div className="mt-10">
            <PasswordForm />
          </div>
        </>
      )}
    </main>
  );
}
