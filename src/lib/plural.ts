/**
 * Plural form of a countable word (SW-UIX-36).
 *
 * Quantity labels were hardcoded ("1 units"). This returns only the word, so
 * the caller keeps formatting the number: `${formatQuantity(n)} ${plural(n, "unit")}`.
 *
 * A magnitude of exactly one is singular; zero and every other value are
 * plural, which is how the product copy reads ("0 units", "1 unit", "2 units").
 * The magnitude is used because a stock movement stores a signed quantity, and
 * a single unit lost is written "-1 unit", not "-1 units".
 */
export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return Math.abs(count) === 1 ? singular : pluralForm;
}
