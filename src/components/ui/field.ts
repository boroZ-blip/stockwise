/**
 * The shared form-control recipe for the inventory forms (SW-UIX-03).
 *
 * Geometry is the approved 48 px control with a 12 px radius. The only thing a
 * field's state changes is its border: `sw/border` normally, and `sw/error`
 * when the field has a validation message. The message itself stays associated
 * through `aria-invalid` / `aria-describedby` on the field.
 */
export function fieldClass(invalid: boolean): string {
  return [
    "mt-1 block w-full min-h-[48px] rounded-xl border bg-surface px-3 text-base text-ink",
    invalid ? "border-danger" : "border-line",
  ].join(" ");
}
