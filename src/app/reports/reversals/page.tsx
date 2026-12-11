import type { Metadata } from "next";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { AlertBanner } from "@/components/ui/alert-banner";
import { BackLink } from "@/components/ui/back-link";
import { EmptyState } from "@/components/ui/empty-state";
import { RefreshIcon } from "@/components/ui/section-icons";
import { formatDayMonthYearTime } from "@/lib/format-date";
import { formatPeso } from "@/lib/inventory/model";
import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { ReversalHistoryRow } from "@/lib/reversals/model";

export const metadata: Metadata = {
  title: "Reversal History",
};

/**
 * Phase 3 reversal history (FR-066–072, D3-8).
 *
 * Owner/Manager only (`report.view`). Operational history, not the audit log:
 * no cost, margin, audit or authorization-administration data is shown.
 */
export default async function ReversalHistoryPage() {
  const account = await requireAccount();

  if (!can(account.role, "report.view")) {
    return (
      <AppShell title="Reversal History" subtitle="Returns, refunds, cancellations and corrections." width="wide">
        <AccessRestricted role={account.role} section="Reports" />
      </AppShell>
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_reversals", {
    p_limit: 100,
    p_sale_id: null,
  });

  const rows = ((data ?? []) as Array<Record<string, unknown>>).map(
    (r): ReversalHistoryRow => ({
      kind: (r.kind as ReversalHistoryRow["kind"]) ?? "return_refund",
      id: String(r.id ?? ""),
      saleId: r.sale_id != null ? String(r.sale_id) : null,
      requestType: typeof r.request_type === "string" ? r.request_type : null,
      status: typeof r.status === "string" ? r.status : null,
      amount: r.amount != null ? Number(r.amount) : null,
      reason: typeof r.reason === "string" ? r.reason : null,
      recordedBy: typeof r.recorded_by === "string" ? r.recorded_by : null,
      recordedAt: typeof r.recorded_at === "string" ? r.recorded_at : null,
    }),
  );

  return (
    <AppShell title="Reversal History" subtitle="Returns, refunds, cancellations and corrections." width="wide">
      <BackLink href="/reports" label="Reports" className="mb-4" />
      <section className="space-y-3">
        {error ? (
          <AlertBanner
            tone="error"
            message="History is unavailable. Check the connection and try again."
          />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={RefreshIcon}
            title="No reversals recorded"
            description="Returns, refunds, cancellations and corrections appear here once they are recorded."
          />
        ) : (
          <ul className="space-y-2">
            {rows.map((r) => (
              <li key={`${r.kind}-${r.id}`} className="rounded-xl border border-line bg-surface p-3">
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block text-base font-semibold leading-5 text-ink capitalize">
                      {r.kind.replace("_", " ")}
                      {r.requestType ? ` — ${r.requestType}` : ""}
                    </span>
                    <span className="mt-0.5 block text-sm leading-5 text-body">
                      {r.saleId ? `Sale ${r.saleId}` : "No sale"}
                      {r.status ? ` • ${r.status}` : ""}
                      {r.recordedBy ? ` • ${r.recordedBy}` : ""}
                    </span>
                  </span>
                  {r.amount != null ? (
                    <span className="shrink-0 text-base font-semibold leading-5 text-ink tabular-nums">
                      {formatPeso(r.amount)}
                    </span>
                  ) : null}
                </div>
                {r.reason ? (
                  <p className="mt-1 text-sm leading-5 text-body">{r.reason}</p>
                ) : null}
                {r.recordedAt ? (
                  <p className="mt-1 text-sm leading-5 text-muted">
                    {formatDayMonthYearTime(r.recordedAt)}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </AppShell>
  );
}
