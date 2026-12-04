export default function Loading() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-shell" aria-busy="true" aria-live="polite">
      <span className="size-6 animate-spin rounded-full border-2 border-line border-t-brand" />
      <span className="sr-only">Loading…</span>
    </div>
  );
}
