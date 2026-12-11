import type { Metadata } from "next";
import Link from "next/link";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { BackLink } from "@/components/ui/back-link";
import { auditFieldRows, hasAuditValues } from "@/lib/audit/presentation";
import { can } from "@/lib/auth/roles";
import { formatDayMonthYearTime } from "@/lib/format-date";
import { requireAccount } from "@/lib/auth/session";
import { keysetFilter, nextPageLink, parseCursor } from "@/lib/pagination/cursor";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Audit Trail",
};

/** Rows per page. Small enough to read, large enough to scan a day of work. */
const PAGE_SIZE = 50;

/**
 * Changed fields as compact chips (SW-UIX-13).
 *
 * Three chips stay in the row; the rest sit behind a native `<details>` so every
 * field is still present and reachable, just not competing on every row. Nothing
 * is hidden, truncated or dropped.
 */
function ChangedFields({ fields }: { fields: string[] }) {
  if (fields.length === 0) return null;

  const shown = fields.slice(0, 3);
  const rest = fields.slice(3);

  const chips = (items: string[]) => (
    <ul className="mt-1 flex flex-wrap gap-1">
      {items.map((field) => (
        <li
          key={field}
          className="rounded-full bg-chip px-2 py-0.5 text-xs font-medium leading-4 text-body"
        >
          {field}
        </li>
      ))}
    </ul>
  );

  return (
    <div className="mt-1.5">
      <p className="text-xs leading-4 text-muted">Changed</p>
      {chips(shown)}
      {rest.length > 0 ? (
        <details className="mt-1">
          <summary className="cursor-pointer text-xs font-medium leading-4 text-brand">
            +{rest.length} more field{rest.length === 1 ? "" : "s"}
          </summary>
          {chips(rest)}
        </details>
      ) : null}
    </div>
  );
}

type AuditRow = {
  log_id: number | string | null;
  action_type: string | null;
  action_ref: string | null;
  actor_context: string | null;
  action_datetime: string | null;
  changed_fields: string[] | null;
  old_values: unknown;
  new_values: unknown;
  user_id: string | null;
};

/**
 * Before and after per changed field (Wave 6, 6B-3).
 *
 * Collapsed by default: the chips above already answer "what changed". This adds
 * "from what to what" for a reader who needs it, without turning every row into
 * a table.
 */
function AuditValues({ row }: { row: AuditRow }) {
  const fields = Array.isArray(row.changed_fields) ? row.changed_fields : [];
  if (fields.length === 0) return null;

  if (!hasAuditValues(row.old_values, row.new_values)) {
    return (
      <p className="mt-1.5 text-xs leading-4 text-muted">
        Before and after values were not recorded for this entry.
      </p>
    );
  }

  const rows = auditFieldRows(fields, row.old_values, row.new_values);
  if (rows.length === 0) return null;

  return (
    <details className="mt-1.5">
      <summary className="cursor-pointer text-xs font-medium leading-4 text-brand">
        Show before and after
      </summary>
      <ul className="mt-1 divide-y divide-line">
        {rows.map((entry) => (
          <li key={entry.field} className="py-1.5">
            <p className="text-xs leading-4 text-muted">{entry.field}</p>
            <p className="text-sm leading-5 text-ink">
              <span className="text-body">{entry.before}</span>
              <span aria-hidden="true"> → </span>
              <span className="sr-only"> changed to </span>
              <span className="font-medium">{entry.after}</span>
            </p>
          </li>
        ))}
      </ul>
    </details>
  );
}

/**
 * M06 — Audit Trail (FR-096, FR-098, FR-093; BR-13).
 *
 * Read-only viewer, Owner only (`audit.view` — D2-1 / RDR V1.1 FR-011: audit
 * and authorization records are Owner-only). Rows come from the
 * `audit_log_select_owner` RLS policy (`using (public.is_owner())`, live on
 * 10 December 2026); the earlier `audit_log_select_owner_manager` policy was
 * replaced by migration `20261208100000_d2_1_owner_manager_capability_split`.
 * Recorder names resolve through
 * the managed user_account read; the audit_log table itself is append-only
 * (FR-097). No controls write audit data.
 *
 * Wave 6 (6B-3, 6B-4): the stored `old_values` / `new_values` payloads are shown
 * per changed field behind a disclosure, and paging uses a keyset cursor on
 * `(action_datetime, log_id)` so every entry is reachable without a duplicate or
 * a gap when new rows arrive between pages.
 */
export default async function AuditTrailPage(
  { searchParams }: { searchParams?: Promise<{ before?: string }> } = {},
) {
  const account = await requireAccount();

  if (!can(account.role, "audit.view")) {
    return (
      <AppShell title="Audit Trail" subtitle="Business record history." width="wide">
        <AccessRestricted role={account.role} section="More" />
      </AppShell>
    );
  }

  const params = searchParams ? await searchParams : {};
  const cursor = parseCursor(params.before);

  const supabase = await createClient();
  let query = supabase
    .from("audit_log")
    .select(
      "log_id, action_type, action_ref, actor_context, action_datetime, changed_fields, old_values, new_values, user_id",
    );
  if (cursor !== null) {
    query = query.or(keysetFilter("action_datetime", "log_id", cursor));
  }

  const { data, error } = await query
    .order("action_datetime", { ascending: false })
    .order("log_id", { ascending: false })
    .limit(PAGE_SIZE + 1);

  const loaded = !error && Array.isArray(data) ? (data as AuditRow[]) : null;
  const hasMore = loaded !== null && loaded.length > PAGE_SIZE;
  const rows = loaded === null ? null : loaded.slice(0, PAGE_SIZE);

  // Recorder display names (Owner/Manager already see these accounts).
  const userLabels = new Map<string, string>();
  if (rows !== null) {
    const ids = [...new Set(rows.map((r) => r.user_id).filter((id): id is string => id !== null))];
    if (ids.length > 0) {
      const { data: users } = await supabase
        .from("user_account")
        .select("user_id, username")
        .in("user_id", ids);
      if (Array.isArray(users)) {
        for (const user of users as { user_id: string; username: string }[]) {
          if (user.username.trim() !== "") userLabels.set(user.user_id, user.username);
        }
      }
    }
  }

  const lastRow = rows !== null && rows.length > 0 ? rows[rows.length - 1] : null;
  const olderHref =
    hasMore && lastRow !== null && lastRow.action_datetime !== null && lastRow.log_id !== null
      ? nextPageLink(
          "/more/audit-trail",
          {},
          { at: lastRow.action_datetime, id: String(lastRow.log_id) },
        )
      : null;

  return (
    <AppShell title="Audit Trail" subtitle="Who did what, newest first." width="wide">
      <BackLink href="/more" label="More" className="mb-4" />

      {rows === null ? (
        <section className="rounded-xl border border-line bg-surface p-4">
          <h2 className="text-base font-semibold leading-6 text-ink">Audit trail unavailable</h2>
          <p className="mt-2 text-sm leading-relaxed text-body">
            The audit trail could not be loaded. Check the connection and try again.
          </p>
          <Link
            href="/more/audit-trail"
            className="mt-4 inline-flex min-h-[54px] w-full items-center justify-center rounded-xl border border-brand bg-surface px-4 text-base font-semibold text-brand"
          >
            Try again
          </Link>
        </section>
      ) : rows.length === 0 ? (
        <section className="rounded-xl border border-line bg-surface p-4">
          <h2 className="text-base font-semibold leading-6 text-ink">
            {cursor === null ? "No audit entries" : "No older entries"}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-body">
            {cursor === null
              ? "No business actions have been recorded in the audit trail yet."
              : "This is the oldest page of the audit trail."}
          </p>
          {cursor === null ? null : (
            <Link
              href="/more/audit-trail"
              className="mt-4 inline-flex min-h-[54px] w-full items-center justify-center rounded-xl border border-brand bg-surface px-4 text-base font-semibold text-brand"
            >
              Newest entries
            </Link>
          )}
        </section>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface px-4">
          {rows.map((row) => (
            <li key={String(row.log_id)} className="py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-base font-semibold leading-5 text-ink">
                    {row.action_type ?? "—"}
                  </p>
                  <p className="mt-0.5 text-sm leading-5 text-body">
                    by {row.user_id ? (userLabels.get(row.user_id) ?? "Recorded user") : "Unknown user"}
                    {row.actor_context === "ai_assisted" ? " · AI-assisted" : " · Human"}
                  </p>
                  {row.action_ref ? (
                    <p className="mt-0.5 text-sm leading-5 text-muted">Ref {row.action_ref}</p>
                  ) : null}
                  {row.changed_fields && row.changed_fields.length > 0 ? (
                    <ChangedFields fields={row.changed_fields} />
                  ) : null}
                  <AuditValues row={row} />
                </div>
                <time
                  dateTime={row.action_datetime ?? undefined}
                  className="shrink-0 text-right text-sm leading-5 text-body"
                >
                  {row.action_datetime ? formatDayMonthYearTime(row.action_datetime) : "—"}
                </time>
              </div>
            </li>
          ))}
        </ul>
      )}

      {rows !== null && rows.length > 0 ? (
        <>
          <div className="mt-3 flex flex-wrap gap-2">
            {olderHref === null ? null : (
              <Link
                href={olderHref}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-xl border border-brand bg-surface px-4 text-base font-semibold text-brand transition-colors hover:bg-brand-soft"
              >
                Older entries
              </Link>
            )}
            {cursor === null ? null : (
              <Link
                href="/more/audit-trail"
                className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-xl border border-line bg-surface px-4 text-base font-semibold text-ink transition-colors hover:bg-chip"
              >
                Newest entries
              </Link>
            )}
          </div>
          <p className="mt-2 text-sm leading-5 text-body">
            Newest first. {PAGE_SIZE} entries per page.
            {hasMore ? "" : " The oldest entry is on this page."}
          </p>
        </>
      ) : null}

      <p className="mt-4 text-sm leading-relaxed text-body">
        The audit trail is append-only: entries cannot be edited or deleted from this screen.
      </p>
    </AppShell>
  );
}
