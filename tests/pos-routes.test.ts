import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAccount: vi.fn(),
  listProducts: vi.fn(),
  paymentMethods: [
    { payment_method_id: 1, method_name: "cash" },
    { payment_method_id: 2, method_name: "e-wallet" },
  ],
}));

vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  redirect: vi.fn(),
  usePathname: () => "/pos",
}));

vi.mock("@/lib/auth/session", () => ({
  requireAccount: mocks.requireAccount,
}));

vi.mock("@/lib/inventory/queries", () => ({
  listProducts: mocks.listProducts,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => ({
      select: () => ({
        order: async () => ({ data: mocks.paymentMethods, error: null }),
      }),
    }),
  }),
}));

const PosPage = (await import("@/app/pos/page")).default;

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

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAccount.mockResolvedValue(account("Owner"));
  mocks.listProducts.mockResolvedValue({ status: "ok", products: [PRODUCT] });
});

describe("POS route access", () => {
  it("renders the picker and cart for Owner, Manager, and Cashier", async () => {
    for (const role of ["Owner", "Manager", "Cashier"] as const) {
      mocks.requireAccount.mockResolvedValue(account(role));
      mocks.listProducts.mockResolvedValue({ status: "ok", products: [PRODUCT] });

      const html = renderToStaticMarkup(await PosPage());

      expect(html).toContain("Point of Sale");
      expect(html).toContain("Vape Device X");
      expect(html).not.toContain("Preview only");
      expect(html).toContain("The cart is empty.");
      expect(html).not.toContain("No access to Point of Sale");
    }
    expect(mocks.listProducts).toHaveBeenCalledTimes(3);
  });

  it("renders access restricted for Inventory Staff", async () => {
    mocks.requireAccount.mockResolvedValue(account("Inventory Staff"));

    const html = renderToStaticMarkup(await PosPage());

    expect(html).toContain("No access to Point of Sale");
    expect(html).toContain("Inventory Staff");
    expect(html).not.toContain("Vape Device X");
    expect(mocks.listProducts).not.toHaveBeenCalled();
  });
});

describe("POS route states", () => {
  it("shows an honest empty state when there are no products", async () => {
    mocks.listProducts.mockResolvedValue({ status: "ok", products: [] });

    const html = renderToStaticMarkup(await PosPage());

    expect(html).toContain("No products available");
    expect(html).not.toContain("Preview only");
  });

  it("shows an error state (never a list) when the product query fails", async () => {
    mocks.listProducts.mockResolvedValue({ status: "error" });

    const html = renderToStaticMarkup(await PosPage());

    expect(html).toContain("Point of sale unavailable");
    expect(html).not.toContain("Vape Device X");
    expect(html).not.toContain("The cart is empty.");
  });

  it("never renders restricted product fields", async () => {
    // A caller must never receive cost/supplier in ProductSummary; if a
    // malformed payload ever carried them, the picker renders only its
    // approved fields, so sentinel values must not appear in the markup.
    const polluted = {
      ...PRODUCT,
      cost: 12345.67,
      supplier: "SENTINEL_SUPPLIER_XYZ",
    } as unknown as typeof PRODUCT;
    mocks.listProducts.mockResolvedValue({ status: "ok", products: [polluted] });

    const html = renderToStaticMarkup(await PosPage());

    expect(html).not.toContain("SENTINEL_SUPPLIER_XYZ");
    expect(html).not.toContain("12345.67");
  });

  it("keeps the initial cart screen free of any premature sale submission", async () => {
    const html = renderToStaticMarkup(await PosPage());

    // The confirm control appears only after the cashier reaches the review
    // step (client state), never on the initial cart screen.
    expect(html).not.toContain('type="submit"');
    expect(html).not.toMatch(/<button[^>]*>(Confirm|Submit|Pay|Complete|Checkout)/i);
  });
});
