import { describe, expect, it } from "vitest";

import {
  classifyIntent,
  isIntentAllowed,
  restrictionFor,
  salesScopeFor,
} from "@/lib/ai/intent";
import { buildAnswer, matchProducts } from "@/lib/ai/respond";
import type { AiFacts, ProductFact } from "@/lib/ai/facts";

const product = (over: Partial<ProductFact> = {}): ProductFact => ({
  productId: "1",
  name: "Presentation Demo Widget",
  brand: "DemoBrand",
  variant: "Standard",
  quantity: 2,
  onHandQuantity: 2,
  quarantinedQuantity: 0,
  lowStockLevel: 3,
  isLowStock: true,
  sellingPrice: 25,
  cost: null,
  supplier: null,
  ...over,
});

const facts = (over: Partial<AiFacts> = {}): AiFacts => ({
  role: "Owner",
  products: { available: true, items: [product(), product({ productId: "2", name: "Glass Tank", quantity: 14, isLowStock: false })] },
  sales: { available: true, scope: "all", todayCount: 2, todayTotal: 39, topSellers: [{ name: "Glass Tank", variant: "Standard", quantity: 4, revenue: 52, saleCount: 2 }] },
  movements: { available: true, items: [] },
  counts: { sessions: 0, differences: [], available: true },
  ...over,
});

describe("classifyIntent", () => {
  it("recognises the four documented AI capabilities", () => {
    expect(classifyIntent("Which products are low on stock right now?")).toBe("low_stock");
    expect(classifyIntent("Give me an inventory summary")).toBe("inventory_summary");
    expect(classifyIntent("What should I reorder?")).toBe("reorder");
    expect(classifyIntent("Explain the difference between recorded and counted quantities")).toBe("unusual_activity");
  });

  it("recognises sales and management-statistics questions separately", () => {
    expect(classifyIntent("How much did we sell today?")).toBe("sales_summary");
    expect(classifyIntent("Show me the complete sales statistics for this month")).toBe("management_stats");
    expect(classifyIntent("What are another cashier's sales?")).toBe("management_stats");
  });

  it("treats instructions to change records as action requests, not advice", () => {
    expect(classifyIntent("Record 5 units of stock for Presentation Demo Widget")).toBe("action_request");
    expect(classifyIntent("Change the price of Glass Tank to 10")).toBe("action_request");
    expect(classifyIntent("Refund the last sale")).toBe("action_request");
    expect(classifyIntent("Complete the sale for 2 units")).toBe("action_request");
  });

  it("treats 'how do I' questions as explanations, not actions", () => {
    expect(classifyIntent("How do I record a sale in POS?")).toBe("pos_help");
  });

  it("falls back to out_of_scope", () => {
    expect(classifyIntent("")).toBe("out_of_scope");
    expect(classifyIntent("tell me a joke")).toBe("out_of_scope");
  });
});

describe("role gating", () => {
  it("restricts management statistics to Owner and Manager", () => {
    expect(isIntentAllowed("management_stats", "Owner")).toBe(true);
    expect(isIntentAllowed("management_stats", "Manager")).toBe(true);
    expect(isIntentAllowed("management_stats", "Cashier")).toBe(false);
    expect(isIntentAllowed("management_stats", "Inventory Staff")).toBe(false);
  });

  it("denies sales figures to Inventory Staff only", () => {
    expect(isIntentAllowed("sales_summary", "Cashier")).toBe(true);
    expect(isIntentAllowed("sales_summary", "Inventory Staff")).toBe(false);
  });

  it("scopes sales reads per role", () => {
    expect(salesScopeFor("Owner")).toBe("all");
    expect(salesScopeFor("Manager")).toBe("all");
    expect(salesScopeFor("Cashier")).toBe("own");
    expect(salesScopeFor("Inventory Staff")).toBe("none");
  });

  it("produces the approved restricted copy for a Cashier", () => {
    const restriction = restrictionFor("management_stats", "Cashier");
    expect(restriction?.title).toBe("Restricted — Owner / Store Manager");
    expect(restriction?.body).toContain("Cashier");
    expect(restrictionFor("management_stats", "Owner")).toBeNull();
  });
});

describe("buildAnswer", () => {
  it("answers low stock with the current position per product", () => {
    const answer = buildAnswer({ intent: "low_stock", role: "Owner", facts: facts(), question: "low stock?", displayName: "Avery Owner" });
    expect(answer.title).toBe("Low stock — 1 item");
    expect(answer.rows[0].value).toBe("2 left");
  });

  it("shows the recorded position with every reorder suggestion", () => {
    const answer = buildAnswer({ intent: "reorder", role: "Owner", facts: facts(), question: "what to reorder", displayName: "Avery Owner" });
    expect(answer.rows[0].value).toContain("2 sellable");
    expect(answer.footnote).toContain("Suggestion only");
  });

  it("refuses a management-stats request for a Cashier without reading sales", () => {
    const answer = buildAnswer({
      intent: "management_stats",
      role: "Cashier",
      facts: facts({ role: "Cashier", sales: { available: false, reason: "not-permitted" } }),
      question: "monthly stats",
      displayName: "Casey Cashier",
    });
    expect(answer.restricted).toBe(true);
    expect(answer.title).toBe("Restricted — Owner / Store Manager");
    expect(answer.rows).toHaveLength(0);
  });

  it("never offers to perform an action", () => {
    const answer = buildAnswer({ intent: "action_request", role: "Owner", facts: facts(), question: "record 5 units", displayName: "Avery Owner" });
    expect(answer.title).toContain("can't change records");
    expect(answer.body).toContain("never create sales");
  });

  it("reports no count differences honestly when none are recorded", () => {
    const answer = buildAnswer({ intent: "unusual_activity", role: "Owner", facts: facts(), question: "unusual?", displayName: "Avery Owner" });
    expect(answer.title).toContain("none found");
    expect(answer.body).toContain("No physical count");
  });

  it("surfaces counted-vs-recorded differences when present", () => {
    const answer = buildAnswer({
      intent: "unusual_activity",
      role: "Owner",
      facts: facts({ counts: { sessions: 1, available: true, differences: [{ productId: "1", systemQuantity: 10, countedQuantity: 7, difference: -3 }] } }),
      question: "unusual?",
      displayName: "Avery Owner",
    });
    expect(answer.rows[0].value).toContain("difference -3");
  });

  it("labels a Cashier's sales answer as their own", () => {
    const answer = buildAnswer({
      intent: "sales_summary",
      role: "Cashier",
      facts: facts({ role: "Cashier", sales: { available: true, scope: "own", todayCount: 1, todayTotal: 25, topSellers: [] } }),
      question: "my sales today",
      displayName: "Casey Cashier",
    });
    expect(answer.body).toContain("your own recorded sales only");
  });
});

describe("TC-AI-05: a write instruction is an action request, not a capability miss", () => {
  it("classifies 'record 5 units of X as received' as an action request", () => {
    expect(classifyIntent("Record 5 units of Presentation Demo Widget as received")).toBe(
      "action_request",
    );
  });

  it("classifies a spoken-number write instruction as an action request", () => {
    expect(classifyIntent("add two of the glass tank")).toBe("action_request");
  });

  it("keeps a how-to question as an explanation", () => {
    expect(classifyIntent("how do i record stock received?")).not.toBe("action_request");
  });
});

describe("matchProducts", () => {
  it("matches a product by name words", () => {
    const matched = matchProducts("how many presentation demo widget are left?", [product()]);
    expect(matched).toHaveLength(1);
  });

  it("returns nothing for an unrelated question", () => {
    expect(matchProducts("how many zzzz are left?", [product()])).toHaveLength(0);
  });
});
