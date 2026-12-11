import type { ReactNode } from "react";

/**
 * One section heading scale (SW-UIX-27).
 *
 * The approved scale is 24 page title / 18 section / 16 card / 14 label.
 * `AppShell` owns the 24 px page title, so this component covers the two levels
 * below it. The semantic level is separate from the size: a card inside a
 * section still uses `h3` at the card size, so the document outline stays
 * correct whatever the visual weight is.
 */
const SIZES = {
  section: "text-lg font-semibold leading-6",
  card: "text-base font-semibold leading-6",
} as const;

export function SectionHeading({
  id,
  children,
  level = 2,
  size = "section",
  description,
  className = "",
}: {
  id?: string;
  children: ReactNode;
  level?: 2 | 3;
  size?: keyof typeof SIZES;
  description?: string;
  className?: string;
}) {
  const Tag = level === 2 ? "h2" : "h3";

  return (
    <div className={className}>
      <Tag id={id} className={`${SIZES[size]} text-ink`.trim()}>
        {children}
      </Tag>
      {description ? (
        <p className="mt-1 text-sm leading-5 text-body">{description}</p>
      ) : null}
    </div>
  );
}
