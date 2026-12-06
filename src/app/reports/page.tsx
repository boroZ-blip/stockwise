import type { Metadata } from "next";
import Link from "next/link";

import { AccessRestricted } from "@/components/access-restricted";
import { AppShell } from "@/components/app-shell";
import { MovementHistory } from "@/components/inventory/movement-history";
import { formatPeso, formatQuantity, productSubtitle } from "@/lib/inventory/model";
import { listMovements } from "@/lib/inventory/movements";
import { listProducts } from "@/lib/inventory/queries";
import { can } from "@/lib/auth/roles";
import { requireAccount } from "@/lib/auth/session";
import {
  listTodaySales,
  listTopSellers,
  summarizeSales,
} from "@/lib/reports/queries";

export const metadata: Metadata = {
  title: "Reports",
};

function SectionHeading({ id, children }: { id: string; children: string }) {
  return (
    <h2 id={id} className="text-lg font-semibold leading-6 text-ink">
      {children}
    </h2>
  );
}

function ErrorNotice({ children }: { children: string }) {
  return (
    <div className="mt-3 rounded-xl border border-line bg-surface p-4">
      <p className="text-sm leading-relaxed text-body">{children}</p>
    </div>
  );
}

/**
 * Reports (R01 overview + R02–R06 figures on one read-only screen).
 *
 * Access is Owner/Manager only (FR-047, Table 1.1); Cashier and Inventory
 * Staff see the in-app restriction message. Every figure comes from the
 * approved read paths (`list_products()` RPC, RLS-scoped `sale` /
 * `sale_line_item`, and the M3 movement read) — no figure is invented, and
 * nothing here writes. Reports are read-only: no export or share control
 * exists in any approved frame.
 */
export default async function ReportsPage() {
  const account = await requireAccount();

  if (!can(account.role, "report.view")) {
    return (
      <AppShell title="Reports" subtitle="Inventory, sales and stock movement reports.">
        <AccessRestricted role={account.role} section="Reports" />
      </AppShell>
    );
  }

  const [productsResult, salesResult, movementsResult, topResult] = await Promise.all([
    listProducts(),
    listTodaySales(),
    listMovements(),
    listTopSellers(),
  ]);

  const products = productsResult.status === "ok" ? productsResult.products : null;
  const lowStock = products?.filter((p) => p.isLowStock) ?? null;
  const sales = salesResult.status === "ok" ? salesResult.sales : null;
  const summary = sales === null ? null : summarizeSales(sales);

  return (
    <AppShell title="Reports" subtitle="Inventory, sales and stock movement reports.">
      <section aria-labelledby="summary-heading">
        <SectionHeading id="summary-heading">Report Summary</SectionHeading>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-line bg-surface p-4">
            <p className="text-sm leading-5 text-body">Products</p>
            <p className="mt-1 text-[28px] font-bold leading-7 text-ink">
              {products === null ? "—" : formatQuantity(products.length)}
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-4">
            <p className="text-sm leading-5 text-body">Low Stock</p>
            <p className="mt-1 text-[28px] font-bold leading-7 text-ink">
              {lowStock === null ? "—" : formatQuantity(lowStock.length)}
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-4">
            <p className="text-sm leading-5 text-body">Sales Today</p>
            <p className="mt-1 text-[28px] font-bold leading-7 text-ink">
              {summary === null ? "—" : formatPeso(summary.total)}
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-4">
            <p className="text-sm leading-5 text-body">Transactions</p>
            <p className="mt-1 text-[28px] font-bold leading-7 text-ink">
              {summary === null ? "—" : formatQuantity(summary.count)}
            </p>
          </div>
        </div>
      </section>

      <section aria-labelledby="low-stock-heading" className="mt-6">
        <SectionHeading id="low-stock-heading">Low Stock Report</SectionHeading>
        {lowStock === null ? (
          <ErrorNotice>
            Low-stock data could not be loaded. Check the connection and try again.
          </ErrorNotice>
        ) : lowStock.length === 0 ? (
          <div className="mt-3 rounded-xl border border-line bg-surface p-4">
            <p className="text-sm leading-relaxed text-body">
              No products are at or below their low-stock levels.
            </p>
          </div>
        ) : (
          <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface px-4">
            {lowStock.map((product) => (
              <li key={product.productId} className="py-3">
                <Link
                  href={`/inventory/${product.productId}`}
                  className="block text-base font-semibold leading-5 text-brand"
                >
                  {product.productName}
                </Link>
                <p className="mt-0.5 text-sm leading-5 text-body">
                  {productSubtitle(product)} • {formatQuantity(product.recordedQuantity)} in
                  stock
                  {product.lowStockLevel !== null
                    ? ` (level ${formatQuantity(product.lowStockLevel)})`
                    : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="inventory-heading" className="mt-6">
        <SectionHeading id="inventory-heading">Current Inventory Report</SectionHeading>
        {products === null ? (
          <ErrorNotice>
            Inventory data could not be loaded. Check the connection and try again.
          </ErrorNotice>
        ) : products.length === 0 ? (
          <div className="mt-3 rounded-xl border border-line bg-surface p-4">
            <p className="text-sm leading-relaxed text-body">No products are recorded yet.</p>
          </div>
        ) : (
          <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface px-4">
            {products.map((product) => (
              <li key={product.productId} className="py-3">
                <Link
                  href={`/inventory/${product.productId}`}
                  className="block text-base font-semibold leading-5 text-brand"
                >
                  {product.productName}
                </Link>
                <p className="mt-0.5 text-sm leading-5 text-body">
                  {productSubtitle(product)} • {formatQuantity(product.recordedQuantity)} in
                  stock • {formatPeso(product.sellingPrice)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="daily-sales-heading" className="mt-6">
        <SectionHeading id="daily-sales-heading">Daily Sales Report</SectionHeading>
        {sales === null ? (
          <ErrorNotice>
            Sales data could not be loaded. Check the connection and try again.
          </ErrorNotice>
        ) : sales.length === 0 ? (
          <div className="mt-3 rounded-xl border border-line bg-surface p-4">
            <p className="text-sm leading-relaxed text-body">
              No sales have been recorded today.
            </p>
          </div>
        ) : (
          <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface px-4">
            {sales.map((sale) => (
              <li key={sale.saleId} className="py-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-base font-semibold leading-5 text-ink">
                      Sale {sale.saleId}
                    </p>
                    <p className="mt-0.5 text-sm leading-5 text-body">
                      {sale.saleDatetime.slice(0, 10)}
                    </p>
                  </div>
                  <p className="text-base font-semibold leading-5 text-ink">
                    {formatPeso(sale.totalAmount)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="movements-heading" className="mt-6">
        <SectionHeading id="movements-heading">Stock Movement History</SectionHeading>
        <div className="mt-3">
          {movementsResult.status === "error" ? (
            <ErrorNotice>
              Movement history could not be loaded. Check the connection and try again.
            </ErrorNotice>
          ) : (
            <MovementHistory movements={movementsResult.movements} />
          )}
        </div>
      </section>

      <section aria-labelledby="top-selling-heading" className="mt-6">
        <SectionHeading id="top-selling-heading">Top-Selling Products</SectionHeading>
        {topResult.status === "error" ? (
          <ErrorNotice>
            Top-selling data could not be loaded. Check the connection and try again.
          </ErrorNotice>
        ) : topResult.sellers.length === 0 ? (
          <div className="mt-3 rounded-xl border border-line bg-surface p-4">
            <p className="text-sm leading-relaxed text-body">
              No sales have been recorded yet, so there are no top-selling products.
            </p>
          </div>
        ) : (
          <ol className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface px-4">
            {topResult.sellers.map((seller, index) => (
              <li key={seller.productId} className="py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-base font-semibold leading-5 text-ink">
                      {index + 1}. {seller.productName}
                    </p>
                    <p className="mt-0.5 text-sm leading-5 text-body">
                      {seller.variant ? `${seller.variant} • ` : ""}
                      {formatQuantity(seller.totalQuantity)} units • {seller.saleCount}{" "}
                      sale{seller.saleCount === 1 ? "" : "s"}
                    </p>
                  </div>
                  <p className="shrink-0 text-base font-semibold leading-5 text-ink">
                    {formatPeso(seller.totalRevenue)}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </AppShell>
  );
}
