import type { Metadata } from "next";
import Link from "next/link";

import { RecoveryForm } from "@/app/access-recovery/recovery-form";
import { StockwiseMark } from "@/components/brand/stockwise-brand";
import { ChevronLeftIcon } from "@/components/figma-icons";

export const metadata: Metadata = {
  title: "Access recovery",
};

/**
 * A02 — Access Recovery.
 *
 * Follows design-reference/figma/screenshots/a02-access-recovery.png: back
 * chevron in a 44 px touch target, centred 24 px title, left-aligned subtitle,
 * a 44 px field with its hint and a full-width 48 px primary button.
 *
 * The shared brand mark sits above the title so the two authentication screens
 * carry the same identity. The mark is the A01 component; only the mark is
 * shown here, because the screen already has its own page title.
 */
export default async function AccessRecoveryPage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>;
}) {
  // `state=expired` comes from the recovery callback when a link is already
  // used, expired or unreadable. The reason is shown on this screen instead of
  // a silent redirect to the login page.
  const { state } = await searchParams;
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
          Access Recovery
        </h1>
        <span aria-hidden="true" className="size-11 shrink-0" />
      </div>

      <p className="mt-1 text-sm leading-5 text-body">Recover access to your account.</p>

      {state === "expired" ? (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-danger-soft p-3 text-sm font-medium leading-5 text-danger"
        >
          That recovery link is no longer valid. Recovery links work once and expire. Request a new
          one below.
        </p>
      ) : null}

      <div className="mt-10">
        <RecoveryForm />
      </div>
    </main>
  );
}
