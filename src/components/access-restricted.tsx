import { AlertIcon } from "@/components/figma-icons";
import { LinkButton } from "@/components/ui/link-button";
import { SectionHeading } from "@/components/ui/section-heading";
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
      <SectionHeading id="access-restricted-title" className="mt-3">
        No access to {section}
      </SectionHeading>
      <p className="mt-2 text-sm leading-relaxed text-body">
        Your role ({role}) doesn&apos;t include {section}. Ask the Owner or Manager if you need access
        to this section.
      </p>
      <LinkButton href="/dashboard" className="mt-5 w-full">
        Back to Dashboard
      </LinkButton>
    </section>
  );
}
