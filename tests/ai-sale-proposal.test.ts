import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { classifyIntent, isIntentAllowed, restrictionFor } from "@/lib/ai/intent";
import { buildAnswer } from "@/lib/ai/respond";
import type { AiFacts, ProductFact } from "@/lib/ai/facts";
import { serializeAnswer } from "@/lib/ai/message";
import {
  MAX_PROPOSAL_LINES,
  buildSaleProposal,
  decodeProposalCart,
  encodeProposalCart,
  hydrateProposalCart,
  matchProductReferences,
  parseSaleRequest,
  parseStoredProposal,
  proposalTotal,
  type ProposalProduct,
} from "@/lib/ai/proposal";

const product = (over: Partial<ProposalProduct> = {}): ProposalProduct => ({
  productId: "7",
  productName: "Glass Tank",
  brandName: "VaporLab",
  variant: "Standard",
  sellingPrice: 25,
  sellableQuantity: 14,
  ...over,
});

const WIDGET = product({
  productId: "1",
  productName: "Presentation Demo Widget",
  sellableQuantity: 2,
  sellingPrice: 40,
});

const fact = (over: Partial<ProductFact> = {}): ProductFact => ({
  productId: "7",
  name: "Glass Tank",
  brand: "VaporLab",
  variant: "Standard",
  quantity: 14,
  onHandQuantity: 14,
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
  products: {
    available: true,
    items: [fact(), fact({ productId: "1", name: "Presentation Demo Widget", quantity: 2, sellingPrice: 40 })],
  },
  sales: { available: false, reason: "not-permitted" },
  movements: { available: false },
  counts: { sessions: 0, differences: [], available: false },
  ...over,
});

describe("sale proposal intent", () => {
  it("recognises requests to prepare a sale", () => {
    expect(classifyIntent("Prepare a sale of 2 Glass Tanks")).toBe("sale_proposal");
    expect(classifyIntent("sell 2 glass tanks")).toBe("sale_proposal");
    expect(classifyIntent("I want to sell 1 presentation demo widget")).toBe("sale_proposal");
    expect(classifyIntent("draft a sale for 3 glass tanks")).toBe("sale_proposal");
  });

  it("keeps explanations, statistics and write requests unchanged", () => {
    expect(classifyIntent("How do I record a sale in POS?")).toBe("pos_help");
    expect(classifyIntent("How much did we sell today?")).toBe("sales_summary");
    expect(classifyIntent("Complete the sale for 2 units")).toBe("action_request");
    expect(classifyIntent("Refund the last sale")).toBe("action_request");
    expect(classifyIntent("Show me the complete sales statistics for this month")).toBe("management_stats");
    expect(classifyIntent("Which products are low on stock right now?")).toBe("low_stock");
  });

  it("allows Owner, Manager and Cashier only", () => {
    expect(isIntentAllowed("sale_proposal", "Owner")).toBe(true);
    expect(isIntentAllowed("sale_proposal", "Manager")).toBe(true);
    expect(isIntentAllowed("sale_proposal", "Cashier")).toBe(true);
    expect(isIntentAllowed("sale_proposal", "Inventory Staff")).toBe(false);
  });

  it("explains the Inventory Staff restriction", () => {
    const restriction = restrictionFor("sale_proposal", "Inventory Staff");
    expect(restriction?.title).toBe("Restricted — sales");
    expect(restriction?.body).toContain("does not include recording sales");
    expect(restrictionFor("sale_proposal", "Cashier")).toBeNull();
  });
});

describe("parseSaleRequest", () => {
  it("reads quantities before and after the product name", () => {
    expect(parseSaleRequest("prepare a sale of 2 Glass Tanks")).toEqual([
      { phrase: "Glass Tanks", quantity: 2 },
    ]);
    expect(parseSaleRequest("sell Glass Tank x3")).toEqual([{ phrase: "Glass Tank", quantity: 3 }]);
    expect(parseSaleRequest("sell 3x Glass Tank")).toEqual([{ phrase: "Glass Tank", quantity: 3 }]);
  });

  it("splits multiple items and defaults a missing quantity to one", () => {
    const items = parseSaleRequest("prepare a sale of 2 Glass Tanks, 1 Presentation Demo Widget and Glass Tank");
    expect(items).toEqual([
      { phrase: "Glass Tanks", quantity: 2 },
      { phrase: "Presentation Demo Widget", quantity: 1 },
      { phrase: "Glass Tank", quantity: 1 },
    ]);
  });

  it("drops unit words and keeps the product phrase", () => {
    expect(parseSaleRequest("sell 4 units of Glass Tank")).toEqual([{ phrase: "Glass Tank", quantity: 4 }]);
  });

  it("returns nothing for an empty request", () => {
    expect(parseSaleRequest("")).toEqual([]);
  });
});

describe("matchProductReferences", () => {
  it("resolves a unique recorded product", () => {
    const match = matchProductReferences("Glass Tanks", [product()]);
    expect(match.status).toBe("matched");
    if (match.status === "matched") expect(match.product.productId).toBe("7");
  });

  it("never invents a product", () => {
    expect(matchProductReferences("Unicorn Vape", [product()]).status).toBe("unknown");
  });

  it("reports ambiguity instead of guessing", () => {
    const red = product({ productId: "10", productName: "Widget Red" });
    const blue = product({ productId: "11", productName: "Widget Blue" });
    const match = matchProductReferences("Widget", [red, blue]);
    expect(match.status).toBe("ambiguous");
    if (match.status === "ambiguous") expect(match.candidates).toHaveLength(2);
  });

  it("prefers an exact name match over partial matches", () => {
    const match = matchProductReferences("Widget Red", [
      product({ productId: "10", productName: "Widget Red" }),
      product({ productId: "11", productName: "Widget Red Deluxe" }),
    ]);
    expect(match.status).toBe("matched");
    if (match.status === "matched") expect(match.product.productId).toBe("10");
  });
});

describe("buildSaleProposal", () => {
  it("prices a valid proposal from trusted product data", () => {
    const proposal = buildSaleProposal("prepare a sale of 2 Glass Tanks", [product()]);
    expect(proposal.valid).toBe(true);
    expect(proposal.issues).toHaveLength(0);
    expect(proposal.lines).toHaveLength(1);
    expect(proposal.lines[0]).toMatchObject({
      productId: "7",
      quantity: 2,
      unitPrice: 25,
      lineTotal: 50,
      availableQuantity: 14,
    });
    expect(proposal.total).toBe(50);
  });

  it("merges duplicate product lines into one line", () => {
    const proposal = buildSaleProposal("sell 1 Glass Tank and 2 Glass Tanks", [product()]);
    expect(proposal.lines).toHaveLength(1);
    expect(proposal.lines[0].quantity).toBe(3);
    expect(proposal.total).toBe(75);
  });

  it("detects insufficient stock without hiding the line", () => {
    const proposal = buildSaleProposal("sell 5 Glass Tanks", [product({ sellableQuantity: 2 })]);
    expect(proposal.valid).toBe(false);
    expect(proposal.issues[0]).toMatchObject({
      kind: "insufficient-stock",
      requested: 5,
      available: 2,
    });
    expect(proposal.lines).toHaveLength(1);
    expect(proposal.lines[0].availableQuantity).toBe(2);
  });

  it("rejects invalid quantities", () => {
    const zero = buildSaleProposal("sell 0 Glass Tanks", [product()]);
    expect(zero.valid).toBe(false);
    expect(zero.issues[0].kind).toBe("invalid-quantity");
    expect(zero.lines).toHaveLength(0);
  });

  it("refuses unknown products instead of inventing one", () => {
    const proposal = buildSaleProposal("sell 2 Unicorn Vapes", [product()]);
    expect(proposal.valid).toBe(false);
    expect(proposal.lines).toHaveLength(0);
    expect(proposal.issues[0].kind).toBe("unknown-product");
    expect(proposal.issues[0].message).toContain("Unicorn Vapes");
  });

  it("asks for clarification on an ambiguous reference", () => {
    const proposal = buildSaleProposal("sell 1 Widget", [
      product({ productId: "10", productName: "Widget Red" }),
      product({ productId: "11", productName: "Widget Blue" }),
    ]);
    expect(proposal.valid).toBe(false);
    expect(proposal.issues[0].kind).toBe("ambiguous-product");
    if (proposal.issues[0].kind === "ambiguous-product") {
      expect(proposal.issues[0].candidates).toContain("Widget Red (Standard)");
    }
  });

  it("refuses a product with no recorded price", () => {
    const proposal = buildSaleProposal("sell 1 Glass Tank", [product({ sellingPrice: null })]);
    expect(proposal.valid).toBe(false);
    expect(proposal.issues[0].kind).toBe("no-price");
    expect(proposal.total).toBe(0);
  });

  it("computes the total only from whole-unit × recorded price", () => {
    const proposal = buildSaleProposal("sell 2 Glass Tanks and 1 Presentation Demo Widget", [product(), WIDGET]);
    expect(proposal.lines).toHaveLength(2);
    expect(proposalTotal(proposal.lines)).toBe(90);
    expect(proposal.total).toBe(90);
  });
});

describe("proposal answer", () => {
  it("presents a valid proposal as a proposal, never a sale", () => {
    const answer = buildAnswer({
      intent: "sale_proposal",
      role: "Cashier",
      facts: facts({ role: "Cashier" }),
      question: "prepare a sale of 2 Glass Tanks",
      displayName: "Casey Cashier",
    });
    expect(answer.proposal?.valid).toBe(true);
    expect(answer.title).toBe("Proposed sale — 1 item");
    expect(answer.body).toContain("Nothing has been recorded");
    expect(answer.footnote).toContain("no sale, payment, receipt, or stock movement");
    expect(answer.body.toLowerCase()).not.toContain("receipt is");
  });

  it("flags an unusable proposal for review", () => {
    const answer = buildAnswer({
      intent: "sale_proposal",
      role: "Owner",
      facts: facts(),
      question: "prepare a sale of 5 Presentation Demo Widgets",
      displayName: "Avery Owner",
    });
    expect(answer.proposal?.valid).toBe(false);
    expect(answer.title).toBe("Proposed sale — needs attention");
    expect(answer.proposal?.issues[0].kind).toBe("insufficient-stock");
  });

  it("refuses the proposal for Inventory Staff before reading products", () => {
    const answer = buildAnswer({
      intent: "sale_proposal",
      role: "Inventory Staff",
      facts: facts({ role: "Inventory Staff", products: { available: false } }),
      question: "prepare a sale of 2 Glass Tanks",
      displayName: "Ivy Staff",
    });
    expect(answer.restricted).toBe(true);
    expect(answer.proposal).toBeUndefined();
    expect(answer.title).toBe("Restricted — sales");
  });

  it("asks for items when the request names none", () => {
    const answer = buildAnswer({
      intent: "sale_proposal",
      role: "Owner",
      facts: facts(),
      question: "prepare a sale please",
      displayName: "Avery Owner",
    });
    expect(answer.proposal).toBeUndefined();
    expect(answer.title).toBe("Preparing a sale proposal");
  });
});

describe("proposal envelope", () => {
  it("survives the stored-message round trip", () => {
    const answer = buildAnswer({
      intent: "sale_proposal",
      role: "Owner",
      facts: facts(),
      question: "prepare a sale of 2 Glass Tanks",
      displayName: "Avery Owner",
    });
    const stored = JSON.parse(serializeAnswer(answer));
    const parsed = parseStoredProposal(stored.proposal);
    expect(parsed).not.toBeNull();
    expect(parsed?.lines[0].productId).toBe("7");
    expect(parsed?.total).toBe(50);
  });

  it("rejects a malformed stored proposal", () => {
    expect(parseStoredProposal(null)).toBeNull();
    expect(parseStoredProposal({ lines: [], issues: [] })).toBeNull();
    expect(parseStoredProposal({ lines: [{ productId: "x" }], issues: [], total: 0 })).toBeNull();
  });
});

describe("POS handoff token", () => {
  const cart = {
    sessionId: "16",
    lines: [
      { productId: "7", quantity: 2, unitPrice: 25 },
      { productId: "1", quantity: 1, unitPrice: 40 },
    ],
  };

  it("round-trips product identity, quantity and reviewed price", () => {
    expect(decodeProposalCart(encodeProposalCart(cart))).toEqual(cart);
  });

  it("rejects malformed tokens", () => {
    expect(decodeProposalCart(undefined)).toBeNull();
    expect(decodeProposalCart("not-a-token")).toBeNull();
    expect(decodeProposalCart("")).toBeNull();
    const negative = encodeProposalCart({ sessionId: null, lines: [{ productId: "7", quantity: 0, unitPrice: 25 }] });
    expect(decodeProposalCart(negative)).toBeNull();
    const badId = encodeProposalCart({ sessionId: null, lines: [{ productId: "7; DROP", quantity: 1, unitPrice: 1 }] });
    expect(decodeProposalCart(badId)).toBeNull();
    expect(decodeProposalCart("x".repeat(7000))).toBeNull();
  });

  it("caps the number of lines a handoff may carry", () => {
    const tooMany = encodeProposalCart({
      sessionId: null,
      lines: Array.from({ length: MAX_PROPOSAL_LINES + 1 }, () => ({
        productId: "7",
        quantity: 1,
        unitPrice: 25,
      })),
    });
    expect(decodeProposalCart(tooMany)).toBeNull();
  });

  it("hydrates against current products and reports removed ones", () => {
    const hydrated = hydrateProposalCart(cart, [{ productId: "7", productName: "Glass Tank", variant: "Standard" }]);
    expect(hydrated.lines).toEqual([
      { productId: "7", productName: "Glass Tank", variant: "Standard", unitPrice: 25, quantity: 2 },
    ]);
    expect(hydrated.missing).toEqual(["1"]);
  });
});

describe("zero business writes in the AI path", () => {
  const sources = [
    "src/app/ai/actions.ts",
    "src/lib/ai/proposal.ts",
    "src/lib/ai/respond.ts",
  ];

  it("never writes to a business table or calls the sale RPC", () => {
    for (const path of sources) {
      const source = readFileSync(path, "utf8");
      for (const table of ["sale_line_item", "payment", "receipt", "stock_movement"]) {
        expect(source).not.toContain(`from("${table}")`);
        expect(source).not.toContain(`from('${table}')`);
      }
      // A bare `from("sale")` would be a sale write; the chat tables are fine.
      expect(source).not.toMatch(/from\(["']sale["']\)/);
      expect(source).not.toContain('rpc("create_sale"');
      expect(source).not.toContain("rpc('create_sale'");
    }
  });

  it("only inserts chat rows from the AI actions", () => {
    const source = readFileSync("src/app/ai/actions.ts", "utf8");
    const inserts = source.match(/from\("([a-z_]+)"\)\s*\n?\s*\.insert/g) ?? [];
    expect(inserts.length).toBeGreaterThan(0);
    for (const statement of inserts) expect(statement).toContain('from("chat_message")');
  });
});
