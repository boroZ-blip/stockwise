import type { ReactNode, SVGProps } from "react";

/**
 * Icon vectors taken from the approved Figma export
 * (`design-reference/figma/assets/icons/`).
 *
 * The exported SVGs bake the colour of one state (for example the active blue
 * of the dashboard tab) into each stroke. Here the paint is bound to
 * `currentColor` so the same vector can render the active/inactive token
 * colours the design uses (sw/primary, sw/text-muted). Geometry, stroke widths
 * and view boxes are unchanged. The export's opaque background rectangle is
 * omitted so icons sit on tinted surfaces.
 *
 * `PackageIcon` keeps the export's literal teal (#0F766E): that value is not a
 * `sw/*` variable, so it is documented as a literal fill in DESIGN_TOKENS.md.
 */

type IconProps = SVGProps<SVGSVGElement>;

function FigmaIcon({
  viewBox,
  strokeWidth = 2,
  className = "size-6",
  children,
  ...props
}: IconProps & { viewBox: string; strokeWidth?: string | number; children: ReactNode }) {
  return (
    <svg
      viewBox={viewBox}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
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

/* Bottom navigation — icon-dashboard.svg, icon-inventory.svg, icon-pos.svg,
   icon-reports.svg, icon-more.svg */
export const DashboardIcon = (props: IconProps) => (
  <FigmaIcon viewBox="0 0 24 24" {...props}>
    <path d="M3 9L12 2L21 9V20C21 20.5304 20.7893 21.0391 20.4142 21.4142C20.0391 21.7893 19.5304 22 19 22H5C4.46957 22 3.96086 21.7893 3.58579 21.4142C3.21071 21.0391 3 20.5304 3 20V9Z" />
    <path d="M9 22V12H15V22" />
  </FigmaIcon>
);

export const InventoryIcon = (props: IconProps) => (
  <FigmaIcon viewBox="0 0 24 24" {...props}>
    <path d="M21 8.00002C20.9996 7.6493 20.9071 7.30483 20.7315 7.00119C20.556 6.69754 20.3037 6.44539 20 6.27002L13 2.27002C12.696 2.09449 12.3511 2.00208 12 2.00208C11.6489 2.00208 11.304 2.09449 11 2.27002L4 6.27002C3.69626 6.44539 3.44398 6.69754 3.26846 7.00119C3.09294 7.30483 3.00036 7.6493 3 8.00002V16C3.00036 16.3508 3.09294 16.6952 3.26846 16.9989C3.44398 17.3025 3.69626 17.5547 4 17.73L11 21.73C11.304 21.9056 11.6489 21.998 12 21.998C12.3511 21.998 12.696 21.9056 13 21.73L20 17.73C20.3037 17.5547 20.556 17.3025 20.7315 16.9989C20.9071 16.6952 20.9996 16.3508 21 16V8.00002Z" />
    <path d="M3.3 7L12 12L20.7 7" />
    <path d="M12 22V12" />
  </FigmaIcon>
);

export const PosIcon = (props: IconProps) => (
  <FigmaIcon viewBox="0 0 24 24" {...props}>
    <path d="M8 22C8.55228 22 9 21.5523 9 21C9 20.4477 8.55228 20 8 20C7.44772 20 7 20.4477 7 21C7 21.5523 7.44772 22 8 22Z" fill="currentColor" stroke="none" />
    <path d="M19 22C19.5523 22 20 21.5523 20 21C20 20.4477 19.5523 20 19 20C18.4477 20 18 20.4477 18 21C18 21.5523 18.4477 22 19 22Z" fill="currentColor" stroke="none" />
    <path d="M2.05 2.04999H4.05L6.71 14.47C6.80758 14.9248 7.06067 15.3315 7.42571 15.6198C7.79076 15.9082 8.24491 16.0603 8.71 16.05H18.49C18.9452 16.0493 19.3865 15.8933 19.741 15.6078C20.0956 15.3224 20.3421 14.9245 20.44 14.48L22.09 7.04999H5.12" />
  </FigmaIcon>
);

export const ReportsIcon = (props: IconProps) => (
  <FigmaIcon viewBox="0 0 24 24" {...props}>
    <path d="M3 3V19C3 19.5304 3.21071 20.0391 3.58579 20.4142C3.96086 20.7893 4.46957 21 5 21H21" />
    <path d="M18 17V9" />
    <path d="M13 17V5" />
    <path d="M8 17V14" />
  </FigmaIcon>
);

export const MoreIcon = (props: IconProps) => (
  <FigmaIcon viewBox="0 0 24 24" {...props}>
    <path d="M12 13C12.5523 13 13 12.5523 13 12C13 11.4477 12.5523 11 12 11C11.4477 11 11 11.4477 11 12C11 12.5523 11.4477 13 12 13Z" fill="currentColor" stroke="none" />
    <path d="M19 13C19.5523 13 20 12.5523 20 12C20 11.4477 19.5523 11 19 11C18.4477 11 18 11.4477 18 12C18 12.5523 18.4477 13 19 13Z" fill="currentColor" stroke="none" />
    <path d="M5 13C5.55228 13 6 12.5523 6 12C6 11.4477 5.55228 11 5 11C4.44772 11 4 11.4477 4 12C4 12.5523 4.44772 13 5 13Z" fill="currentColor" stroke="none" />
  </FigmaIcon>
);

/* Alert / warning — icon-alert.svg (18×18, 1.95 stroke) */
export const AlertIcon = (props: IconProps) => (
  <FigmaIcon viewBox="0 0 18 18" strokeWidth={1.95} {...props}>
    <path d="M16.2973 13.5L10.2973 3C10.1665 2.76915 9.97678 2.57714 9.74752 2.44355C9.51826 2.30996 9.25767 2.23958 8.99232 2.23958C8.72698 2.23958 8.46639 2.30996 8.23713 2.44355C8.00787 2.57714 7.81815 2.76915 7.68733 3L1.68733 13.5C1.55509 13.729 1.48575 13.9889 1.48633 14.2534C1.48692 14.5178 1.55741 14.7774 1.69066 15.0059C1.82391 15.2343 2.01519 15.4234 2.2451 15.5541C2.47501 15.6848 2.73538 15.7524 2.99983 15.75H14.9998C15.263 15.7497 15.5215 15.6802 15.7493 15.5485C15.9771 15.4167 16.1662 15.2273 16.2977 14.9993C16.4292 14.7714 16.4984 14.5128 16.4983 14.2496C16.4982 13.9864 16.4289 13.7279 16.2973 13.5Z" />
    <path d="M9 6.75V9.75" />
    <path d="M9 12.75H9.0075" />
  </FigmaIcon>
);

/* Dashboard low-stock attention icon — icon-warning.svg (22×22) */
export const WarningIcon = (props: IconProps) => (
  <FigmaIcon viewBox="0 0 22 22" strokeWidth={1.83333} {...props}>
    <path d="M19.9192 16.5L12.5858 3.66666C12.4259 3.38452 12.1941 3.14984 11.9138 2.98656C11.6336 2.82328 11.3151 2.73726 10.9908 2.73726C10.6665 2.73726 10.348 2.82328 10.0678 2.98656C9.78761 3.14984 9.55573 3.38452 9.39583 3.66666L2.0625 16.5C1.90088 16.7799 1.81613 17.0976 1.81684 17.4208C1.81756 17.744 1.90371 18.0613 2.06658 18.3405C2.22944 18.6197 2.46322 18.8509 2.74422 19.0106C3.02522 19.1703 3.34346 19.2529 3.66667 19.25H18.3333C18.655 19.2497 18.9709 19.1647 19.2493 19.0037C19.5278 18.8426 19.759 18.6112 19.9196 18.3325C20.0803 18.0539 20.1649 17.7379 20.1648 17.4162C20.1647 17.0945 20.08 16.7786 19.9192 16.5Z" />
    <path d="M11 8.25V11.9167" />
    <path d="M11 15.5833H11.01" />
  </FigmaIcon>
);

/* Inventory summary card — icon-package.svg (20×20), literal teal from the file */
export const PackageIcon = (props: IconProps) => (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    strokeWidth={1.66667}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className="size-5"
    {...props}
  >
    <g stroke="#0F766E">
      <path d="M6.25 3.55832L13.75 7.84999" />
      <path d="M17.5 6.66666C17.4997 6.37438 17.4225 6.08733 17.2763 5.83429C17.13 5.58125 16.9198 5.37112 16.6667 5.22499L10.8333 1.89166C10.58 1.74538 10.2926 1.66837 10 1.66837C9.70744 1.66837 9.42003 1.74538 9.16667 1.89166L3.33333 5.22499C3.08022 5.37112 2.86998 5.58125 2.72372 5.83429C2.57745 6.08733 2.5003 6.37438 2.5 6.66666V13.3333C2.5003 13.6256 2.57745 13.9126 2.72372 14.1657C2.86998 14.4187 3.08022 14.6289 3.33333 14.775L9.16667 18.1083C9.42003 18.2546 9.70744 18.3316 10 18.3316C10.2926 18.3316 10.58 18.2546 10.8333 18.1083L16.6667 14.775C16.9198 14.6289 17.13 14.4187 17.2763 14.1657C17.4225 13.9126 17.4997 13.6256 17.5 13.3333V6.66666Z" />
      <path d="M2.75 5.83334L10 10L17.25 5.83334" />
      <path d="M10 18.3333V10" />
    </g>
  </svg>
);

/* Today's sales transactions — icon-receipt.svg (16×16) */
export const ReceiptIcon = (props: IconProps) => (
  <FigmaIcon viewBox="0 0 16 16" strokeWidth={1.33333} className="size-4" {...props}>
    <path d="M2.66667 1.33331V14.6666L4.00001 14L5.33334 14.6666L6.66667 14L8.00001 14.6666L9.33334 14L10.6667 14.6666L12 14L13.3333 14.6666V1.33331L12 1.99998L10.6667 1.33331L9.33334 1.99998L8.00001 1.33331L6.66667 1.99998L5.33334 1.33331L4.00001 1.99998L2.66667 1.33331Z" />
    <path d="M5.33333 4.66669H10.6667" />
    <path d="M5.33333 7.33331H10.6667" />
  </FigmaIcon>
);

/* Quick actions — icon-plus.svg (20×20) and icon-checklist.svg (20×20) */
export const PlusIcon = (props: IconProps) => (
  <FigmaIcon viewBox="0 0 20 20" strokeWidth={1.66667} className="size-5" {...props}>
    <path d="M10 4.16669V15.8334" />
    <path d="M4.16667 10H15.8333" />
  </FigmaIcon>
);

export const ChecklistIcon = (props: IconProps) => (
  <FigmaIcon viewBox="0 0 20 20" strokeWidth={1.66667} className="size-5" {...props}>
    <path d="M7.5 9.16665L10 11.6666L18.3333 3.33331" />
    <path d="M17.5 10V15.8333C17.5 16.2754 17.3244 16.6993 17.0118 17.0118C16.6993 17.3244 16.2754 17.5 15.8333 17.5H4.16667C3.72464 17.5 3.30072 17.3244 2.98816 17.0118C2.67559 16.6993 2.5 16.2754 2.5 15.8333V4.16667C2.5 3.72464 2.67559 3.30072 2.98816 2.98816C3.30072 2.67559 3.72464 2.5 4.16667 2.5H13.3333" />
  </FigmaIcon>
);

/* Product search — icon-search.svg (20×20, 1.67 stroke) */
export const SearchIcon = (props: IconProps) => (
  <FigmaIcon viewBox="0 0 20 20" strokeWidth={1.66667} className="size-5" {...props}>
    <path d="M15.8333 9.16667C15.8333 12.8486 12.8486 15.8333 9.16667 15.8333C5.48477 15.8333 2.5 12.8486 2.5 9.16667C2.5 5.48477 5.48477 2.5 9.16667 2.5C12.8486 2.5 15.8333 5.48477 15.8333 9.16667Z" />
    <path d="M17.5 17.5L13.9167 13.9167" />
  </FigmaIcon>
);

/* Back navigation — icon-chevron-left.svg (24×24) */
export const ChevronLeftIcon = (props: IconProps) => (
  <FigmaIcon viewBox="0 0 24 24" {...props}>
    <path d="M15 18L9 12L15 6" />
  </FigmaIcon>
);

/* Status checks — icon-check-small.svg (9×9) and icon-success-check.svg (32×32) */
export const CheckSmallIcon = (props: IconProps) => (
  <FigmaIcon viewBox="0 0 9 9" strokeWidth={1.125} className="size-[9px]" {...props}>
    <path d="M7.5 2.25L3.375 6.375L1.5 4.5" />
  </FigmaIcon>
);

export const SuccessCheckIcon = (props: IconProps) => (
  <FigmaIcon viewBox="0 0 32 32" strokeWidth={2.66667} className="size-8" {...props}>
    <path d="M29.3334 16C29.3334 23.3638 23.3639 29.3333 16.0001 29.3333C8.63628 29.3333 2.66675 23.3638 2.66675 16C2.66675 8.6362 8.63628 2.66666 16.0001 2.66666C23.3639 2.66666 29.3334 8.6362 29.3334 16Z" />
    <path d="M10.6667 16L14.6667 20L21.3334 12" />
  </FigmaIcon>
);
