import Link from "next/link";

import { AlertIcon } from "@/components/figma-icons";
import type { Role } from "@/lib/auth/roles";

/**
 * In-app access restriction.
 *
 * The Figma file has no screen or component for "this role may not open this
 * section", so this is the minimal treatment proposed for Phase 1.5, built from
 * the approved design language: a 12 px white card on sw/background, a 1 px
 * sw/border, sw/text for the title, sw/text-secondary for the body, a 12 px
 * tinted icon tile and the 48 px primary button.
 *
 * It reveals only the signed-in user's own role and the section name — no
 * restricted records, counts or identifiers.
 */
export function AccessRestricted({ role, section }: { role: Role; section: string }) {
  return (
    <section
      aria-labelledby="access-restricted-title"
      className="rounded-xl border border-line bg-surface p-6 text-center"
    >
      <span className="mx-auto flex size-11 items-center justify-center rounded-xl bg-brand-soft">
        <AlertIcon className="size-6 text-brand" />
      </span>
      <h2 id="access-restricted-title" className="mt-3 text-lg font-semibold leading-6 text-ink">
        No access to {section}
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-body">
        Your role ({role}) doesn&apos;t include {section}. Ask the Owner or Manager if you need access
        to this section.
      </p>
      <Link
        href="/dashboard"
        className="mt-5 inline-flex min-h-[54px] w-full items-center justify-center rounded-xl bg-brand px-4 text-base font-semibold text-white transition-colors hover:bg-brand-strong"
      >
        Back to Dashboard
      </Link>
    </section>
  );
}
