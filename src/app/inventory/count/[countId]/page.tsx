import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { BackLink } from "@/components/ui/back-link";
import { SectionHeading } from "@/components/ui/section-heading";
import { formatQuantity } from "@/lib/inventory/model";
import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import { getCountDetail } from "@/lib/inventory/count-queries";

export const metadata: Metadata = {
  title: "Count Details",
};

/**
 * I07 — Count details (FR-034).
 *
 * Read-only: recorded vs counted vs the computed difference per product.
 * The adjustment actions live on the I08 screen.
 */
export default async function CountDetailPage({
  params,
}: {
  params: Promise<{ countId: string }>;
}) {
  const account = await requireAccount();

  if (!can(account.role, "stock.count")) {
    return (
      <AppShell title="Count Details" subtitle="Inventory count.">
        <AccessRestricted role={account.role} section="Inventory" />
      </AppShell>
    );
  }

  const { countId } = await params;
  if (!/^\d{1,18}$/.test(countId)) notFound();

  const result = await getCountDetail(countId);
  if (result.status === "not-found") notFound();

  return (
    <AppShell title="Count Details" subtitle="Recorded versus counted quantities.">
      <BackLink href="/inventory/count" label="Inventory Count" className="mb-4" />

      {result.status === "error" ? (
        <section className="rounded-xl border border-line bg-surface p-4">
          <h2 className="text-base font-semibold leading-6 text-ink">Count unavailable</h2>
          <p className="mt-2 text-sm leading-relaxed text-body">
            This count could not be loaded. Check the connection and try again.
          </p>
          <Link
            href="/inventory/count"
            className="mt-4 inline-flex min-h-[54px] w-full items-center justify-center rounded-xl border border-brand bg-surface px-4 text-base font-semibold text-brand"
          >
            Try again
          </Link>
        </section>
      ) : (
        <>
          <div className="rounded-xl border border-line bg-surface p-4">
            <p className="text-sm leading-5 text-body">
              Count {result.count.countId} • {result.count.countDate}
            </p>
            <p className="mt-1 text-sm leading-5 text-body">
              {result.count.lines.length} product
              {result.count.lines.length === 1 ? "" : "s"} counted
              {result.count.countDatetime
                ? ` • Snapshot ${result.count.countDatetime.slice(0, 10)}`
                : ""}
            </p>
          </div>

          <section aria-labelledby="lines-heading" className="mt-6">
            <SectionHeading id="lines-heading">Discrepancies</SectionHeading>
            {result.count.lines.length === 0 ? (
              <div className="mt-3 rounded-xl border border-line bg-surface p-4">
                <p className="text-sm leading-relaxed text-body">
                  This count has no lines.
                </p>
              </div>
            ) : (
              <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface px-4">
                {result.count.lines.map((line) => (
                  <li key={line.countLineId} className="py-3">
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
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-sm leading-relaxed text-body">
              Products with a non-zero difference can be adjusted, subject to
              authorization.
            </p>
            <p className="mt-2 text-sm leading-relaxed text-body">
              Basis: counts compare counted (physical) quantities with recorded (on-hand)
              quantities, so the variance is like-with-like. Sellable quantities are not
              used here. Quarantined units are part of physical stock.
            </p>
            <Link
              href={`/inventory/count/${result.count.countId}/adjust`}
              className="mt-4 inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-brand px-4 text-base font-semibold text-white"
            >
              Review adjustments
            </Link>
          </section>
        </>
      )}
    </AppShell>
  );
}
