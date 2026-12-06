export default function InventoryLoading() {
  return (
    <div
      className="mx-auto w-full max-w-[390px] px-4 pt-8"
      aria-busy="true"
      aria-live="polite"
    >
      <div className="h-8 w-40 animate-pulse rounded-lg bg-line/70" />
      <div className="mt-2 h-4 w-56 animate-pulse rounded-lg bg-line/50" />
      <div className="mt-6 h-12 animate-pulse rounded-xl bg-line/40" />
      <div className="mt-3 h-24 animate-pulse rounded-xl bg-line/40" />
      <div className="mt-3 h-24 animate-pulse rounded-xl bg-line/40" />
      <div className="mt-3 h-24 animate-pulse rounded-xl bg-line/40" />
      <span className="sr-only">Loading inventory…</span>
    </div>
  );
}
