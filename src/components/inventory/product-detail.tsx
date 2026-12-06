import { ProductStatus } from "@/components/inventory/product-status";
import {
  formatPeso,
  formatQuantity,
  productSubtitle,
  type ProductDetailRecord,
} from "@/lib/inventory/model";

/**
 * I02 read-only detail.
 *
 * Cost, low-stock threshold and supplier are treated as product-management
 * information (NFR-033; the application's `product.manage` permission) and are
 * omitted for roles that do not hold it. No edit, delete, stock or adjustment
 * control exists in this milestone, so none is rendered.
 */
export function ProductDetailCards({
  product,
  showSensitiveFields,
}: {
  product: ProductDetailRecord;
  showSensitiveFields: boolean;
}) {
  const rows = [
    { label: "Selling Price", value: formatPeso(product.sellingPrice) },
    ...(showSensitiveFields
      ? [
          { label: "Cost", value: formatPeso(product.cost) },
          { label: "Low-Stock Threshold", value: formatQuantity(product.lowStockLevel) },
          { label: "Supplier", value: product.supplier ?? "—" },
        ]
      : []),
  ];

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
          Current Stock
        </h2>
        <p className="mt-1 text-[28px] font-bold leading-8 text-ink">
          {formatQuantity(product.recordedQuantity)}
        </p>
        <div className="mt-2">
          <ProductStatus isLowStock={product.isLowStock} />
        </div>
      </section>

      <section aria-labelledby="product-information-heading">
        <h2 id="product-information-heading" className="text-lg font-semibold leading-6 text-ink">
          Product Information
        </h2>

        <dl className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface px-4">
          {rows.map((row) => (
            <div key={row.label} className="flex items-center justify-between gap-3 py-3">
              <dt className="text-sm leading-5 text-body">{row.label}</dt>
              <dd className="text-right text-base font-semibold leading-5 text-ink">{row.value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
