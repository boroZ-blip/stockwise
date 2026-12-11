/**
 * Phase 2 — D2-1 Owner/Manager capability split (route + AI level).
 *
 * Every assertion here is an allowed **and** a denied case, because D2-1 is a
 * restriction, not a feature: the Manager must keep the operational surface and
 * lose exactly the financial and administrative one.
 *
 * The live database proof (role-by-role projection, RLS, cost write guard) runs
 * against the Supabase project and is reported in the phase report; the SQL
 * invariants it depends on are pinned at the bottom of this file so a
 * regression is caught locally too.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { can, canViewFinancials, permissionsFor } from "@/lib/auth/roles";
import { classifyIntent, isIntentAllowed, restrictionFor } from "@/lib/ai/intent";
import { buildAnswer } from "@/lib/ai/respond";
import type { AiFacts, ProductFact } from "@/lib/ai/facts";

const mocks = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  requireAccount: vi.fn(),
  listProducts: vi.fn(),
  listProductCosts: vi.fn(),
  listMovements: vi.fn(),
  listTodaySales: vi.fn(),
  listTopSellers: vi.fn(),
  listSalesBetween: vi.fn(),
  listPaymentSummaries: vi.fn(),
  createClient: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  notFound: mocks.notFound,
  redirect: vi.fn(),
  usePathname: () => "/reports",
}));

vi.mock("@/lib/auth/session", () => ({ requireAccount: mocks.requireAccount }));

vi.mock("@/lib/inventory/queries", () => ({
  listProducts: mocks.listProducts,
  listProductCosts: mocks.listProductCosts,
}));

vi.mock("@/lib/inventory/movements", () => ({
  listMovements: mocks.listMovements,
  listProductMovements: vi.fn(async () => ({ status: "ok", movements: [] })),
}));

vi.mock("@/lib/reports/queries", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/reports/queries")>();
  return {
    ...actual,
    listTodaySales: mocks.listTodaySales,
    listTopSellers: mocks.listTopSellers,
    listSalesBetween: mocks.listSalesBetween,
    listPaymentSummaries: mocks.listPaymentSummaries,
  };
});

vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));

const ReportsPage = (await import("@/app/reports/page")).default;
const UsersPage = (await import("@/app/more/users/page")).default;
const AuditTrailPage = (await import("@/app/more/audit-trail/page")).default;

type TestRole = "Owner" | "Manager" | "Cashier" | "Inventory Staff";

function account(role: TestRole) {
  return {
    userId: "00000000-0000-4000-8000-000000000001",
    fullName: "Test Account",
    username: "test",
    email: "test@example.com",
    role,
    status: "active" as const,
  };
}

/** A tiny PostgREST stand-in: every builder step is awaitable and chainable. */
function selectable(rows: unknown[]) {
  const promise = Promise.resolve({ data: rows, error: null });
  const chain = {
    order: () => selectable(rows),
    limit: () => selectable(rows),
    eq: () => selectable(rows),
    in: () => selectable(rows),
  };
  return Object.assign(promise, chain);
}

function fakeClient(tables: Record<string, unknown[]>) {
  return {
    from: (table: string) => ({
      select: () => selectable(tables[table] ?? []),
      update: () => selectable([]),
    }),
  };
}

const PRODUCT = {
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
  updatedAt: "2026-12-08T00:00:00Z",
};

function primeReports() {
  mocks.listProducts.mockResolvedValue({ status: "ok", products: [PRODUCT] });
  mocks.listProductCosts.mockResolvedValue(new Map([["7", 800]]));
  mocks.listMovements.mockResolvedValue({ status: "ok", movements: [] });
  mocks.listTodaySales.mockResolvedValue({ status: "ok", sales: [] });
  mocks.listTopSellers.mockResolvedValue({ status: "ok", sellers: [] });
  mocks.listSalesBetween.mockResolvedValue({ status: "ok", sales: [] });
  mocks.listPaymentSummaries.mockResolvedValue({ status: "ok", summaries: [] });
}

async function renderReports(): Promise<string> {
  return renderToStaticMarkup(
    await ReportsPage({ searchParams: Promise.resolve({}) }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAccount.mockResolvedValue(account("Owner"));
  primeReports();
});

describe("role matrix after D2-1", () => {
  it("gives the Owner every capability, including financial visibility", () => {
    expect(canViewFinancials("Owner")).toBe(true);
    for (const permission of permissionsFor("Owner")) {
      expect(can("Owner", permission)).toBe(true);
    }
  });

  it("keeps the Manager operational but without finance, accounts or audit", () => {
    expect(canViewFinancials("Manager")).toBe(false);
    for (const permission of [
      "product.view",
      "product.manage",
      "product.price.change",
      "stock.record",
      "stock.count",
      "inventory.adjust",
      "sale.record",
      "report.view",
      "ai.chat.use",
    ] as const) {
      expect(can("Manager", permission)).toBe(true);
    }
    for (const permission of ["finance.view", "user.manage", "audit.view"] as const) {
      expect(can("Manager", permission)).toBe(false);
    }
  });

  it("keeps Inventory Staff and Cashier exactly where Phase 1 left them", () => {
    expect(permissionsFor("Inventory Staff")).not.toContain("finance.view");
    expect(permissionsFor("Cashier")).not.toContain("finance.view");
    expect(can("Inventory Staff", "report.view")).toBe(false);
    expect(can("Cashier", "report.view")).toBe(false);
    expect(can("Inventory Staff", "stock.record")).toBe(true);
    expect(can("Cashier", "sale.record")).toBe(true);
  });
});

describe("reports projection (FR-086)", () => {
  it("shows the Owner the operational reports and the cost/margin report", async () => {
    const html = await renderReports();

    expect(html).toContain("Sales activity");
    expect(html).toContain("Product performance");
    expect(html).toContain("Cost &amp; margin");
    expect(html).toContain("Margin");
    expect(mocks.listProductCosts).toHaveBeenCalledTimes(1);
  });

  it("gives the Manager the same operational reports and never even reads cost", async () => {
    mocks.requireAccount.mockResolvedValue(account("Manager"));

    const html = await renderReports();

    expect(html).toContain("Sales activity");
    expect(html).toContain("Product performance");
    expect(html).toContain("Payment information");
    expect(html).not.toContain("Cost &amp; margin");
    // Not shown after fetching — not fetched at all.
    expect(mocks.listProductCosts).not.toHaveBeenCalled();
  });

  it("refuses Cashier and Inventory Staff at the report boundary", async () => {
    for (const role of ["Cashier", "Inventory Staff"] as const) {
      mocks.requireAccount.mockResolvedValue(account(role));
      const html = await renderReports();
      expect(html).not.toContain("Sales activity");
      expect(mocks.listTodaySales).not.toHaveBeenCalled();
      expect(mocks.listProductCosts).not.toHaveBeenCalled();
    }
  });
});

describe("administrative route boundary", () => {
  it("lets the Owner open user management and the audit trail", async () => {
    mocks.createClient.mockResolvedValue(
      fakeClient({
        role: [{ role_id: 1, role_name: "Owner" }],
        user_account: [
          {
            user_id: "00000000-0000-4000-8000-000000000002",
            full_name: "Second Account",
            username: "second",
            email: "second@example.com",
            status: "active",
            role_id: 1,
          },
        ],
        audit_log: [
          {
            log_id: 1,
            action_type: "Product Updated",
            action_ref: "product:7",
            actor_context: "human",
            action_datetime: "2026-12-08T00:00:00Z",
            changed_fields: ["cost"],
            user_id: null,
          },
        ],
      }),
    );

    const users = renderToStaticMarkup(await UsersPage());
    const audit = renderToStaticMarkup(await AuditTrailPage());

    expect(users).toContain("Second Account");
    expect(audit).toContain("Product Updated");
  });

  it("denies the Manager both, and reads no account data for them", async () => {
    mocks.requireAccount.mockResolvedValue(account("Manager"));

    const users = renderToStaticMarkup(await UsersPage());
    const audit = renderToStaticMarkup(await AuditTrailPage());

    expect(users).not.toContain("Second Account");
    expect(audit).not.toContain("Product Updated");
    expect(mocks.createClient).not.toHaveBeenCalled();
  });
});

describe("AI financial boundary (D2-1)", () => {
  const product = (over: Partial<ProductFact> = {}): ProductFact => ({
    productId: "1",
    name: "Vape Device X",
    brand: "Brand A",
    variant: "Black",
    quantity: 12,
    onHandQuantity: 12,
    quarantinedQuantity: 0,
    lowStockLevel: 5,
    isLowStock: false,
    sellingPrice: 1250,
    cost: null,
    supplier: null,
    ...over,
  });

  const facts = (over: Partial<AiFacts> = {}): AiFacts => ({
    role: "Owner",
    products: { available: true, items: [product({ cost: 800 })] },
    sales: { available: true, scope: "all", todayCount: 0, todayTotal: 0, topSellers: [] },
    movements: { available: true, items: [] },
    counts: { sessions: 0, differences: [], available: true },
    ...over,
  });

  it("classifies cost and margin questions as financial analysis", () => {
    expect(classifyIntent("What is our profit margin?")).toBe("financial_analysis");
    expect(classifyIntent("How much margin do we make on Vape Device X?")).toBe(
      "financial_analysis",
    );
    expect(classifyIntent("What is the unit cost of Glass Tank?")).toBe("financial_analysis");
    expect(classifyIntent("Show me profitability by product")).toBe("financial_analysis");
  });

  it("does not let the financial question fall back to management statistics", () => {
    expect(classifyIntent("Show me the complete sales statistics for this month")).toBe(
      "management_stats",
    );
    expect(classifyIntent("What is our profit this month")).toBe("financial_analysis");
  });

  it("allows financial analysis for the Owner only", () => {
    expect(isIntentAllowed("financial_analysis", "Owner")).toBe(true);
    for (const role of ["Manager", "Cashier", "Inventory Staff"] as const) {
      expect(isIntentAllowed("financial_analysis", role)).toBe(false);
    }
  });

  it("answers the Owner with recorded cost and margin", () => {
    const answer = buildAnswer({
      intent: "financial_analysis",
      role: "Owner",
      facts: facts(),
      question: "What is our profit margin on Vape Device X?",
      displayName: "Owner Account",
    });

    expect(answer.restricted).toBe(false);
    expect(answer.body).toContain("800");
    expect(answer.rows[0]?.value).toMatch(/cost ₱800\b/);
    expect(answer.rows[0]?.value).toMatch(/margin ₱450\b/);
    expect(answer.rows[0]?.value).toContain("36.0%");
  });

  it("refuses the Manager with fixed copy and no cost figures at all", () => {
    const answer = buildAnswer({
      intent: "financial_analysis",
      role: "Manager",
      facts: facts({ role: "Manager" }),
      question: "What is our profit margin?",
      displayName: "Manager Account",
    });

    expect(answer.restricted).toBe(true);
    expect(answer.rows).toHaveLength(0);
    expect(answer.body).not.toContain("800");
    expect(answer.body).toContain("Owner-only");
    expect(restrictionFor("financial_analysis", "Manager")?.title).toBe("Restricted — Owner");
  });

  it("keeps the operational AI scope unchanged for every role", () => {
    expect(isIntentAllowed("management_stats", "Manager")).toBe(true);
    expect(isIntentAllowed("sales_summary", "Manager")).toBe(true);
    expect(isIntentAllowed("sales_summary", "Inventory Staff")).toBe(false);
    expect(isIntentAllowed("sale_proposal", "Cashier")).toBe(true);
    expect(isIntentAllowed("low_stock", "Inventory Staff")).toBe(true);
    expect(isIntentAllowed("low_stock", "Cashier")).toBe(true);
  });

  it("still prepares a sale proposal for a Cashier (Phase 4 preserved)", () => {
    const answer = buildAnswer({
      intent: "sale_proposal",
      role: "Cashier",
      facts: facts({
        role: "Cashier",
        sales: { available: true, scope: "own", todayCount: 0, todayTotal: 0, topSellers: [] },
        products: {
          available: true,
          items: [product({ name: "Glass Tank", brand: null, variant: "Standard", quantity: 14 })],
        },
      }),
      question: "Prepare a sale of 2 Glass Tank",
      displayName: "Cashier Account",
    });

    expect(answer.restricted).toBe(false);
    expect(answer.proposal?.valid).toBe(true);
  });
});

describe("migration invariants for D2-1", () => {
  const sql = readFileSync(
    join(
      process.cwd(),
      "supabase",
      "migrations",
      "20261208100000_d2_1_owner_manager_capability_split.sql",
    ),
    "utf8",
  );

  it("adds an Owner predicate and uses it for the administrative policies", () => {
    expect(sql).toContain("create or replace function public.is_owner()");
    for (const policy of [
      "user_account_update_owner",
      "user_device_select_owner",
      "user_device_update_owner",
      "authorization_select_owner",
      "audit_log_select_owner",
    ]) {
      expect(sql).toContain(`create policy ${policy}`);
    }
    expect(sql).toContain("drop policy if exists audit_log_select_owner_manager");
    expect(sql).toContain("drop policy if exists user_account_update_managed");
  });

  it("projects cost to the Owner only in both read RPCs", () => {
    const projections = sql.match(
      /'cost', case when v_role = 'Owner' then (p|v_row)\.cost else null end/g,
    );
    expect(projections).toHaveLength(2);
    // No read projection may still hand cost to both administrative roles.
    expect(sql).not.toMatch(/'cost', case when v_role in \('Owner', 'Manager'\)/);
  });

  it("never lets a non-Owner write or clear a recorded cost", () => {
    expect(sql).toContain("v_effective_cost := case when v_is_owner then p_cost else v_old.cost end");
    expect(sql).toContain("v_effective_cost := case when v_is_owner then p_cost else null end");
    expect(sql).toContain(
      "if new.cost is distinct from old.cost and not public.is_owner() then",
    );
    expect(sql).toContain("new.cost := null;");
  });

  it("keeps supplier, sales and operational approvals with the Manager", () => {
    expect(sql).toMatch(
      /'supplier', case when v_role in \('Owner', 'Manager'\) then p\.supplier else null end/,
    );
    expect(sql).not.toMatch(/drop policy if exists .*inventory_adjustment/);
    expect(sql).not.toMatch(/drop policy if exists .*return_refund/);
  });
});
