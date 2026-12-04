import type { Metadata } from "next";
import Link from "next/link";

import { RecoveryForm } from "@/app/access-recovery/recovery-form";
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
 */
export default function AccessRecoveryPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[390px] flex-col bg-shell px-4 pb-10 pt-8 sm:border-x sm:border-line">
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

      <div className="mt-10">
        <RecoveryForm />
      </div>
    </main>
  );
}
