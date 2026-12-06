"use client";

import { useId, useState } from "react";

import { SearchIcon } from "@/components/figma-icons";
import {
  formatPeso,
  formatQuantity,
  productSubtitle,
  type ProductSummary,
} from "@/lib/inventory/model";

/**
 * POS-1 product picker (read-only preview).
 *
 * The server has already read every product this account may see through the
 * approved `list_products()` RPC path, so search filters that set in memory
 * (name, brand, or variant). Only picker fields are rendered — `cost`,
 * `supplier`, and other restricted fields never reach this client component
 * because `ProductSummary` does not carry them. Adding a product only updates
 * the in-memory cart; nothing is written.
 */

/** Case-insensitive match over name, brand, or variant. Empty matches all. */
export function filterPosProducts(
  products: readonly ProductSummary[],
  query: string,
): ProductSummary[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return [...products];
  return products.filter((product) => {
    const haystacks = [product.productName, product.brandName ?? "", product.variant];
    return haystacks.some((field) => field.toLowerCase().includes(needle));
  });
}

export function ProductPicker({
  products,
  onAdd,
}: {
  products: readonly ProductSummary[];
  onAdd: (product: ProductSummary) => void;
}) {
  const [query, setQuery] = useState("");
  const searchId = useId();
  const visible = filterPosProducts(products, query);

  return (
    <div>
      <div className="relative">
        <label htmlFor={searchId} className="sr-only">
          Search products by name, brand, or variant
        </label>
        <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-muted" />
        <input
          id={searchId}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search name, brand, or variant"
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
            className="mt-2 inline-flex min-h-[44px] items-center text-sm font-semibold text-brand"
          >
            Clear search
          </button>
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-line rounded-xl border border-line bg-surface">
          {visible.map((product) => {
            const hasPrice = product.sellingPrice !== null;
            return (
              <li key={product.productId} className="flex items-start justify-between gap-3 p-4">
                <span className="min-w-0">
                  <span className="block text-lg font-semibold leading-6 text-ink">
                    {product.productName}
                  </span>
                  <span className="mt-0.5 block truncate text-sm leading-5 text-body">
                    {productSubtitle(product)}
                  </span>
                  <span className="mt-0.5 block text-sm leading-5 text-body">
                    {formatQuantity(product.recordedQuantity)} available
                  </span>
                  {!hasPrice ? (
                    <span className="mt-0.5 block text-sm leading-5 text-body">
                      No price recorded — cannot be added to the cart.
                    </span>
                  ) : null}
                </span>

                <span className="flex shrink-0 flex-col items-end gap-2">
                  <span className="block text-base font-semibold leading-5 text-ink">
                    {formatPeso(product.sellingPrice)}
                  </span>
                  <button
                    type="button"
                    disabled={!hasPrice}
                    onClick={() => onAdd(product)}
                    className="inline-flex min-h-[44px] items-center rounded-xl bg-brand px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Add
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
