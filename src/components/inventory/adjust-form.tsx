"use client";

import { useActionState } from "react";

import type { AdjustActionState } from "@/app/inventory/count/[countId]/adjust/actions";
import {
  approveAdjustment,
  requestAdjustment,
} from "@/app/inventory/count/[countId]/adjust/actions";
import { AlertBanner } from "@/components/ui/alert-banner";
import { SectionHeading } from "@/components/ui/section-heading";
import { formatQuantity } from "@/lib/inventory/model";
import type { AdjustmentRequest, CountDetailLine } from "@/lib/inventory/count-queries";

/**
 * I08 — Inventory Adjustment.
 *
 * - Any `stock.count` holder requests an adjustment for a discrepant count
 *   line (reason mandatory, FR-042).
 * - Only an `inventory.adjust` holder (Owner/Manager) approves. The server
 *   action re-checks the permission; the RPC enforces it again.
 * - The pending list comes from the `list_adjustment_requests()` RPC, so
 *   staff see their own requests and Owner/Manager see all.
 */

export function AdjustForm({
  countId,
  lines,
  requests,
  canRequest,
  canApprove,
}: {
  countId: string;
  lines: CountDetailLine[];
  requests: AdjustmentRequest[];
  canRequest: boolean;
  canApprove: boolean;
}) {
  const [reqState, reqAction, reqPending] = useActionState(
    requestAdjustment.bind(null, countId),
    { status: "idle" } satisfies AdjustActionState,
  );
  const [apprState, apprAction, apprPending] = useActionState(
    approveAdjustment.bind(null, countId),
    { status: "idle" } satisfies AdjustActionState,
  );

  const discrepant = lines.filter((line) => line.difference !== 0);
  const pending = requests.filter((request) => request.status === "pending");
  const approved = requests.filter((request) => request.status === "approved");

  return (
    <div className="space-y-6">
      {reqState.message ? (
        <section role="alert" className="rounded-xl border border-line bg-surface p-4">
          <p className="text-sm leading-relaxed text-body">{reqState.message}</p>
        </section>
      ) : null}
      {apprState.message ? <AlertBanner tone="error" message={apprState.message} /> : null}

      <section aria-labelledby="request-heading">
        <SectionHeading id="request-heading">Request adjustment</SectionHeading>
        {discrepant.length === 0 ? (
          <div className="mt-3 rounded-xl border border-line bg-surface p-4">
            <p className="text-sm leading-relaxed text-body">
              Every counted product matches its recorded quantity. No adjustment
              is needed for this count.
            </p>
          </div>
        ) : !canRequest ? (
          <div className="mt-3 rounded-xl border border-line bg-surface p-4">
            <p className="text-sm leading-relaxed text-body">
              Only staff who can record counts may request adjustments.
            </p>
          </div>
        ) : (
          <form action={reqAction} className="mt-3 space-y-3">
            <ul className="divide-y divide-line rounded-xl border border-line bg-surface px-4">
              {discrepant.map((line) => (
                <li key={line.countLineId} className="py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-base font-semibold leading-5 text-ink">
                        {line.productName}
                        {line.productVariant ? ` — ${line.productVariant}` : ""}
                      </p>
                      <p className="mt-0.5 text-sm leading-5 text-body">
                        Recorded {formatQuantity(line.systemQuantity)} • Counted{" "}
                        {formatQuantity(line.countedQuantity)} • Difference{" "}
                        {line.difference > 0 ? "+" : ""}
                        {formatQuantity(line.difference)}
                      </p>
                    </div>
                    <div className="w-28 shrink-0">
                      <label className="sr-only" htmlFor={`reason-${line.countLineId}`}>
                        Reason for {line.productName}
                      </label>
                      <input
                        id={`reason-${line.countLineId}`}
                        name="reason"
                        placeholder="Reason"
                        className="block w-full min-h-[48px] rounded-xl border border-line bg-surface px-3 text-base text-ink"
                      />
                      <input type="hidden" name="countLineId" value={line.countLineId} />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <p className="text-sm leading-relaxed text-body">
              Each product needs its own request, with the reason above.
            </p>
            <button
              type="submit"
              disabled={reqPending}
              className="min-h-[48px] w-full rounded-xl border border-brand bg-surface px-4 text-base font-semibold text-brand disabled:opacity-60"
            >
              {reqPending ? "Requesting…" : "Request adjustment"}
            </button>
          </form>
        )}
      </section>

      <section aria-labelledby="pending-heading">
        <SectionHeading id="pending-heading">
          Pending authorization
        </SectionHeading>
        {pending.length === 0 ? (
          <div className="mt-3 rounded-xl border border-line bg-surface p-4">
            <p className="text-sm leading-relaxed text-body">
              No adjustment requests are waiting for authorization.
            </p>
          </div>
        ) : (
          <form action={apprAction} className="mt-3">
            <ul className="divide-y divide-line rounded-xl border border-line bg-surface px-4">
              {pending.map((request) => (
                <li key={request.authorizationId} className="py-3">
                  <p className="text-base font-semibold leading-5 text-ink">
                    {request.productName}
                    {request.productVariant ? ` — ${request.productVariant}` : ""}
                  </p>
                  <p className="mt-0.5 text-sm leading-5 text-body">
                    Recorded {formatQuantity(request.systemQuantity)} • Counted{" "}
                    {formatQuantity(request.countedQuantity)} • Difference{" "}
                    {request.difference > 0 ? "+" : ""}
                    {formatQuantity(request.difference)} • Requested{" "}
                    {request.requestDatetime.slice(0, 10)}
                  </p>
                  {request.reason ? (
                    <p className="mt-0.5 text-sm leading-5 text-body">
                      Reason: {request.reason}
                    </p>
                  ) : null}
                  {canApprove ? (
                    <div className="mt-2 flex items-center gap-3">
                      <input
                        type="radio"
                        name="authorizationId"
                        value={request.authorizationId}
                        defaultChecked={pending.length === 1}
                        aria-label={`Approve adjustment for ${request.productName}`}
                      />
                      <span className="text-sm leading-5 text-body">Select to approve</span>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
            {canApprove ? (
              <button
                type="submit"
                disabled={apprPending}
                className="mt-4 min-h-[54px] w-full rounded-xl bg-brand px-4 text-base font-semibold text-white disabled:opacity-60"
              >
                {apprPending ? "Approving…" : "Approve selected & apply"}
              </button>
            ) : (
              <p className="mt-3 text-sm leading-relaxed text-body">
                Only an Owner or Manager can approve these requests.
              </p>
            )}
          </form>
        )}
      </section>

      {approved.length > 0 ? (
        <section aria-labelledby="approved-heading">
          <SectionHeading id="approved-heading">
            Approved
          </SectionHeading>
          <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface px-4">
            {approved.map((request) => (
              <li key={request.authorizationId} className="py-3">
                <p className="text-base font-semibold leading-5 text-ink capitalize">
                  {request.status}
                </p>
                <p className="mt-0.5 text-sm leading-5 text-body">
                  {request.productName} • Difference {request.difference > 0 ? "+" : ""}
                  {formatQuantity(request.difference)} • Decided{" "}
                  {request.decisionDatetime?.slice(0, 10) ?? "—"}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
