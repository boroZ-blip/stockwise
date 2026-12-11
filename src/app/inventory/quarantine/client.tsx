"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import { releaseQuarantine } from "@/app/reports/sales/[saleId]/reversal-actions";
import { PackageIcon } from "@/components/figma-icons";
import { ReleaseConfirmation } from "@/components/inventory/release-confirmation";
import { AlertBanner } from "@/components/ui/alert-banner";
import { EmptyState } from "@/components/ui/empty-state";
import { formatQuantity } from "@/lib/inventory/model";
import type { QuarantineLine } from "@/lib/reversals/quarantine";

function newKey(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random()}`;
}

/**
 * Phase 3.1 quarantine release screen.
 *
 * Two steps per line: choose a disposition and press Review release (no request
 * is sent), then confirm in the inline panel. Nothing is submitted on the first
 * click, so opening or cancelling the panel can never release stock.
 *
 * SW-UIX-38 replaced the native confirmation with this panel: it names the
 * product, the exact quantity and the consequence, stays attached to its row,
 * moves focus to the panel when it opens, returns focus to the row action when
 * it closes, and closes on Escape. The release operation, its idempotency key
 * and the RPC are unchanged.
 */
export function QuarantineClient({ lines }: { lines: QuarantineLine[] }) {
  const [state, formAction, pending] = useActionState(releaseQuarantine, { status: "idle" } as never);
  const [selected, setSelected] = useState<string | null>(null);
  const [clientReference, setClientReference] = useState(newKey);

  const panelRef = useRef<HTMLDivElement | null>(null);
  const triggers = useRef<Record<string, HTMLButtonElement | null>>({});
  const restoreFocusTo = useRef<string | null>(null);

  useEffect(() => {
    if (selected) {
      panelRef.current?.focus();
      return;
    }
    const id = restoreFocusTo.current;
    if (id) {
      triggers.current[id]?.focus();
      restoreFocusTo.current = null;
    }
  }, [selected]);

  const review = (lineId: string) => {
    setSelected(lineId);
    setClientReference(newKey());
  };

  const close = () => {
    restoreFocusTo.current = selected;
    setSelected(null);
  };

  if (lines.length === 0) {
    return (
      <EmptyState
        icon={PackageIcon}
        title="No quarantined stock"
        description="Nothing is held in quarantine. Returns with quarantine disposition will appear here."
      />
    );
  }

  return (
    <div className="space-y-4">
      <ul className="space-y-3">
        {lines.map((line) => {
          const isSelected = selected === line.returnLineId;
          return (
            <li key={line.returnLineId} className="rounded-xl border border-line bg-surface p-4">
              <p className="line-clamp-2 break-words text-base font-semibold text-ink">
                {line.productName}
                {line.productVariant ? ` — ${line.productVariant}` : ""}
              </p>
              <p className="mt-1 text-sm leading-5 text-body">
                Quarantined {formatQuantity(line.quantity)} • On-hand{" "}
                {formatQuantity(line.productOnHand)} • Sellable{" "}
                {formatQuantity(line.productOnHand - line.productQuarantined)}
                {line.saleId ? ` • Sale ${line.saleId}` : ""}
                {line.returnedAt ? ` • Returned ${line.returnedAt.slice(0, 10)}` : ""}
              </p>

              {isSelected ? (
                <ReleaseConfirmation
                  line={line}
                  panelRef={panelRef}
                  clientReference={clientReference}
                  formAction={formAction}
                  pending={pending}
                  onCancel={close}
                />
              ) : (
                <button
                  ref={(node) => {
                    triggers.current[line.returnLineId] = node;
                  }}
                  type="button"
                  onClick={() => review(line.returnLineId)}
                  className="mt-3 min-h-[48px] w-full rounded-xl border border-brand bg-surface px-4 text-sm font-semibold text-brand"
                >
                  Review release
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {"message" in state && state.message ? (
        <AlertBanner tone="error" message={String(state.message)} />
      ) : null}
      {state.status === "ok" ? (
        <AlertBanner tone="success" message="Release recorded. The quantities below are refreshed." />
      ) : null}
    </div>
  );
}
