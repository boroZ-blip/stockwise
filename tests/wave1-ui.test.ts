import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import DashboardPage from "@/app/dashboard/page";
import { fieldClass } from "@/components/ui/field";
import { BackLink } from "@/components/ui/back-link";
import { Money } from "@/components/ui/money";
import { CountForm } from "@/components/inventory/count-form";
import { MovementHistory } from "@/components/inventory/movement-history";
import { NonSaleForm } from "@/components/inventory/non-sale-form";
import { ReceivingForm } from "@/components/inventory/receiving-form";
import { UserManagementForm, userIdentifierParts } from "@/components/more/user-management-form";
import { ProductPicker, canAddProduct } from "@/components/pos/product-picker";
import { FieldGroup } from "@/components/ui/field-group";
import { firstInvalidFieldId } from "@/components/ui/invalid-focus";
import type { StockMovement } from "@/lib/inventory/movements";
import { inventoryActionLinks } from "@/lib/inventory/navigation";
import type { ProductSummary } from "@/lib/inventory/model";
import { plural } from "@/lib/plural";

/**
 * Wave 1 — correctness and trust (SW-UIX-01, 02, 03, 04, 05, 06, 07, 11, 14, 36).
 *
 * These are rendering and rule tests. The focus behaviour of SW-UIX-03 is split
 * so the target selection is pure and testable here; the actual focus move is a
 * browser effect and is checked in the browser pass.
 */

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: vi.fn(),
  usePathname: () => "/dashboard",
}));

vi.mock("@/app/inventory/count/actions", () => ({
  recordCount: async () => ({ status: "idle" }),
}));

vi.mock("@/app/inventory/movements/actions", () => ({
  recordReceived: async () => ({ status: "idle" }),
  recordNonSale: async () => ({ status: "idle" }),
}));

vi.mock("@/app/more/users/actions", () => ({
  updateUserAccess: async () => ({ status: "idle" }),
}));

vi.mock("@/lib/auth/session", () => ({
  requireAccount: vi.fn(async () => ({
    userId: "00000000-0000-4000-8000-000000000001",
    email: "owner@stock.test",
    role: "Owner",
    status: "active",
  })),
}));

vi.mock("@/lib/inventory/queries", () => ({
  listProducts: vi.fn(async () => ({ status: "ok", products: [] })),
}));

vi.mock("@/lib/reports/queries", () => ({
  listTodaySales: vi.fn(async () => ({ status: "ok", sales: [] })),
  listSalesBetween: vi.fn(async () => ({ status: "ok", sales: [] })),
  summarizeSales: vi.fn(() => ({ count: 2, total: 50 })),
}));

vi.mock("@/lib/inventory/movements", () => ({
  listMovements: vi.fn(async () => ({ status: "ok", movements: [] })),
  listProductMovements: vi.fn(async () => ({ status: "ok", movements: [] })),
}));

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

const MOVEMENT: StockMovement = {
  movementId: "1",
  productId: "7",
  productName: "Vape Device X",
  productVariant: "Black",
  movementType: "received",
  quantity: 1,
  movementDatetime: "2026-12-07T08:00:00Z",
  recordedBy: "00000000-0000-4000-8000-000000000001",
  recordedByLabel: "owner",
  reason: null,
};

function markup(element: ReturnType<typeof createElement>): string {
  return renderToStaticMarkup(element);
}

describe("SW-UIX-01 / SW-UIX-06 — field groups replace bordered fieldsets", () => {
  it("draws a card with an accessible group label and no fieldset or legend", () => {
    // The lint rules forbid `children` as a prop, so the component is viewed as
    // one that takes its children as the third `createElement` argument.
    const Group = FieldGroup as unknown as (props: {
      id: string;
      heading: string;
      description?: string;
    }) => ReactElement;
    const html = markup(
      createElement(Group, {
        id: "count-lines",
        heading: "Counted quantities",
        description: "Leave blank to skip a product.",
      }, createElement("p", null, "row")),
    );

    expect(html).toContain('role="group"');
    expect(html).toContain('aria-labelledby="count-lines"');
    expect(html).toContain('id="count-lines"');
    expect(html).toContain("Counted quantities");
    expect(html).toContain("Leave blank to skip a product.");
    expect(html).toContain("min-w-0");
    expect(html).toContain("rounded-xl border border-line bg-surface p-4");
    expect(html).not.toContain("<fieldset");
    expect(html).not.toContain("<legend");
  });

  it("keeps every count quantity field, its name, and no trailing Back link", () => {
    const html = markup(
      createElement(CountForm, {
        products: [PRODUCT, { ...PRODUCT, productId: "9", productName: "Glass Tank" }],
        productsError: false,
        initialDate: "2026-12-10",
      }),
    );

    expect(html).not.toContain("<fieldset");
    expect(html).not.toContain("<legend");
    expect(html).toContain("Counted quantities");
    expect(html).toContain('name="counted_7"');
    expect(html).toContain('name="counted_9"');
    expect(html).toContain('name="countDate"');
    expect(html).toContain('name="clientReference"');
    expect(html).not.toContain(">Back<");
  });

  it("uses labelled groups without fieldsets in both stock forms", () => {
    const receiving = markup(
      createElement(ReceivingForm, {
        products: [{ productId: "7", label: "Vape Device X — Black" }],
        productsError: false,
        initial: {
          productId: "",
          quantity: "",
          supplier: "",
          purchaseCost: "",
          referenceNumber: "",
          receivedDate: "2026-12-10",
        },
        showPurchaseCost: true,
      }),
    );
    const nonSale = markup(
      createElement(NonSaleForm, {
        products: [{ productId: "7", label: "Vape Device X — Black" }],
        productsError: false,
        initial: { productId: "", movementType: "damaged", quantity: "", reason: "" },
      }),
    );

    for (const html of [receiving, nonSale]) {
      expect(html).not.toContain("<fieldset");
      expect(html).not.toContain("<legend");
      expect(html).not.toContain(">Back<");
    }
    /*
     * Wave 2 (SW-UIX-21) moved the movement type to the page control and reduced
     * the loss selector to its two real choices, so the receiving form no longer
     * asks for a type. Submitted field names and values are unchanged.
     */
    expect(receiving).not.toContain("Movement type");
    expect(receiving).toContain('name="movementType"');
    expect(receiving).toContain('value="received"');
    expect(nonSale).toContain("Loss type");
    expect(nonSale).toContain('role="radiogroup"');
    expect(nonSale).toContain('name="movementType"');
    expect(nonSale).toContain('value="damaged"');
    expect(nonSale).toContain('value="missing"');
    // Adjustment is recorded through Inventory Count; it is not offered here.
    expect(nonSale).not.toContain('value="adjustment"');
    expect(receiving).not.toContain('value="adjustment"');
  });
});

describe("SW-UIX-02 — inventory actions follow the role", () => {
  const labels = (role: "Owner" | "Manager" | "Cashier" | "Inventory Staff") =>
    inventoryActionLinks(role).map((link) => link.label);

  it("shows the Cashier no inventory action it cannot use", () => {
    expect(labels("Cashier")).toEqual([]);
  });

  it("shows the Owner every action and the Manager the four operational ones", () => {
    for (const role of ["Owner", "Manager"] as const) {
      expect(labels(role)).toEqual([
        "Record Stock",
        "View stock movement history",
        "Inventory Count",
        "Quarantined Stock",
      ]);
    }
  });

  it("shows Inventory Staff stock, history and count but not quarantine", () => {
    expect(labels("Inventory Staff")).toEqual([
      "Record Stock",
      "View stock movement history",
      "Inventory Count",
    ]);
  });
});

describe("SW-UIX-03 — one invalid-field recipe", () => {
  it("uses the danger border only when the field is invalid", () => {
    expect(fieldClass(true)).toContain("border-danger");
    expect(fieldClass(true)).not.toContain("border-line");
    expect(fieldClass(false)).toContain("border-line");
    expect(fieldClass(false)).not.toContain("border-danger");
    for (const classes of [fieldClass(true), fieldClass(false)]) {
      expect(classes).toContain("min-h-[48px]");
      expect(classes).toContain("rounded-xl");
    }
  });

  it("picks the first invalid field in render order, and nothing on a clean form", () => {
    const order = ["productName", "brandName", "variant"];

    expect(firstInvalidFieldId({ variant: "Required" }, order)).toBe("field-variant");
    expect(firstInvalidFieldId({ brandName: "Required", variant: "Required" }, order)).toBe(
      "field-brandName",
    );
    expect(firstInvalidFieldId({}, order)).toBeNull();
    expect(firstInvalidFieldId(null, order)).toBeNull();
    expect(firstInvalidFieldId({ variant: "Required" }, ["variant"], "counted-")).toBe(
      "counted-variant",
    );
  });
});

describe("SW-UIX-04 — the POS Add control at zero sellable stock", () => {
  it("requires a price and a sellable quantity", () => {
    expect(canAddProduct({ sellingPrice: 50, sellableQuantity: 0 })).toBe(false);
    expect(canAddProduct({ sellingPrice: 50, sellableQuantity: 3 })).toBe(true);
    expect(canAddProduct({ sellingPrice: null, sellableQuantity: 3 })).toBe(false);
  });

  it("disables Add for the out-of-stock row only and keeps the reason visible", () => {
    const html = markup(
      createElement(ProductPicker, {
        products: [
          { ...PRODUCT, productId: "7", sellableQuantity: 0 },
          { ...PRODUCT, productId: "8", productName: "Glass Tank" },
        ],
        onAdd: () => undefined,
      }),
    );

    expect(html).toContain("Out of stock — cannot be added to the cart.");
    expect(html.match(/<button[^>]*disabled=""/g) ?? []).toHaveLength(1);
    expect(html).toContain("5 available (sellable)");
  });
});

describe("SW-UIX-05 — no duplicated identifier in a user row", () => {
  it("prints an identical username and email once", () => {
    expect(userIdentifierParts({ username: "owner@stock.test", email: "owner@stock.test" })).toEqual([
      "owner@stock.test",
    ]);
    expect(userIdentifierParts({ username: "owner", email: "owner@stock.test" })).toEqual([
      "owner",
      "owner@stock.test",
    ]);
    expect(userIdentifierParts({ username: "  ", email: "owner@stock.test" })).toEqual([
      "owner@stock.test",
    ]);
  });

  it("renders the shared identifier once in the row", () => {
    const html = markup(
      createElement(UserManagementForm, {
        users: [
          {
            userId: "00000000-0000-4000-8000-000000000001",
            fullName: "Avery Owner",
            username: "owner@stock.test",
            email: "owner@stock.test",
            status: "active",
            role: "Owner",
          },
        ],
        selfUserId: "00000000-0000-4000-8000-000000000001",
      }),
    );

    expect(html.match(/owner@stock\.test/g) ?? []).toHaveLength(1);
    expect(html).toContain("Owner • Active • You");
    expect(html).toContain("Avery Owner");
  });
});

describe("SW-UIX-07 — money display", () => {
  it("separates the symbol from the amount and uses tabular numbers", () => {
    const html = markup(createElement(Money, { value: 1250.5 }));

    expect(html).toContain("tabular-nums");
    expect(html).toContain("gap-[2px]");
    expect(html).toContain(">₱</span>");
    expect(html).toContain(">1,250.50</span>");
    expect(html).not.toContain("₱1,250.50");
  });

  it("keeps the symbol with a negative sign and the em dash for no amount", () => {
    expect(markup(createElement(Money, { value: -50 }))).toContain(">-₱</span>");
    expect(markup(createElement(Money, { value: null }))).toContain("—");
  });

  it("keeps exact values: no rounding is added by the display", () => {
    expect(markup(createElement(Money, { value: 1250 }))).toContain(">1,250</span>");
    expect(markup(createElement(Money, { value: 0 }))).toContain(">0</span>");
  });
});

describe("SW-UIX-11 — one BackLink", () => {
  it("draws a chevron, a label, a 44 px target, the destination and no underline", () => {
    const html = markup(createElement(BackLink, { href: "/inventory", label: "Inventory" }));

    expect(html).toContain('href="/inventory"');
    expect(html).toContain("<svg");
    expect(html).toContain("min-h-[44px]");
    expect(html).toContain("no-underline");
    expect(html).toContain("Inventory");
    expect(html).not.toContain("text-brand underline");
  });
});

describe("SW-UIX-14 — one heading per block", () => {
  it("movement history no longer repeats the page title", () => {
    const html = markup(createElement(MovementHistory, { movements: [MOVEMENT] }));

    expect(html).not.toContain("Stock Movement History");
    expect(html).not.toContain("<h2");
    expect(html).toContain("Vape Device X");
  });

  it("the dashboard names today's sales once", async () => {
    const html = renderToStaticMarkup(await DashboardPage());

    expect((html.match(/Today.{0,8}s Sales/g) ?? []).length).toBe(1);
    expect(html).toContain("Quick Actions");
  });
});

describe("SW-UIX-36 — quantity grammar", () => {
  it("pluralises zero, one and many", () => {
    expect(plural(0, "unit")).toBe("units");
    expect(plural(1, "unit")).toBe("unit");
    expect(plural(2, "unit")).toBe("units");
    // A signed movement quantity keeps the wording of its magnitude.
    expect(plural(-1, "unit")).toBe("unit");
    expect(plural(-2, "unit")).toBe("units");
  });

  it("writes '1 unit' in a movement row", () => {
    const html = markup(createElement(MovementHistory, { movements: [MOVEMENT] }));

    expect(html).toContain("1 unit");
    expect(html).not.toContain("1 units");
  });
});
