import type { ReactNode, SVGProps } from "react";

/**
 * A small set of line icons for screens the Figma export has no icon for
 * (the M01 workspace rows and the inventory action row).
 *
 * Geometry follows the approved exported set: a 24 px view box, 2 px stroke,
 * round caps and joins, `currentColor`. No colour, fill or shadow is baked in.
 * These are not traced from Figma; they exist so a row can carry an approved
 * icon tile without inventing a new visual language.
 */

type IconProps = SVGProps<SVGSVGElement>;

function LineIcon({
  className = "size-5",
  children,
  ...props
}: IconProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      {children}
    </svg>
  );
}

/** Accounts and roles. */
export const UsersIcon = (props: IconProps) => (
  <LineIcon {...props}>
    <path d="M16 19v-1.5a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4V19" />
    <circle cx="9" cy="7" r="3.25" />
    <path d="M22 19v-1.5a4 4 0 0 0-3-3.87" />
    <path d="M16.5 4.13a3.25 3.25 0 0 1 0 6.24" />
  </LineIcon>
);

/** Adjustments and tuning. */
export const SlidersIcon = (props: IconProps) => (
  <LineIcon {...props}>
    <path d="M4 6h10" />
    <path d="M18 6h2" />
    <path d="M4 12h4" />
    <path d="M12 12h8" />
    <path d="M4 18h12" />
    <path d="M20 18h0.01" />
    <circle cx="16" cy="6" r="2" />
    <circle cx="10" cy="12" r="2" />
    <circle cx="18" cy="18" r="2" />
  </LineIcon>
);

/** Delegated authority and permissions. */
export const ShieldIcon = (props: IconProps) => (
  <LineIcon {...props}>
    <path d="M12 21s7-3.5 7-9V5.5L12 3 5 5.5V12c0 5.5 7 9 7 9Z" />
    <path d="M9 12l2 2 4-4" />
  </LineIcon>
);

/** Pending requests. */
export const InboxIcon = (props: IconProps) => (
  <LineIcon {...props}>
    <path d="M3 12h5l2 2.5h4l2-2.5h5" />
    <path d="M5.5 4h13l2.5 8v6.5a1.5 1.5 0 0 1-1.5 1.5H4.5A1.5 1.5 0 0 1 3 18.5V12Z" />
  </LineIcon>
);

/** Returns, refunds and corrections. */
export const RefreshIcon = (props: IconProps) => (
  <LineIcon {...props}>
    <path d="M9 3.5A8.5 8.5 0 1 0 20.5 12" />
    <path d="M20.5 4.5V12h-7.5" />
  </LineIcon>
);

/** Movement history as a list of rows. */
export const ListIcon = (props: IconProps) => (
  <LineIcon {...props}>
    <path d="M8 6h12" />
    <path d="M8 12h12" />
    <path d="M8 18h12" />
    <path d="M4 6h0.01" />
    <path d="M4 12h0.01" />
    <path d="M4 18h0.01" />
  </LineIcon>
);

/** Information, used by the shared alert banner. */
export const InfoIcon = (props: IconProps) => (
  <LineIcon {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5" />
    <path d="M12 8h0.01" />
  </LineIcon>
);

/** Removing a conversation to the trash. */
export const TrashIcon = (props: IconProps) => (
  <LineIcon {...props}>
    <path d="M4 7h16" />
    <path d="M9 7V5h6v2" />
    <path d="M6 7l1 12.5a1.5 1.5 0 0 0 1.5 1.5h7a1.5 1.5 0 0 0 1.5-1.5L18 7" />
    <path d="M10 11v6" />
    <path d="M14 11v6" />
  </LineIcon>
);

/** A row chevron, drawn with the same geometry as the back chevron. */
export const ChevronRightIcon = (props: IconProps) => (
  <LineIcon {...props}>
    <path d="M9 6l6 6-6 6" />
  </LineIcon>
);
