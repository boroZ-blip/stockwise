"use client";

/**
 * Print action for the read-only receipt page (Wave 6, 6B-1).
 *
 * The browser print dialog is enough: the receipt prints from the same DOM, so
 * no PDF service, no new dependency and no second copy of the document.
 */
export function PrintReceiptButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="print:hidden inline-flex min-h-[54px] w-full items-center justify-center rounded-xl border border-brand bg-surface px-4 text-base font-semibold text-brand transition-colors hover:bg-brand-soft"
    >
      Print receipt
    </button>
  );
}
