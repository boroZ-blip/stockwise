"use client";

import { useEffect, useId, useRef, useState } from "react";

import { PackageIcon, SearchIcon } from "@/components/figma-icons";
import { ProductRow, ProductRowIdentity } from "@/components/inventory/product-row";
import { EmptyState } from "@/components/ui/empty-state";
import {
  formatPeso,
  formatQuantity,
  productSubtitle,
  type ProductSummary,
} from "@/lib/inventory/model";

/**
 * POS-1 product picker.
 *
 * The server has already read every product this account may see through the
 * approved `list_products()` RPC path, so search filters that set in memory
 * (name, brand, or variant). Only picker fields are rendered — `cost`,
 * `supplier`, and other restricted fields never reach this client component
 * because `ProductSummary` does not carry them. Adding a product only updates
 * the in-memory cart; nothing is written.
 *
 * Rows use the shared product row recipe (SW-UIX-16). The price and the Add
 * control always sit in the same right column, so the button does not move when
 * a name wraps to its second line.
 *
 * Wave 5B (PS-F2): adding now acknowledges the tap at the row — the button reads
 * `Added` for 1.5 s and a polite live region announces the product name once.
 * The feedback is text only (no movement), so it needs no reduced-motion
 * variant, and it is cleared on unmount.
 */

/**
 * Whether the picker may add this product to the cart (SW-UIX-04).
 *
 * A price is required, and a product with no sellable quantity cannot be sold:
 * quarantined units are never sellable. This is a UI gate only — the cart rules
 * and `create_sale` keep their own checks.
 */
export function canAddProduct(
  product: Pick<ProductSummary, "sellingPrice" | "sellableQuantity">,
): boolean {
  return product.sellingPrice !== null && product.sellableQuantity > 0;
}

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

const ADDED_FEEDBACK_MS = 1500;

export function ProductPicker({
  products,
  onAdd,
}: {
  products: readonly ProductSummary[];
  onAdd: (product: ProductSummary) => void;
}) {
  const [query, setQuery] = useState("");
  const [addedId, setAddedId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchId = useId();
  const visible = filterPosProducts(products, query);

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );

  function handleAdd(product: ProductSummary) {
    onAdd(product);
    setAddedId(product.productId);
    setAnnouncement(`${product.productName} added to cart.`);
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => setAddedId(null), ADDED_FEEDBACK_MS);
  }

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

      {/* One polite region per picker: the row wording is visual only, so the
          announcement is made exactly once per add. */}
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>

      {visible.length === 0 ? (
        <EmptyState
          className="mt-4"
          icon={PackageIcon}
          title="No products match your search"
          description={`Nothing loaded matches “${query.trim()}”. Check the spelling or clear the search.`}
          action={
            <button
              type="button"
              onClick={() => setQuery("")}
              className="inline-flex min-h-[44px] items-center text-sm font-semibold text-brand"
            >
              Clear search
            </button>
          }
        />
      ) : (
        <ul className="mt-4 divide-y divide-line rounded-xl border border-line bg-surface">
          {visible.map((product) => {
            const hasPrice = product.sellingPrice !== null;
            const outOfStock = product.sellableQuantity <= 0;
            const addable = canAddProduct(product);
            const justAdded = addedId === product.productId;
            return (
              <li key={product.productId} className="p-4">
                <ProductRow
                  trailing={
                    <>
                      <span className="block text-base font-semibold leading-5 text-ink tabular-nums">
                        {formatPeso(product.sellingPrice)}
                      </span>
                      <button
                        type="button"
                        disabled={!addable}
                        onClick={() => handleAdd(product)}
                        className={[
                          // A product that cannot be added (no price, or nothing
                          // sellable) uses the neutral disabled treatment rather
                          // than a faded brand button (Wave 5C, A-05).
                          "mt-2 inline-flex min-h-[44px] min-w-[72px] items-center justify-center rounded-xl px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:border disabled:border-line disabled:bg-chip disabled:text-muted",
                          justAdded
                            ? "border border-success bg-success-soft text-success"
                            : "bg-brand text-white hover:bg-brand-strong",
                        ].join(" ")}
                      >
                        {justAdded ? "Added" : "Add"}
                      </button>
                    </>
                  }
                >
                  <ProductRowIdentity
                    name={product.productName}
                    subtitle={productSubtitle(product)}
                  >
                    <p className="mt-0.5 text-sm leading-5 text-body">
                      {formatQuantity(product.sellableQuantity)} available (sellable)
                    </p>
                    {!hasPrice ? (
                      <p className="mt-0.5 text-sm leading-5 text-body">
                        No price recorded — cannot be added to the cart.
                      </p>
                    ) : null}
                    {outOfStock ? (
                      <p className="mt-0.5 text-sm font-medium leading-5 text-danger">
                        Out of stock — cannot be added to the cart.
                      </p>
                    ) : null}
                  </ProductRowIdentity>
                </ProductRow>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
