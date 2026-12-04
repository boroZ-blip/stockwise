"use client";

import { useEffect } from "react";

import { Button } from "@/components/ui/button";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Surfaced in the browser and Vercel logs; no credentials or tokens here.
    console.error("Unhandled application error", error.message);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[390px] flex-col items-center justify-center gap-3 bg-shell px-4 text-center">
      <h1 className="text-2xl font-bold leading-8 text-ink">Something went wrong</h1>
      <p className="max-w-sm text-sm leading-relaxed text-body">
        The page could not be loaded. Try again; if it keeps failing, tell the Owner or Manager.
      </p>
      {error.digest ? <p className="text-xs text-muted">Reference: {error.digest}</p> : null}
      <Button onClick={reset} className="mt-2 w-full">
        Try again
      </Button>
    </main>
  );
}
