import { ProductStatus } from "@/components/inventory/product-status";
import { SectionHeading } from "@/components/ui/section-heading";
import { StockLevelBar } from "@/components/ui/stock-level-bar";
import {
  formatPeso,
  formatQuantity,
  productSubtitle,
  stockStateFor,
  type ProductDetailRecord,
} from "@/lib/inventory/model";

/**
 * I02 read-only detail.
 *
 * D2-1 (RDR V1.1 FR-010 / FR-011) splits two families of fields that used to
 * share one flag:
 *  - `showManagementFields` — low-stock threshold and supplier: operational
 *    product management (Owner, Manager, Inventory Staff).
 *  - `showFinancialFields` — cost and the per-unit margin derived from cost and
 *    selling price: Owner only. The database has already nulled `cost` for
 *    every other role (`get_product()` projection), so this flag only decides
 *    whether the row is drawn — it is not the security control.
 *
 * Wave 5B (PD-F1/PD-F2/PD-F7):
 *  - stock is one block: the sellable figure, its three-state label, and a level
 *    bar with the product's own threshold marked;
 *  - a product at zero shows **Out of stock**, never the same amber label as a
 *    product sitting at its threshold;
 *  - the definition list is split into `Pricing` (financial) and `Product
 *    details` (operational), so the Owner/Manager boundary is visible, not just
 *    enforced.
 *
 * The bar is drawn only when the threshold is present in this role's projection,
 * so it cannot reveal a level Cashier never received. No edit, delete, stock or
 * adjustment control exists in this milestone.
 */
export function ProductDetailCards({
  product,
  showManagementFields,
  showFinancialFields,
}: {
  product: ProductDetailRecord;
  showManagementFields: boolean;
  showFinancialFields: boolean;
}) {
  const margin =
    product.cost !== null && product.sellingPrice !== null
      ? product.sellingPrice - product.cost
      : null;
  const state = stockStateFor(product);

  const pricingRows = [
    { label: "Selling Price", value: formatPeso(product.sellingPrice) },
    ...(showFinancialFields
      ? [
          { label: "Cost", value: formatPeso(product.cost) },
          {
            label: "Margin per Unit",
            value: margin === null ? "Not recorded" : formatPeso(margin),
          },
        ]
      : []),
  ];

  const detailRows = showManagementFields
    ? [
        { label: "Low-Stock Threshold", value: formatQuantity(product.lowStockLevel) },
        { label: "Supplier", value: product.supplier ?? "—" },
      ]
    : [];

  return (
    <div className="space-y-4">
      <section
        aria-labelledby="product-identity"
        className="rounded-xl border border-line bg-surface p-4"
      >
        <h2 id="product-identity" className="text-xl font-bold leading-7 text-ink">
          {product.productName}
        </h2>
        <p className="mt-0.5 text-sm leading-5 text-body">{productSubtitle(product)}</p>
      </section>

      <section
        aria-labelledby="current-stock-heading"
        className="rounded-xl border border-line bg-surface p-4"
      >
        <h2 id="current-stock-heading" className="text-sm leading-5 text-body">
          Sellable Stock
        </h2>
        <div className="mt-1 flex items-baseline justify-between gap-3">
          <p className="text-[28px] font-bold leading-8 text-ink tabular-nums">
            {formatQuantity(product.sellableQuantity)}
          </p>
          <ProductStatus state={state} />
        </div>

        <StockLevelBar
          className="mt-3"
          sellableQuantity={product.sellableQuantity}
          lowStockLevel={product.lowStockLevel}
          state={state}
        />

        <dl className="mt-3 divide-y divide-line border-t border-line pt-1">
          <div className="flex items-baseline justify-between gap-3 py-1.5">
            <dt className="text-sm leading-5 text-body">On-hand (physical)</dt>
            <dd className="text-base font-semibold leading-5 text-ink tabular-nums">
              {formatQuantity(product.recordedQuantity)}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-3 py-1.5">
            <dt className="text-sm leading-5 text-body">Quarantined (not sellable)</dt>
            <dd className="text-base font-semibold leading-5 text-ink tabular-nums">
              {formatQuantity(product.quarantinedQuantity)}
            </dd>
          </div>
          {showManagementFields ? (
            <div className="flex items-baseline justify-between gap-3 py-1.5">
              <dt className="text-sm leading-5 text-body">Low-stock threshold</dt>
              <dd className="text-base font-semibold leading-5 text-ink tabular-nums">
                {formatQuantity(product.lowStockLevel)}
              </dd>
            </div>
          ) : null}
        </dl>

        {!showManagementFields ? (
          <p className="mt-2 text-sm leading-5 text-body">
            Sellable stock is on-hand stock minus quarantined units.
          </p>
        ) : null}
      </section>

      <section aria-labelledby="pricing-heading">
        <SectionHeading id="pricing-heading">Pricing</SectionHeading>
        <dl className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface px-4">
          {pricingRows.map((row) => (
            <div key={row.label} className="flex items-center justify-between gap-3 py-3">
              <dt className="text-sm leading-5 text-body">{row.label}</dt>
              <dd className="text-right text-base font-semibold leading-5 text-ink">{row.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      {detailRows.length > 0 ? (
        <section aria-labelledby="product-information-heading">
          <SectionHeading id="product-information-heading">Product details</SectionHeading>
          <dl className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface px-4">
            {detailRows.map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-3 py-3">
                <dt className="text-sm leading-5 text-body">{row.label}</dt>
                <dd className="text-right text-base font-semibold leading-5 text-ink">{row.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}
    </div>
  );
}
