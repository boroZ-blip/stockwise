import type { SelectHTMLAttributes, ReactNode } from "react";

/**
 * Shared labeled select (Phase 6 design system).
 *
 * Geometry matches `Input`: 48 px high, radius 12, 1 px border, base text.
 * The label and the select are wrapped so the control is reachable by label
 * text and by `aria-label` on the select itself.
 */
export function Select({
  label,
  children,
  id,
  className = "",
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  children: ReactNode;
}) {
  const selectId = id ?? props.name;

  return (
    <label htmlFor={selectId} className="block text-sm font-medium leading-5 text-body">
      {label}
      <select
        id={selectId}
        className={[
          "mt-1 h-12 w-full rounded-xl border border-line bg-surface px-3 text-base text-ink",
          className,
        ]
          .join(" ")
          .trim()}
        {...props}
      >
        {children}
      </select>
    </label>
  );
}
