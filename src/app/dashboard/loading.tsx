export default function DashboardLoading() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6" aria-busy="true" aria-live="polite">
      <div className="h-6 w-40 animate-pulse rounded-lg bg-line/70" />
      <div className="mt-2 h-4 w-64 animate-pulse rounded-lg bg-line/50" />
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <div className="h-28 animate-pulse rounded-2xl bg-line/40" />
        <div className="h-28 animate-pulse rounded-2xl bg-line/40" />
      </div>
      <span className="sr-only">Loading dashboard…</span>
    </div>
  );
}
