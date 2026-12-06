"use client";

import Link from "next/link";
import { useId, useState } from "react";

import { SearchIcon } from "@/components/figma-icons";
import { ProductStatus } from "@/components/inventory/product-status";
import {
  filterProductsByName,
  formatPeso,
  formatQuantity,
  productSubtitle,
  type ProductSummary,
} from "@/lib/inventory/model";

/**
 * I01 product list with name search.
 *
 * The server has already read every product this account may see, so searching
 * filters that set in memory: no request per keystroke, no extra endpoint and no
 * change to which records are eligible. Only the fields drawn in I01 are used —
 * cost and supplier are not sent to this client component at all.
 */
export function ProductList({ products }: { products: readonly ProductSummary[] }) {
  const [query, setQuery] = useState("");
  const searchId = useId();
  const visible = filterProductsByName(products, query);

  return (
    <div>
      <div className="relative">
        <label htmlFor={searchId} className="sr-only">
          Search products
        </label>
        <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-muted" />
        <input
          id={searchId}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search products"
          autoComplete="off"
          spellCheck={false}
          className="h-12 w-full rounded-xl border border-line bg-surface pl-11 pr-3.5 text-base text-ink placeholder:text-muted"
        />
      </div>

      {visible.length === 0 ? (
        <div
          role="status"
          className="mt-4 rounded-xl border border-line bg-surface p-4 text-sm leading-relaxed text-body"
        >
          <p>No products match &ldquo;{query.trim()}&rdquo;.</p>
          <button
            type="button"
            onClick={() => setQuery("")}
            className="mt-2 text-sm font-semibold text-brand"
          >
            Clear search
          </button>
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-line rounded-xl border border-line bg-surface">
          {visible.map((product) => (
            <li key={product.productId}>
              <Link
                href={`/inventory/${product.productId}`}
                className="flex items-start justify-between gap-3 p-4 transition-colors hover:bg-chip/60"
              >
                <span className="min-w-0">
                  <span className="block text-lg font-semibold leading-6 text-ink">
                    {product.productName}
                  </span>
                  <span className="mt-0.5 block truncate text-sm leading-5 text-body">
                    {productSubtitle(product)}
                  </span>
                </span>

                <span className="shrink-0 text-right">
                  <span className="block text-base font-semibold leading-5 text-ink">
                    {formatPeso(product.sellingPrice)}
                  </span>
                  <span className="mt-1 block">
                    <ProductStatus isLowStock={product.isLowStock} />
                  </span>
                  <span className="mt-1 block text-sm leading-5 text-body">
                    {formatQuantity(product.recordedQuantity)} in stock
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
