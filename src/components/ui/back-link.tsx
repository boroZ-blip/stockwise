import Link from "next/link";

import { ChevronLeftIcon } from "@/components/figma-icons";

/**
 * One back control for every secondary screen (SW-UIX-11).
 *
 * The approved frames draw back navigation as a chevron button, never as an
 * underlined content link, so this keeps a chevron, a human-readable label, a
 * 44 px tap target and no underline. It is placed directly below the page
 * header, which `AppShell` renders, so it is the first child of the page
 * content.
 *
 * Destination and access control are the caller's: this primitive only draws
 * the control.
 */
export function BackLink({
  href,
  label,
  className = "",
}: {
  href: string;
  label: string;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={`inline-flex min-h-[44px] items-center gap-1 text-sm font-medium text-brand no-underline ${className}`.trim()}
    >
      <ChevronLeftIcon className="size-4 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </Link>
  );
}
