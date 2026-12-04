export default function DashboardLoading() {
  return (
    <div
      className="mx-auto w-full max-w-[390px] px-4 pt-8"
      aria-busy="true"
      aria-live="polite"
    >
      <div className="h-8 w-44 animate-pulse rounded-lg bg-line/70" />
      <div className="mt-2 h-4 w-56 animate-pulse rounded-lg bg-line/50" />
      <div className="mt-6 grid grid-cols-2 gap-3">
        <div className="h-24 animate-pulse rounded-xl bg-line/40" />
        <div className="h-24 animate-pulse rounded-xl bg-line/40" />
      </div>
      <div className="mt-6 h-28 animate-pulse rounded-xl bg-line/40" />
      <span className="sr-only">Loading dashboard…</span>
    </div>
  );
}
