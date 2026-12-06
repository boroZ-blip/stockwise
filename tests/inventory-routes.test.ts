import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  redirect: vi.fn(),
  requireAccount: vi.fn(),
  listProducts: vi.fn(),
  getProduct: vi.fn(),
  listMovements: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  notFound: mocks.notFound,
  redirect: mocks.redirect,
  usePathname: () => "/inventory",
}));

vi.mock("@/lib/auth/session", () => ({
  requireAccount: mocks.requireAccount,
}));

vi.mock("@/lib/inventory/queries", () => ({
  listProducts: mocks.listProducts,
  getProduct: mocks.getProduct,
}));

vi.mock("@/lib/inventory/movements", () => ({
  listMovements: mocks.listMovements,
  listProductMovements: vi.fn(async () => ({ status: "ok", movements: [] })),
}));

const InventoryPage = (await import("@/app/inventory/page")).default;
const ProductDetailPage = (await import("@/app/inventory/[productId]/page")).default;
const MovementsPage = (await import("@/app/inventory/movements/page")).default;

const PRODUCT = {
  productId: "7",
  productName: "Vape Device X",
  brandName: "Brand A",
  variant: "Black",
  sellingPrice: 1250,
  recordedQuantity: 12,
  lowStockLevel: 5,
  isLowStock: false,
  updatedAt: "",
  cost: 800,
  supplier: "Supplier A",
};

function account(role: "Owner" | "Manager" | "Cashier" | "Inventory Staff") {
  return {
    userId: "00000000-0000-4000-8000-000000000001",
    fullName: "Test Account",
    username: "test",
    email: "test@example.com",
    role,
    status: "active" as const,
  };
}

async function renderDetail(productId: string): Promise<string> {
  return renderToStaticMarkup(
    await ProductDetailPage({ params: Promise.resolve({ productId }) }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAccount.mockResolvedValue(account("Owner"));
});

describe("inventory list route", () => {
  it("shows an honest empty state and creates nothing", async () => {
    mocks.listProducts.mockResolvedValue({ status: "ok", products: [] });

    const html = renderToStaticMarkup(await InventoryPage());

    expect(html).toContain("No products yet");
    expect(html).toContain("Nothing is created from this screen.");
    expect(html).not.toContain("Low Stock");
  });

  it("shows an error card instead of stock figures when the query fails", async () => {
    mocks.listProducts.mockResolvedValue({ status: "error" });

    const html = renderToStaticMarkup(await InventoryPage());

    expect(html).toContain("Inventory unavailable");
    expect(html).toContain("no stock figures are shown");
    expect(html).not.toContain(" in stock");
  });

  it("renders real product values with links to the detail route", async () => {
    mocks.listProducts.mockResolvedValue({ status: "ok", products: [PRODUCT] });

    const html = renderToStaticMarkup(await InventoryPage());

    expect(html).toContain("Vape Device X");
    expect(html).toContain("₱1,250");
    expect(html).toContain("12 in stock");
    expect(html).toContain('href="/inventory/7"');
    // No add, edit or delete control exists in this milestone.
    expect(html).not.toContain("<button");
  });
});

describe("product detail route", () => {
  it("treats a non-numeric id as not found without querying", async () => {
    await expect(renderDetail("not-a-number")).rejects.toThrow("NEXT_NOT_FOUND");

    expect(mocks.notFound).toHaveBeenCalledTimes(1);
    expect(mocks.getProduct).not.toHaveBeenCalled();
  });

  it("treats a missing product as not found", async () => {
    mocks.getProduct.mockResolvedValue({ status: "not-found" });

    await expect(renderDetail("999999")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.getProduct).toHaveBeenCalledWith("999999");
  });

  it("shows a safe error card when the query fails", async () => {
    mocks.getProduct.mockResolvedValue({ status: "error" });

    const html = await renderDetail("7");

    expect(html).toContain("Product unavailable");
    expect(html).toContain("no details are shown");
    expect(html).not.toContain("Current Stock");
  });

  it("shows the recorded product and a route back to Inventory", async () => {
    mocks.getProduct.mockResolvedValue({ status: "ok", product: PRODUCT });

    const html = await renderDetail("7");

    expect(html).toContain("Vape Device X");
    expect(html).toContain("Brand A • Black");
    expect(html).toContain("12");
    expect(html).toContain("Selling Price");
    expect(html).toContain("Current Stock");
    expect(html).toContain('href="/inventory"');
    expect(html).not.toContain("<button");
    expect(html).toContain("Edit Product");
    expect(html).not.toContain("Delete");
  });

  it("omits cost, threshold and supplier for the Cashier", async () => {
    mocks.requireAccount.mockResolvedValue(account("Cashier"));
    mocks.getProduct.mockResolvedValue({ status: "ok", product: PRODUCT });

    const html = await renderDetail("7");

    expect(html).toContain("Selling Price");
    expect(html).not.toContain("Cost");
    expect(html).not.toContain("Low-Stock Threshold");
    expect(html).not.toContain("Supplier A");
  });

  it("shows cost, threshold and supplier to a product manager", async () => {
    mocks.requireAccount.mockResolvedValue(account("Manager"));
    mocks.getProduct.mockResolvedValue({ status: "ok", product: PRODUCT });

    const html = await renderDetail("7");

    expect(html).toContain("Cost");
    expect(html).toContain("Low-Stock Threshold");
    expect(html).toContain("Supplier A");
  });
});

describe("movement history route", () => {
  const MOVEMENT = {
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
  };

  it("renders for all four roles (active accounts)", async () => {
    for (const role of ["Owner", "Manager", "Cashier", "Inventory Staff"] as const) {
      mocks.requireAccount.mockResolvedValue(account(role));
      mocks.listMovements.mockResolvedValue({ status: "ok", movements: [MOVEMENT] });
      const html = renderToStaticMarkup(await MovementsPage());
      expect(html).toContain("Stock Movement History");
      expect(html).toContain("Vape Device X");
      expect(html).not.toContain("No movements recorded");
    }
    expect(mocks.listMovements).toHaveBeenCalledTimes(4);
  });

  it("shows an empty state when there are no movements", async () => {
    mocks.requireAccount.mockResolvedValue(account("Owner"));
    mocks.listMovements.mockResolvedValue({ status: "ok", movements: [] });
    const html = renderToStaticMarkup(await MovementsPage());
    expect(html).toContain("No movements recorded");
  });

  it("shows an error card (never a list) when the query fails", async () => {
    mocks.requireAccount.mockResolvedValue(account("Owner"));
    mocks.listMovements.mockResolvedValue({ status: "error" });
    const html = renderToStaticMarkup(await MovementsPage());
    expect(html).toContain("History unavailable");
    expect(html).not.toContain("No movements recorded");
  });

  it("never exposes sensitive movement fields", async () => {
    mocks.requireAccount.mockResolvedValue(account("Owner"));
    mocks.listMovements.mockResolvedValue({ status: "ok", movements: [MOVEMENT] });
    const html = renderToStaticMarkup(await MovementsPage());
    expect(html).not.toContain("purchase");
    expect(html).not.toContain("reference_number");
    expect(html).not.toContain("<button");
  });
});
