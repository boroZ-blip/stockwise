import type { ReactNode } from "react";

/**
 * A labelled group of form fields inside a card (SW-UIX-01 / SW-UIX-06).
 *
 * The approved frames place section titles inside a card, never on the border,
 * so this replaces the `<fieldset>` + `<legend>` pattern used by the count,
 * receiving and non-sale forms. A native `<fieldset>` has
 * `min-inline-size: min-content`, and a long single-line `<legend>` sets that
 * minimum above the 358 px mobile column — the cause of the 104 px overflow on
 * Inventory Count. A `<div role="group" aria-labelledby>` keeps the same
 * accessible grouping without that minimum width.
 *
 * `id` is required so the label association is explicit and stable (the same
 * id is used by the heading and by `aria-labelledby`).
 */
export function FieldGroup({
  id,
  heading,
  description,
  children,
  className = "",
}: {
  id: string;
  heading: string;
  description?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-xl border border-line bg-surface p-4 ${className}`.trim()}>
      <h2 id={id} className="text-base font-semibold leading-6 text-ink">
        {heading}
      </h2>
      {description ? <p className="mt-1 text-sm leading-relaxed text-body">{description}</p> : null}
      <div role="group" aria-labelledby={id} className="mt-3 min-w-0">
        {children}
      </div>
    </section>
  );
}
