import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { QuarantineClient } from "@/app/inventory/quarantine/client";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkButton } from "@/components/ui/link-button";
import { MetricCard, MetricRow } from "@/components/ui/metric-row";
import { SectionHeading } from "@/components/ui/section-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { buttonClasses } from "@/components/ui/button";
import { PackageIcon } from "@/components/figma-icons";
import { ProductForm } from "@/components/inventory/product-form";
import { ProductRow, ProductRowIdentity } from "@/components/inventory/product-row";
import { ReleaseConfirmation } from "@/components/inventory/release-confirmation";
import { CartPanel } from "@/components/pos/cart-panel";
import { ProductPicker } from "@/components/pos/product-picker";
import type { CartLine } from "@/lib/pos/cart";
import type { ProductSummary } from "@/lib/inventory/model";

/**
 * Wave 3 — the consistency system (SW-UIX-16, 22, 26, 27, 29, 30, 33–35, 38, 39).
 *
 * These are rendering tests over the shared primitives and the screens that now
 * use them. Behaviour that needs a browser (focus moves, dismissal, filters) is
 * checked in the browser pass; this file covers the contract of each component:
 * semantics, the presence of an action only where one exists, and the classes
 * that carry the shared geometry.
 */

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: vi.fn(),
  usePathname: () => "/dashboard",
}));

vi.mock("@/app/inventory/actions", () => ({
  createProduct: async () => ({ status: "idle" }),
  updateProduct: async () => ({ status: "idle" }),
}));

vi.mock("@/app/reports/sales/[saleId]/reversal-actions", () => ({
  releaseQuarantine: async () => ({ status: "idle" }),
}));

/**
 * The lint rules forbid passing `children` as a prop, so every element is built
 * with the children as further `createElement` arguments. The component is
 * viewed through a permissive signature so a component that requires children
 * still type-checks when they arrive as arguments.
 */
type LooseComponent = (props: Record<string, unknown>) => ReactElement;

function h(component: unknown, props: Record<string, unknown>, ...children: ReactNode[]): string {
  return renderToStaticMarkup(createElement(component as LooseComponent, props, ...children));
}

const PRODUCT: ProductSummary = {
  productId: "7",
  productName: "Vape Device X",
  brandName: "Brand A",
  variant: "Black",
  sellingPrice: 50,
  recordedQuantity: 5,
  quarantinedQuantity: 0,
  sellableQuantity: 5,
  lowStockLevel: 2,
  isLowStock: false,
  updatedAt: "2026-12-01T00:00:00Z",
};

const LINE: CartLine = {
  productId: "7",
  productName: "Vape Device X",
  variant: "Black",
  unitPrice: 50,
  quantity: 2,
};

describe("SW-UIX-28 — shared primitives", () => {
  it("LinkButton is a link that carries the shared button geometry", () => {
    const html = h(LinkButton, { href: "/inventory" }, "Inventory");

    expect(html).toContain('href="/inventory"');
    expect(html).toContain("<a");
    expect(html).not.toContain("<button");
    expect(html).toContain("min-h-[54px]");
    expect(html).toContain("rounded-xl");
    expect(html).toContain("bg-brand");
  });

  it("LinkButton keeps a 44 px target for a compact row action", () => {
    expect(buttonClasses("secondary", "", "compact")).toContain("min-h-[44px]");
    const html = h(LinkButton, { href: "/inventory", variant: "secondary", height: "compact" }, "Try again");

    expect(html).toContain("min-h-[44px]");
    expect(html).toContain("border-line");
  });

  it("SectionHeading separates the semantic level from the visual size", () => {
    const section = h(SectionHeading, { id: "h" }, "Reports");
    const card = h(SectionHeading, { level: 3, size: "card" }, "Refund");

    expect(section).toContain("<h2");
    expect(section).toContain('id="h"');
    expect(section).toContain("text-lg font-semibold leading-6");
    expect(card).toContain("<h3");
    expect(card).toContain("text-base font-semibold leading-6");
  });
});

describe("SW-UIX-26 — one empty state", () => {
  it("draws an icon tile, a title and one sentence without inventing an action", () => {
    const html = h(EmptyState, {
      icon: PackageIcon,
      title: "No products yet",
      description: "Nothing is recorded.",
    });

    expect(html).toContain("<svg");
    expect(html).toContain("bg-chip");
    expect(html).toContain("No products yet");
    expect(html).toContain("Nothing is recorded.");
    expect(html).not.toContain("<a");
    expect(html).not.toContain("<button");
  });

  it("renders the next action only when the caller passes a valid one", () => {
    const html = h(EmptyState, {
      icon: PackageIcon,
      title: "No movements in this view",
      description: "Choose another type.",
      action: createElement(LinkButton as unknown as LooseComponent, { href: "/inventory" }, "Inventory"),
    });

    expect(html).toContain('href="/inventory"');
  });
});

describe("SW-UIX-22 — one feedback pattern", () => {
  it("announces success politely and a failure assertively", () => {
    const success = h(AlertBanner, { tone: "success", message: "Release recorded." });
    const error = h(AlertBanner, { tone: "error", message: "The product could not be saved." });

    expect(success).toContain('role="status"');
    expect(success).toContain('aria-live="polite"');
    expect(success).toContain("bg-success-soft");
    expect(success).toContain("Release recorded.");
    expect(error).toContain('role="alert"');
    expect(error).toContain('aria-live="assertive"');
    expect(error).toContain("bg-danger-soft");
  });

  it("offers an accessible dismiss control and never hides itself", () => {
    const html = h(AlertBanner, { message: "Release recorded." });

    expect(html).toContain('aria-label="Dismiss message"');
    expect(html).toContain("size-11");
    expect(html).toContain("Dismiss message");
  });

  it("can be fixed in place when the reader may not clear it", () => {
    const html = h(AlertBanner, { tone: "error", message: "Unavailable.", dismissible: false });

    expect(html).not.toContain('aria-label="Dismiss message"');
  });
});

describe("SW-UIX-30 / SW-UIX-39 — metric rows", () => {
  it("puts the label left and a tabular value right", () => {
    const html = h(MetricRow, { label: "Sale total", value: "₱50.00" });

    expect(html).toContain("<dt");
    expect(html).toContain("<dd");
    expect(html).toContain("Sale total");
    expect(html).toContain("tabular-nums");
    expect(html).toContain("text-right");
  });

  it("gives the checked row more weight", () => {
    const plain = h(MetricRow, { label: "Total", value: "1" });
    const emphasis = h(MetricRow, { label: "Change due", value: "1", emphasis: true });

    expect(plain).not.toContain("text-lg font-bold");
    expect(emphasis).toContain("text-lg font-bold");
  });

  it("draws a 13 px label over a 24 px figure", () => {
    const html = h(MetricCard, { label: "Products", value: "6" });

    expect(html).toContain("text-[13px]");
    expect(html).toContain("text-2xl font-bold");
    expect(html).toContain("tabular-nums");
  });

  it("the cart total is a metric row, not a sentence", () => {
    const html = h(CartPanel, {
      lines: [LINE],
      availability: new Map([["7", 5]]),
      onQuantity: () => undefined,
      onRemove: () => undefined,
    });

    expect(html).toContain("Sale total");
    expect(html).toContain("<dt");
    expect(html).toContain("tabular-nums");
    expect(html).toContain("₱100");
  });
});

describe("SW-UIX-16 — the product row recipe", () => {
  it("clamps the name to two lines and truncates the subtitle", () => {
    const html = h(
      ProductRow,
      { trailing: createElement("span", null, "₱50") },
      createElement(ProductRowIdentity, {
        name: "A very long synthetic product name that would otherwise wrap",
        subtitle: "Brand A • Black",
      }),
    );

    expect(html).toContain("line-clamp-2");
    expect(html).toContain("truncate");
    expect(html).toContain("min-w-0");
    expect(html).toContain("₱50");
  });

  it("the POS picker keeps one right column with the price and Add", () => {
    const html = h(ProductPicker, { products: [PRODUCT], onAdd: () => undefined });

    expect(html).toContain("line-clamp-2");
    expect(html).toContain("5 available (sellable)");
    expect(html).toContain("Add");
  });
});

describe("SW-UIX-38 — inline release confirmation", () => {
  const QUARANTINE_LINE = {
    returnLineId: "31",
    returnRefundId: "9",
    productId: "7",
    productName: "Preview Verify Widget",
    productVariant: "Standard",
    quantity: 2,
    productOnHand: 9,
    productQuarantined: 2,
    saleId: "8",
    returnedAt: "2026-12-09T10:00:00Z",
  };

  it("names the product, the quantity and the consequence, with both controls", () => {
    const html = h(ReleaseConfirmation, {
      line: QUARANTINE_LINE,
      panelRef: { current: null },
      clientReference: "ref-1",
      formAction: () => undefined,
      pending: false,
      onCancel: () => undefined,
    });

    expect(html).toContain("Release quarantined stock");
    expect(html).toContain("Preview Verify Widget");
    expect(html).toContain("2 units");
    expect(html).toContain("cannot be undone");
    expect(html).toContain("Cancel");
    expect(html).toContain("Release 2");
    expect(html).toContain('role="group"');
    expect(html).toContain('aria-labelledby="release-title-31"');
    expect(html).toContain('name="returnLineId" value="31"');
    expect(html).toContain('name="clientReference" value="ref-1"');
    expect(html).toContain("Restock to sellable");
    // The panel is focusable so it can receive focus when it opens.
    expect(html).toContain('tabindex="-1"');
    // Exactly one submit control: the release itself.
    expect(html.match(/type="submit"/g) ?? []).toHaveLength(1);
  });

  it("opens no request from the row: the trigger is a plain button", () => {
    const html = h(QuarantineClient, { lines: [QUARANTINE_LINE] });

    expect(html).toContain("Review release");
    expect(html).not.toContain('type="submit"');
    expect(html).not.toContain("<form");
    expect(html).not.toContain("Release quarantined stock");
  });

  it("an empty quarantine uses the shared empty state", () => {
    const html = h(QuarantineClient, { lines: [] });

    expect(html).toContain("No quarantined stock");
    expect(html).toContain("bg-chip");
    expect(html).not.toContain("<form");
  });
});

describe("SW-UIX-29 — the product form groups", () => {
  const values = {
    productName: "",
    brandName: "",
    variant: "",
    sellingPrice: "",
    cost: "",
    lowStockLevel: "",
    supplier: "",
  };

  function render(showCost: boolean) {
    return h(ProductForm, {
      title: "Add product",
      submitLabel: "Create product",
      action: async () => ({ status: "idle" as const }),
      initial: values,
      showCost,
    });
  }

  it("uses the three groups in order and keeps every field name", () => {
    const html = render(true);
    const order = ["Product", "Pricing", "Stock rule"].map((heading) => html.indexOf(`>${heading}<`));

    expect(order.every((index) => index > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    for (const name of Object.keys(values)) {
      expect(html).toContain(`name="${name}"`);
    }
    expect(html).toContain('role="group"');
    expect(html).toContain('aria-label="Add product"');
  });

  it("keeps one primary action and omits cost for a role without it", () => {
    const html = render(false);

    expect(html).toContain("Create product");
    expect(html.match(/type="submit"/g) ?? []).toHaveLength(1);
    expect(html).not.toContain('name="cost"');
    expect(html).toContain('aria-label="Add product"');
  });

  it("shows cost inside Pricing when the role may see it", () => {
    expect(render(true)).toContain('name="cost"');
  });
});
