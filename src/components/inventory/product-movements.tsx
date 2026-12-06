import { MovementHistory } from "@/components/inventory/movement-history";
import type { MovementListResult } from "@/lib/inventory/movements";

/**
 * M3 — per-product movement history (read-only). The page fetches the list
 * server-side under the caller's RLS scope and passes the result in; a load
 * failure renders a safe inline message, never a broken list.
 */
export function ProductMovements({ result }: { result: MovementListResult }) {
  if (result.status === "error") {
    return (
      <section className="rounded-xl border border-line bg-surface p-4">
        <h2 className="text-base font-semibold leading-6 text-ink">Movement history unavailable</h2>
        <p className="mt-2 text-sm leading-relaxed text-body">
          This product movement history could not be loaded. Check the connection and try again.
        </p>
      </section>
    );
  }

  return <MovementHistory movements={result.movements} />;
}
