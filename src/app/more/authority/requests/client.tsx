"use client";

import { useActionState } from "react";

import { approveReversal, rejectReversal } from "@/app/reports/sales/[saleId]/reversal-actions";
import { AlertBanner } from "@/components/ui/alert-banner";
import { EmptyState } from "@/components/ui/empty-state";
import { InboxIcon } from "@/components/ui/section-icons";
import type { PendingReversal } from "@/lib/reversals/requests";

export function RequestsClient({
  requests,
  isApprover,
  viewerUserId,
}: {
  requests: PendingReversal[];
  isApprover: boolean;
  viewerUserId: string;
}) {
  const [approveState, approveAction, approvePending] = useActionState(approveReversal, {
    status: "idle",
  } as never);
  const [rejectState, rejectAction, rejectPending] = useActionState(rejectReversal, {
    status: "idle",
  } as never);

  if (requests.length === 0) {
    return (
      <EmptyState
        icon={InboxIcon}
        title="No reversal requests"
        description={
          isApprover
            ? "No staff are waiting for approval. New requests will appear here."
            : "You have no reversal requests. To start one, open a sale and use Request approval."
        }
      />
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-body">
        {isApprover
          ? "Approve to record the action, or reject to close it. Approval records the reversal immediately."
          : "Your requests. An Owner or Manager must approve each one. You cannot approve your own request."}
      </p>
      <ul className="space-y-3">
        {requests.map((request) => {
          const isOwn = request.requestedBy === viewerUserId;
          const isPending = request.status === "pending";
          return (
            <li key={request.authorizationId} className="rounded-xl border border-line bg-surface p-4">
              <p className="text-base font-semibold capitalize">
                {request.kind}
                {request.saleId ? ` — sale ${request.saleId}` : ""}
              </p>
              <p className="mt-1 text-sm text-body">
                Request {request.authorizationId} by {request.requestedByUsername}
                {request.requestDatetime ? ` on ${request.requestDatetime.slice(0, 10)}` : ""}{" "}
                <span className={`inline-flex h-[26px] items-center rounded-full px-2.5 text-xs font-semibold leading-none ${
                  request.status === "pending"
                    ? "bg-warning-soft text-warning"
                    : request.status === "rejected"
                      ? "bg-danger-soft text-danger"
                      : "bg-success-soft text-success"
                }`}>
                  {request.status}
                </span>
              </p>
              {request.requestReason ? (
                <p className="mt-1 text-sm text-body">Reason: {request.requestReason}</p>
              ) : null}
              {isPending && isApprover ? (
                <div className="mt-3 space-y-2">
                  <form action={approveAction}>
                    <input type="hidden" name="authorizationId" value={request.authorizationId} />
                    <button
                      type="submit"
                      disabled={approvePending || rejectPending}
                      className="min-h-[48px] w-full rounded-xl border border-brand bg-brand px-4 text-base font-semibold text-white disabled:opacity-50"
                    >
                      {approvePending ? "Approving…" : "Approve and record"}
                    </button>
                  </form>
                  <form action={rejectAction}>
                    <input type="hidden" name="authorizationId" value={request.authorizationId} />
                    <button
                      type="submit"
                      disabled={approvePending || rejectPending}
                      className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-4 text-base font-semibold disabled:opacity-50"
                    >
                      {rejectPending ? "Rejecting…" : "Reject"}
                    </button>
                  </form>
                </div>
              ) : isPending ? (
                <p className="mt-2 text-sm text-body">
                  {isOwn
                    ? "Waiting for an Owner or Manager. You cannot approve your own request."
                    : "Waiting for an Owner or Manager."}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
      {"message" in approveState && approveState.message ? (
        <AlertBanner tone="error" message={String(approveState.message)} />
      ) : null}
      {approveState.status === "ok" ? (
        <AlertBanner tone="success" message="Approved and recorded." />
      ) : null}
      {"message" in rejectState && rejectState.message ? (
        <AlertBanner tone="error" message={String(rejectState.message)} />
      ) : null}
      {rejectState.status === "ok" ? (
        <AlertBanner tone="success" message="Request rejected. Nothing was recorded." />
      ) : null}
    </div>
  );
}
