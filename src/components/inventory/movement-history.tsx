import { formatQuantity } from "@/lib/inventory/model";
import type { StockMovement } from "@/lib/inventory/movements";

/**
 * M3 read-only stock movement history. No write control of any kind is
 * rendered: the write workflow is pending the unresolved design decisions in
 * M3_STOCK_MOVEMENT_READINESS.md. `quantity` is shown exactly as stored;
 * this list does not invent or apply a sign convention (readiness note U-1).
 */
export function MovementHistory({ movements }: { movements: StockMovement[] }) {
  if (movements.length === 0) {
    return (
      <section className="rounded-xl border border-line bg-surface p-4">
        <h2 className="text-base font-semibold leading-6 text-ink">No movements recorded</h2>
        <p className="mt-2 text-sm leading-relaxed text-body">
          No stock movements have been recorded yet. Movements will appear here when stock is
          received, damaged, missing, sold, or adjusted through the approved workflow.
        </p>
      </section>
    );
  }

  return (
    <section aria-labelledby="movement-history-heading">
      <h2 id="movement-history-heading" className="text-lg font-semibold leading-6 text-ink">
        Stock Movement History
      </h2>

      <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface px-4">
        {movements.map((m) => (
          <li key={m.movementId} className="py-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-base font-semibold leading-5 text-ink capitalize">
                  {m.movementType}
                </p>
                <p className="mt-0.5 text-sm leading-5 text-body">
                  {m.productName}
                  {m.productVariant ? ` • ${m.productVariant}` : ""} • {formatQuantity(m.quantity)}{" "}
                  units
                </p>
                <p className="mt-0.5 text-sm leading-5 text-body">
                  Recorded by: {m.recordedByLabel}
                </p>
                {m.reason ? (
                  <p className="mt-0.5 text-sm leading-5 text-body">Reason: {m.reason}</p>
                ) : null}
              </div>
              <time
                dateTime={m.movementDatetime}
                className="shrink-0 text-sm leading-5 text-body"
              >
                {m.movementDatetime.slice(0, 10)}
              </time>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
