"use client";

import { useEffect } from "react";

/**
 * The id of the first invalid field in visual order (SW-UIX-03), or null.
 *
 * `order` is the field order of the form; the first field with a message wins,
 * so focus lands on the topmost problem rather than on whichever error object
 * happens to be enumerated first.
 */
export function firstInvalidFieldId(
  errors: Record<string, string | undefined> | null | undefined,
  order: readonly string[],
  prefix = "field-",
): string | null {
  if (!errors) return null;
  for (const field of order) {
    if (errors[field]) return `${prefix}${field}`;
  }
  return null;
}

/**
 * Moves focus to the first invalid field after a failed validation submit.
 *
 * It runs only when `errors` changes to a non-empty set, so the initial render
 * and unrelated state changes never steal focus. Callers pass a module-level
 * `order` constant so the effect does not re-run on every render. `field-*` ids
 * are the ids the fields already carry, so the target is reached by id rather
 * than by DOM query order.
 *
 * Wave 4: the field is brought into view after it takes focus, so the message
 * below it is visible and focus never lands off screen.
 */
export function useFocusFirstInvalid(
  errors: Record<string, string | undefined> | null | undefined,
  order: readonly string[],
  prefix = "field-",
) {
  useEffect(() => {
    const id = firstInvalidFieldId(errors, order, prefix);
    if (!id) return;
    const field = document.getElementById(id);
    if (!field) return;
    field.focus({ preventScroll: true });
    field.scrollIntoView({ block: "nearest" });
  }, [errors, order, prefix]);
}
