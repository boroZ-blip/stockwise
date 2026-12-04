import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[390px] flex-col items-center justify-center gap-3 bg-shell px-4 text-center sm:border-x sm:border-line">
      <p className="text-sm font-semibold text-muted">404</p>
      <h1 className="text-2xl font-bold leading-8 text-ink">Page not found</h1>
      <p className="max-w-sm text-sm leading-relaxed text-body">
        The page you asked for does not exist, or it belongs to a module that has not been built yet.
      </p>
      <Link
        href="/dashboard"
        className="mt-2 inline-flex min-h-[54px] items-center justify-center rounded-xl bg-brand px-4 text-base font-semibold text-white transition-colors hover:bg-brand-strong"
      >
        Go to Dashboard
      </Link>
    </main>
  );
}
