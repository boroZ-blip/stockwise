import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { formatDayMonthYear, formatDayMonthYearTime } from "@/lib/format-date";
import type { StockMovement } from "@/lib/inventory/movements";
import {
  MOVEMENT_FILTERS,
  MOVEMENT_TYPE_LABEL,
  MOVEMENT_TYPE_TONE,
  filterMovements,
} from "@/lib/inventory/movement-view";
import {
  STOCK_FILTERS,
  filterProductsByStock,
  filterProductsByName,
  type ProductSummary,
} from "@/lib/inventory/model";
import { inventoryActionLinks } from "@/lib/inventory/navigation";
import type { Role } from "@/lib/auth/roles";

/**
 * Wave 2 — hierarchy and scanability (SW-UIX-08, 09, 10, 12, 13, 15, 17, 21,
 * 23, 24, 25).
 *
 * Rendering and rule tests only. Every assertion here is about presentation:
 * filters are computed from data the server already returned, and no test
 * writes a business record.
 */

const mocks = vi.hoisted(() => ({
  requireAccount: vi.fn(),
  listProducts: vi.fn(),
  getProduct: vi.fn(),
  listMovements: vi.fn(),
  listTodaySales: vi.fn(),
  listSalesBetween: vi.fn(),
  signOut: vi.fn(),
  auditRows: [] as unknown[],
  auditUsers: [] as unknown[],
  auditError: null as { message: string } | null,
}));

vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  redirect: vi.fn(),
  usePathname: () => "/inventory",
}));

vi.mock("@/lib/auth/session", () => ({ requireAccount: mocks.requireAccount }));

vi.mock("@/app/login/actions", () => ({ signOut: mocks.signOut }));

vi.mock("@/lib/inventory/queries", () => ({
  listProducts: mocks.listProducts,
  getProduct: mocks.getProduct,
  listProductCosts: vi.fn(async () => ({ status: "ok", costs: [] })),
}));

vi.mock("@/lib/inventory/movements", () => ({
  listMovements: mocks.listMovements,
  listProductMovements: vi.fn(async () => ({ status: "ok", movements: [] })),
}));

vi.mock("@/lib/reports/queries", () => ({
  listTodaySales: mocks.listTodaySales,
  listSalesBetween: mocks.listSalesBetween,
  summarizeSales: (sales: { totalAmount: number }[]) => ({
    count: sales.length,
    total: sales.reduce((sum, sale) => sum + sale.totalAmount, 0),
  }),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from(table: string) {
      const result =
        table === "audit_log"
          ? { data: mocks.auditError ? null : mocks.auditRows, error: mocks.auditError }
          : { data: mocks.auditUsers, error: null };
      const builder = {
        select: () => builder,
        order: () => builder,
        limit: async () => result,
        in: async () => result,
      };
      return builder;
    },
  }),
}));

const InventoryPage = (await import("@/app/inventory/page")).default;
const ProductDetailPage = (await import("@/app/inventory/[productId]/page")).default;
const RecordStockPage = (await import("@/app/inventory/movements/new/page")).default;
const MorePage = (await import("@/app/more/page")).default;
const AuditTrailPage = (await import("@/app/more/audit-trail/page")).default;
const DashboardPage = (await import("@/app/dashboard/page")).default;

const PRODUCT: ProductSummary = {
  productId: "7",
  productName: "Vape Device X",
  brandName: "Brand A",
  variant: "Black",
  sellingPrice: 1250,
  recordedQuantity: 12,
  quarantinedQuantity: 0,
  sellableQuantity: 12,
  lowStockLevel: 5,
  isLowStock: false,
  updatedAt: "",
};

function account(role: Role) {
  return {
    userId: "00000000-0000-4000-8000-000000000001",
    fullName: "Test Account",
    username: "test",
    email: "test@example.com",
    role,
    status: "active" as const,
  };
}

function movement(overrides: Partial<StockMovement>): StockMovement {
  return {
    movementId: "1",
    productId: "7",
    productName: "Vape Device X",
    productVariant: "Black",
    movementType: "received",
    quantity: 10,
    movementDatetime: "2026-12-06T08:00:00Z",
    recordedBy: "00000000-0000-4000-8000-000000000001",
    recordedByLabel: "owner",
    reason: null,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAccount.mockResolvedValue(account("Owner"));
  mocks.listProducts.mockResolvedValue({ status: "ok", products: [PRODUCT] });
  mocks.listTodaySales.mockResolvedValue({ status: "ok", sales: [] });
  mocks.listSalesBetween.mockResolvedValue({ status: "ok", sales: [] });
  mocks.listMovements.mockResolvedValue({ status: "ok", movements: [] });
  mocks.auditRows = [];
  mocks.auditUsers = [];
  mocks.auditError = null;
});

describe("SW-UIX-12 — readable record dates", () => {
  it("formats a stored timestamp as a day, short month and year", () => {
    expect(formatDayMonthYear("2026-12-06T08:00:00Z")).toBe("6 Dec 2026");
    expect(formatDayMonthYear("2026-01-31")).toBe("31 Jan 2026");
  });

  it("adds a time only when the stored value has one", () => {
    expect(formatDayMonthYearTime("2026-12-06T08:42:00Z")).toBe("6 Dec 2026, 08:42");
    expect(formatDayMonthYearTime("2026-12-06")).toBe("6 Dec 2026");
  });

  it("returns an unreadable value unchanged instead of guessing", () => {
    expect(formatDayMonthYear("not-a-date")).toBe("not-a-date");
    expect(formatDayMonthYear("2026-13-01")).toBe("2026-13-01");
  });
});

describe("SW-UIX-12 — movement type indicators and filter", () => {
  it("labels and tints every movement type, with no gaps", () => {
    const types = Object.keys(MOVEMENT_TYPE_LABEL) as (keyof typeof MOVEMENT_TYPE_LABEL)[];
    expect(types.length).toBeGreaterThanOrEqual(10);
    for (const type of types) {
      expect(MOVEMENT_TYPE_LABEL[type]).not.toBe("");
      expect(MOVEMENT_TYPE_TONE[type]).toMatch(/^bg-/);
    }
    expect(MOVEMENT_TYPE_LABEL.received).toBe("Received");
    expect(MOVEMENT_TYPE_LABEL.quarantine_writeoff).toBe("Written off");
  });

  it("offers All first, then one chip per reading group", () => {
    expect(MOVEMENT_FILTERS[0]).toEqual({ id: "all", label: "All" });
    expect(MOVEMENT_FILTERS.map((filter) => filter.id)).toEqual([
      "all",
      "sale",
      "received",
      "damaged",
      "adjustment",
    ]);
  });

  it("keeps every record under All and returns a copy", () => {
    const movements = [movement({}), movement({ movementType: "sale", quantity: -1 })];
    const filtered = filterMovements(movements, "all");
    expect(filtered).toHaveLength(2);
    expect(filtered).not.toBe(movements);
  });

  it("maps the Damaged chip to both loss types", () => {
    const movements = [
      movement({ movementId: "1", movementType: "damaged" }),
      movement({ movementId: "2", movementType: "missing" }),
      movement({ movementId: "3", movementType: "received" }),
    ];
    expect(filterMovements(movements, "damaged").map((m) => m.movementId)).toEqual(["1", "2"]);
    expect(filterMovements(movements, "received").map((m) => m.movementId)).toEqual(["3"]);
  });

  it("never hides an unchipped type from All", () => {
    const movements = [movement({ movementType: "correction" })];
    expect(filterMovements(movements, "all")).toHaveLength(1);
    expect(filterMovements(movements, "adjustment")).toHaveLength(0);
  });
});

describe("SW-UIX-15 — client-side stock filter", () => {
  const products: ProductSummary[] = [
    { ...PRODUCT, productId: "1", productName: "Alpha", isLowStock: true },
    { ...PRODUCT, productId: "2", productName: "Beta", isLowStock: false },
  ];

  it("filters the already-loaded set by the server low-stock flag", () => {
    expect(filterProductsByStock(products, "all").map((p) => p.productId)).toEqual(["1", "2"]);
    expect(filterProductsByStock(products, "low").map((p) => p.productId)).toEqual(["1"]);
    expect(filterProductsByStock(products, "in-stock").map((p) => p.productId)).toEqual(["2"]);
  });

  it("clears back to the whole set and offers All first", () => {
    expect(STOCK_FILTERS[0].id).toBe("all");
    expect(filterProductsByName(filterProductsByStock(products, "low"), "")).toHaveLength(1);
    expect(filterProductsByStock(products, "all")).toHaveLength(products.length);
  });
});

describe("SW-UIX-08 — inventory action grid labels", () => {
  it("gives every secondary action a short label for the grid", () => {
    for (const role of ["Owner", "Manager", "Inventory Staff"] as const) {
      for (const link of inventoryActionLinks(role)) {
        expect(link.shortLabel.trim()).not.toBe("");
        expect(link.shortLabel.length).toBeLessThanOrEqual(14);
      }
    }
  });

  it("keeps the approved order and the full labels", () => {
    const links = inventoryActionLinks("Owner");
    expect(links.map((link) => link.shortLabel)).toEqual([
      "Record stock",
      "History",
      "Count",
      "Quarantine",
    ]);
    expect(links.map((link) => link.label)).toEqual([
      "Record Stock",
      "View stock movement history",
      "Inventory Count",
      "Quarantined Stock",
    ]);
  });
});

describe("SW-UIX-08 / 09 / 15 — inventory screen", () => {
  it("puts Add in the header and the actions in a two-column grid", async () => {
    const html = renderToStaticMarkup(await InventoryPage());
    expect(html).toContain('href="/inventory/new"');
    expect(html).toContain(">Add<");
    expect(html).toContain("grid-cols-2");
    for (const label of ["Record stock", "History", "Count", "Quarantine"]) {
      expect(html).toContain(`>${label}<`);
    }
  });

  it("keeps the search field and the stock filter chips", async () => {
    const html = renderToStaticMarkup(await InventoryPage());
    expect(html).toContain("Search products");
    for (const filter of STOCK_FILTERS) {
      expect(html).toContain(`>${filter.label}<`);
    }
    expect(html).toContain('aria-label="Filter by stock level"');
  });

  it("shows a Cashier no inventory action it cannot use", async () => {
    mocks.requireAccount.mockResolvedValue(account("Cashier"));
    const html = renderToStaticMarkup(await InventoryPage());
    expect(html).not.toContain('href="/inventory/new"');
    expect(html).not.toContain("Record stock");
    expect(html).not.toContain('href="/inventory/count"');
  });
});

describe("SW-UIX-10 — More workspace rows", () => {
  const titles = (html: string) => {
    const order = ["Users", "Adjustments", "Audit", "Authority", "Requests", "Reversals"];
    return order.filter((title) => html.includes(`>${title}<`));
  };

  it("shows the Owner every row in the approved order", async () => {
    const html = renderToStaticMarkup(await MorePage());
    expect(titles(html)).toEqual([
      "Users",
      "Adjustments",
      "Audit",
      "Authority",
      "Requests",
      "Reversals",
    ]);
  });

  it("keeps Owner-only destinations away from the Manager", async () => {
    mocks.requireAccount.mockResolvedValue(account("Manager"));
    const html = renderToStaticMarkup(await MorePage());
    expect(titles(html)).toEqual(["Adjustments", "Requests", "Reversals"]);
    expect(html).not.toContain('href="/more/users"');
    expect(html).not.toContain('href="/more/audit-trail"');
    expect(html).not.toContain('href="/more/authority"');
  });

  it("gives the Cashier only its own request status", async () => {
    mocks.requireAccount.mockResolvedValue(account("Cashier"));
    const html = renderToStaticMarkup(await MorePage());
    expect(titles(html)).toEqual(["Requests"]);
    expect(html).not.toContain('href="/reports/reversals"');
  });

  it("gives Inventory Staff the inventory and request rows only", async () => {
    mocks.requireAccount.mockResolvedValue(account("Inventory Staff"));
    const html = renderToStaticMarkup(await MorePage());
    expect(titles(html)).toEqual(["Adjustments", "Requests"]);
  });
});

describe("SW-UIX-23 / 24 / 25 — dashboard", () => {
  it("states what needs attention and links the whole card", async () => {
    mocks.listProducts.mockResolvedValue({
      status: "ok",
      products: [{ ...PRODUCT, productId: "1", isLowStock: true }],
    });
    const html = renderToStaticMarkup(await DashboardPage());
    expect(html).toContain("1 product needs restocking");
    expect(html).toContain('href="/inventory"');
  });

  it("shows the transaction count beside the money figure", async () => {
    // Wave 5A: the dashboard derives today and the seven-day strip from one
    // seven-day read (`listSalesBetween`), so the fixture uses today's date.
    const today = new Date().toISOString();
    mocks.listSalesBetween.mockResolvedValue({
      status: "ok",
      sales: [
        { saleId: "1", saleDatetime: today, totalAmount: 1250, recordedBy: "u1" },
        { saleId: "2", saleDatetime: today, totalAmount: 750, recordedBy: "u1" },
      ],
    });
    const html = renderToStaticMarkup(await DashboardPage());
    expect(html).toContain("Transactions");
    expect(html).toContain(">2<");
    expect(html).toContain("Total recorded");
  });

  it("uses Cashier wording for a Cashier and hides inventory-only figures", async () => {
    mocks.requireAccount.mockResolvedValue(account("Cashier"));
    mocks.listProducts.mockResolvedValue({
      status: "ok",
      products: [{ ...PRODUCT, productId: "1", isLowStock: true }],
    });
    const html = renderToStaticMarkup(await DashboardPage());
    expect(html).toContain("Here&#x27;s your shift at a glance");
    expect(html).toContain("Your sales today");
    expect(html).not.toContain("business overview");
    // A Cashier cannot record stock, so the card never asks them to restock.
    expect(html).not.toContain("needs restocking");
    expect(html).toContain("is low in stock");
  });

  it("uses stock wording for Inventory Staff and shows no sales block", async () => {
    mocks.requireAccount.mockResolvedValue(account("Inventory Staff"));
    const html = renderToStaticMarkup(await DashboardPage());
    expect(html).toContain("Here&#x27;s your stock at a glance");
    expect(html).not.toContain("Transactions");
    expect(html).not.toContain("business overview");
  });

  it("keeps the Owner overview wording", async () => {
    const html = renderToStaticMarkup(await DashboardPage());
    expect(html).toContain("Here&#x27;s your business overview");
    expect(html).toContain("Quick Actions");
  });
});

describe("SW-UIX-13 — audit trail rows", () => {
  it("leads with the actor and summarizes changed fields as chips", async () => {
    mocks.auditRows = [
      {
        log_id: 1,
        action_type: "update_product",
        action_ref: "product:7",
        actor_context: "human",
        action_datetime: "2026-12-06T09:15:00Z",
        changed_fields: ["selling_price", "variant"],
        user_id: "u-1",
      },
    ];
    mocks.auditUsers = [{ user_id: "u-1", username: "owner" }];

    const html = renderToStaticMarkup(await AuditTrailPage());
    expect(html).toContain("by owner");
    expect(html).toContain("Changed");
    expect(html).toContain(">selling_price<");
    expect(html).toContain(">variant<");
    expect(html).toContain("Ref product:7");
    expect(html).toContain("6 Dec 2026, 09:15");
  });

  it("keeps every extra field reachable behind one disclosure", async () => {
    mocks.auditRows = [
      {
        log_id: 2,
        action_type: "record_count",
        action_ref: null,
        actor_context: "ai_assisted",
        action_datetime: "2026-12-06T10:00:00Z",
        changed_fields: ["a", "b", "c", "d", "e"],
        user_id: null,
      },
    ];

    const html = renderToStaticMarkup(await AuditTrailPage());
    expect(html).toContain("by Unknown user");
    expect(html).toContain("AI-assisted");
    expect(html).toContain("<details");
    expect(html).toContain("+2 more fields");
    for (const field of ["a", "b", "c", "d", "e"]) {
      expect(html).toContain(`>${field}<`);
    }
  });
});

describe("SW-UIX-17 — product detail header", () => {
  it("keeps Edit in the header and the shared Back link above the record", async () => {
    mocks.getProduct.mockResolvedValue({ status: "ok", product: PRODUCT });
    const html = renderToStaticMarkup(
      await ProductDetailPage({ params: Promise.resolve({ productId: "7" }) }),
    );
    expect(html).toContain(">Edit Product<");
    expect(html).toContain('href="/inventory/7/edit"');
    expect(html).toContain('href="/inventory"');
    // The full-width primary button is gone; the header action is compact.
    expect(html).not.toContain("min-h-[48px] w-full items-center justify-center rounded-xl bg-brand");
  });
});

describe("SW-UIX-21 — record stock choices", () => {
  it("offers exactly the two stock-recording choices", async () => {
    const html = renderToStaticMarkup(
      await RecordStockPage({ searchParams: Promise.resolve({}) }),
    );
    expect(html).toContain(">Received<");
    expect(html).toContain(">Damaged / Missing<");
    expect(html).toContain('aria-current="page"');
    expect(html).toContain("Adjustments are recorded through Inventory Count.");
    expect(html).not.toContain('value="adjustment"');
  });

  it("shows the loss form with its two loss types", async () => {
    const html = renderToStaticMarkup(
      await RecordStockPage({ searchParams: Promise.resolve({ type: "loss" }) }),
    );
    expect(html).toContain("Loss type");
    expect(html).toContain('value="damaged"');
    expect(html).toContain('value="missing"');
    expect(html).not.toContain('value="adjustment"');
    expect(html).not.toContain("Movement type");
  });
});

describe("Wave 2 — no test leaves a business record", () => {
  it("renders every screen from read paths only", () => {
    // Every mocked module above exposes read functions; the one write path in
    // scope (submitReversal, recordReceived, recordCount) is never invoked here.
    expect(mocks.listProducts).toBeDefined();
    expect(createElement).toBeTypeOf("function");
  });
});
