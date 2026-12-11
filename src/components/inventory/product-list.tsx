"use client";

import Link from "next/link";
import { useId, useState } from "react";

import { PackageIcon, SearchIcon } from "@/components/figma-icons";
import { ProductStatus } from "@/components/inventory/product-status";
import { ProductRow, ProductRowIdentity } from "@/components/inventory/product-row";
import { EmptyState } from "@/components/ui/empty-state";
import { StockLevelBar } from "@/components/ui/stock-level-bar";
import {
  PRODUCT_SORTS,
  STOCK_FILTERS,
  filterProductsByName,
  filterProductsByStock,
  formatPeso,
  formatQuantity,
  productSubtitle,
  sortProducts,
  stockStateFor,
  type ProductSort,
  type ProductSummary,
  type StockFilter,
} from "@/lib/inventory/model";
import { ChevronRightIcon } from "@/components/ui/section-icons";

/**
 * I01 product list with name search, a three-state stock filter and a sort
 * control (Wave 5B).
 *
 * The server has already read every product this account may see, so every
 * control filters that set in memory: no request per keystroke, no extra
 * endpoint and no change to which records are eligible. Only the fields drawn in
 * I01 are used — cost and supplier are not sent to this client component at all.
 *
 * Each row follows the shared product row recipe (SW-UIX-16): two-line name,
 * one-line subtitle, then a stable right column with the price, the stock status
 * and the sellable quantity. The stock bar sits under the row, full width, so a
 * long name cannot change the row rhythm. From `lg` the rows sit in two columns,
 * which keeps the list compact on a wide screen instead of stretching one row
 * across 1,180 px.
 */
export function ProductList({ products }: { products: readonly ProductSummary[] }) {
  const [query, setQuery] = useState("");
  const [stock, setStock] = useState<StockFilter>("all");
  const [sort, setSort] = useState<ProductSort>("default");
  const searchId = useId();
  const sortId = useId();
  const visible = sortProducts(filterProductsByStock(filterProductsByName(products, query), stock), sort);
  const filtering = query.trim() !== "" || stock !== "all";

  function clearAll() {
    setQuery("");
    setStock("all");
    setSort("default");
  }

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

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Filter by stock level" className="flex flex-wrap gap-2">
          {STOCK_FILTERS.map((chip) => {
            const active = chip.id === stock;
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={active}
                onClick={() => setStock(chip.id)}
                className={[
                  "inline-flex min-h-[44px] items-center rounded-full border px-4 text-sm font-medium transition-colors",
                  active
                    ? "border-brand bg-brand-soft text-brand"
                    : "border-line bg-surface text-body hover:bg-chip",
                ].join(" ")}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        <div className="ml-auto flex items-center gap-2">
          <label htmlFor={sortId} className="text-sm leading-5 text-body">
            Sort
          </label>
          <select
            id={sortId}
            value={sort}
            onChange={(event) => setSort(event.target.value as ProductSort)}
            className="h-11 rounded-xl border border-line bg-surface px-3 text-sm text-ink"
          >
            {PRODUCT_SORTS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          className="mt-4"
          icon={PackageIcon}
          title={query.trim() === "" ? "No products match this filter" : "No products match your search"}
          description={
            query.trim() === ""
              ? stock === "out"
                ? "No loaded product is out of stock. Switch back to All to see the catalogue."
                : "Every loaded product is outside the selected stock state."
              : `Nothing loaded matches “${query.trim()}”. Check the spelling or clear the filters.`
          }
          action={
            filtering || sort !== "default" ? (
              <button
                type="button"
                onClick={clearAll}
                className="inline-flex min-h-[44px] items-center text-sm font-semibold text-brand"
              >
                Clear filters
              </button>
            ) : null
          }
        />
      ) : (
        <ul className="mt-4 divide-y divide-line rounded-xl border border-line bg-surface lg:grid lg:grid-cols-2 lg:gap-3 lg:divide-y-0 lg:rounded-none lg:border-0 lg:bg-transparent">
          {visible.map((product) => {
            const state = stockStateFor(product);
            return (
              <li key={product.productId} className="lg:rounded-xl lg:border lg:border-line lg:bg-surface">
                <Link
                  href={`/inventory/${product.productId}`}
                  className="block p-4 transition-colors duration-100 hover:bg-chip/60 active:bg-chip lg:rounded-xl"
                >
                  <ProductRow
                    trailing={
                      <>
                        <span className="block text-base font-semibold leading-5 text-ink tabular-nums">
                          {formatPeso(product.sellingPrice)}
                        </span>
                        <span className="mt-1 block">
                          <ProductStatus state={state} />
                        </span>
                        <span className="mt-1 flex items-center justify-end gap-1 text-sm leading-5 text-body">
                          <span>
                            {formatQuantity(product.sellableQuantity)} sellable
                            {product.quarantinedQuantity > 0
                              ? ` • ${formatQuantity(product.quarantinedQuantity)} quarantined`
                              : ""}
                          </span>
                          <ChevronRightIcon className="size-4 shrink-0 text-chevron" />
                        </span>
                      </>
                    }
                  >
                    <ProductRowIdentity
                      name={product.productName}
                      subtitle={productSubtitle(product)}
                    />
                  </ProductRow>

                  <StockLevelBar
                    className="mt-3"
                    sellableQuantity={product.sellableQuantity}
                    lowStockLevel={product.lowStockLevel}
                    state={state}
                  />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
