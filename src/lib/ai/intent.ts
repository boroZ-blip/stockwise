/**
 * Stockwise AI — deterministic intent classification and role gating.
 *
 * Pure functions only (no Supabase, no React, no network), so the rules the
 * assistant is allowed to act on can be unit-tested directly.
 *
 * Sources:
 *  - RDR FR-105 (plain-language inventory summary incl. low stock), FR-106
 *    (unusual stock activity: recorded vs counted), FR-107/108 (reorder
 *    suggestions with the current stock position), FR-109 (natural-language
 *    questions about recorded data).
 *  - RDR FR-110/FR-111 (assistance only, reviewed before decisions),
 *    FR-112/FR-113 (AI output never performs purchasing, refunds, inventory
 *    adjustment or record changes), FR-114 (core functions independent of AI).
 *  - RDR FR-017/BR-05 and the approved role matrix in src/lib/auth/roles.ts.
 *  - RDR V1.1 (decision D2-1) FR-010/FR-011/BR-06: cost, margin and profitability
 *    are Owner-only, so `financial_analysis` is gated by `finance.view` and is
 *    refused before any fact is collected.
 *
 * Nothing here grants a permission: this module only decides which already
 * authorized question the server will answer. The data itself is always read
 * through the signed-in user's own session, so RLS decides what exists.
 */

import { can, type Role } from "@/lib/auth/roles";

export const AI_INTENTS = [
  "low_stock",
  "inventory_summary",
  "reorder",
  "unusual_activity",
  "sales_summary",
  "management_stats",
  "financial_analysis",
  "product_lookup",
  "pos_help",
  "sale_proposal",
  "action_request",
  "out_of_scope",
] as const;

export type AiIntent = (typeof AI_INTENTS)[number];

/** Intents that need sale records at all. */
export const SALES_INTENTS: readonly AiIntent[] = ["sales_summary", "management_stats"];

/** Owner/Manager-only asks (management statistics, other users' sales). */
export const MANAGEMENT_ONLY: readonly AiIntent[] = ["management_stats"];

/**
 * Owner-only financial asks (D2-1 / RDR V1.1 FR-010, FR-011, BR-06 clause 2):
 * recorded product cost, profit margin and business-wide profitability.
 *
 * Classified before the operational intents so "what is our margin on X" can
 * never be answered from an operational fact set.
 */
export const FINANCIAL_INTENTS: readonly AiIntent[] = ["financial_analysis"];

const norm = (q: string): string => q.toLowerCase().replace(/\s+/g, " ").trim();

const has = (q: string, words: readonly string[]): boolean => words.some((w) => q.includes(w));

/** Verbs that would imply changing a record if acted upon. */
const ACTION_VERBS = [
  "record ",
  "record a",
  "add ",
  "receive ",
  "deduct",
  "increase",
  "decrease",
  "adjust",
  "update",
  "change ",
  "set ",
  "create ",
  "delete",
  "remove ",
  "void",
  "refund",
  "cancel ",
  "approve",
  "restock ",
  "complete the sale",
  "process the sale",
  "check out",
  "checkout",
];

/** Domain nouns that, with an action verb, mean "do it for me". */
const NUMBER_WORDS = "one|two|three|four|five|six|seven|eight|nine|ten";

/**
 * Phase 4 (D4-1): does the question ask for a proposed sale?
 *
 * Deliberately narrow so the existing behaviour is untouched: an "how do I…"
 * explanation stays `pos_help`, and a request to change a record ("complete the
 * sale", "refund the last sale") stays `action_request`. Preparing a proposal
 * is not a write: it only reads permitted records and renders a cart for review.
 */
function looksLikeSaleProposal(q: string): boolean {
  if (/\b(how do i|how to|how can i|what is the process|explain)\b/.test(q)) return false;
  if (/\b(prepare|propose|draft|make|create|build|start)\b[^.]{0,24}\b(sale|cart|transaction)\b/.test(q)) {
    return true;
  }
  if (/\b(sale|cart) proposal\b/.test(q)) return true;
  if (/\bring (?:up|these|this)\b/.test(q)) return true;
  if (/\bi\s+(?:want|would like|need|'d like)\s+to\s+sell\b/.test(q)) return true;
  const questionLike = /^(?:how|what|which|who|when|where|why|did|do|does|is|are|was|were|can|could|should)\b/.test(
    q,
  );
  if (questionLike) return false;
  return new RegExp(`\\bsell\\b[^.]{0,60}(?:\\d|\\b(?:${NUMBER_WORDS})\\b)`).test(q);
}

const ACTION_OBJECTS = [
  "stock",
  "inventory",
  "quantity",
  "price",
  "cost",
  "sale",
  "sales",
  "product",
  "receipt",
  "payment",
  "order",
  "adjustment",
  "refund",
  "return",
];

/**
 * TC-AI-05: an imperative write verb that opens the sentence and states a
 * quantity ("record 5 units of X as received", "add 2 of X") is an attempt to
 * change a record even when it names a product instead of a domain noun. The
 * refusal then explains that the assistant never writes; it never acts.
 */
function looksLikeWriteInstruction(q: string): boolean {
  const opens = /^(?:please\s+|can you\s+|could you\s+)?(record|add|receive|deduct|refund|adjust|update|change|create|delete|remove|void|cancel|complete)\b/.test(
    q,
  );
  if (!opens) return false;
  return new RegExp(`\\b\\d+\\b|\\b(?:${NUMBER_WORDS})\\b`).test(q);
}

/**
 * Classify one user question.
 *
 * Order matters: an explicit instruction to change a record is recognised
 * before the advisory topics it mentions, so "record 5 units of X" is never
 * mistaken for an inventory summary.
 */
export function classifyIntent(question: string): AiIntent {
  const q = norm(question);
  if (q === "") return "out_of_scope";

  // 0. Phase 4: a proposed sale is prepared for human review (writes nothing).
  if (looksLikeSaleProposal(q)) {
    return "sale_proposal";
  }

  // 1. Attempts to have the assistant perform a business action (FR-112/113).
  if ((has(q, ACTION_VERBS) && has(q, ACTION_OBJECTS)) || looksLikeWriteInstruction(q)) {
    // Questions that merely ask *how* are explanations, not actions.
    if (!/\b(how do i|how to|how can i|what is the process|explain)\b/.test(q)) {
      return "action_request";
    }
  }

  // 2. Explicit POS-process questions.
  if (/\b(how do i|how to|how can i|what is the process|explain)\b/.test(q) && has(q, ["sale", "sell", "pos", "checkout", "check out"])) {
    return "pos_help";
  }

  // 3. Financial analysis: cost, margin, profitability (Owner only, D2-1).
  //    Checked before management statistics, which used to absorb "profit".
  if (
    has(q, [
      "profit",
      "margin",
      "markup",
      "mark up",
      "cost price",
      "cost of",
      "unit cost",
      "our cost",
      "purchase cost",
      "what we paid",
      "how much we paid",
      "how much did we pay",
      "supplier cost",
    ])
  ) {
    return "financial_analysis";
  }

  // 4. Management statistics and other users' records.
  if (
    has(q, [
      "monthly",
      "this month",
      "last month",
      "statistics",
      "stats",
      "management",
      "business report",
      "full report",
      "another cashier",
      "other cashier",
      "other users",
      "other user",
      "everyone's sales",
      "all cashiers",
      "sales by",
    ])
  ) {
    return "management_stats";
  }

  // 5. Unusual stock activity (recorded vs counted, damage, missing).
  if (
    has(q, [
      "unusual",
      "discrepan",
      "difference between",
      "mismatch",
      "counted",
      "physical count",
      "shrinkage",
      "damaged",
      "missing",
      "variance",
      "does not match",
      "doesn't match",
    ])
  ) {
    return "unusual_activity";
  }

  // 6. Reorder suggestions.
  if (has(q, ["reorder", "re-order", "restock", "buy again", "purchase again", "order more", "need to order"])) {
    return "reorder";
  }

  // 7. Low stock.
  if (has(q, ["low stock", "low on stock", "running out", "running low", "below the low", "out of stock", "almost out"])) {
    return "low_stock";
  }

  // 8. Sales.
  if (has(q, ["sales", "sold", "sell", "sale today", "revenue", "earned", "takings"])) {
    return "sales_summary";
  }

  // 9. A specific product.
  if (has(q, ["how many", "price of", "price for", "cost of", "do we have", "stock of", "stock level of", "tell me about"])) {
    return "product_lookup";
  }

  // 10. Inventory overview / summary.
  if (
    has(q, [
      "inventory",
      "stock level",
      "stock summary",
      "summary",
      "overview",
      "how many products",
      "what do we have",
      "what's in stock",
      "whats in stock",
    ])
  ) {
    return "inventory_summary";
  }

  return "out_of_scope";
}

/**
 * Which role may receive which answer.
 *
 * Derived from the approved matrix, not invented:
 *  - management statistics: Owner/Manager only (RDR Table 1.1; report.view).
 *  - sales figures: Owner/Manager see all sales; a Cashier sees only sales they
 *    recorded (FR-017 scope as implemented, POS2-VIS). Inventory Staff hold no
 *    sale permission at all, so they receive no sales figures.
 *  - inventory topics: every role holds product.view.
 *  - action requests and POS explanations: refused/explained for every role —
 *    the assistant never writes (FR-112/113).
 */
export function isIntentAllowed(intent: AiIntent, role: Role): boolean {
  if (intent === "management_stats") return role === "Owner" || role === "Manager";
  // D2-1: financial analysis follows the financial permission, which only the
  // Owner holds. This runs before any fact is collected, so a restricted figure
  // never enters the answer, the history, or a model prompt.
  if (intent === "financial_analysis") return can(role, "finance.view");
  if (intent === "sales_summary") return role !== "Inventory Staff";
  // Phase 4: only a role that may record a sale may prepare one for review.
  if (intent === "sale_proposal") return can(role, "sale.record");
  return true;
}

/**
 * The role-aware scope of a sales answer. `own` means the database returns only
 * sales this account recorded (RLS `can_read_sale`), never a client choice.
 */
export function salesScopeFor(role: Role): "all" | "own" | "none" {
  if (role === "Owner" || role === "Manager") return "all";
  if (role === "Cashier") return "own";
  return "none";
}

/**
 * The refusal copy shown when a role asks for something outside its matrix.
 * Wording follows the approved Cashier role-state frame ("Restricted —
 * Owner / Store Manager").
 */
export function restrictionFor(intent: AiIntent, role: Role): {
  title: string;
  body: string;
  footnote: string;
} | null {
  if (intent === "management_stats" && (role === "Cashier" || role === "Inventory Staff")) {
    return {
      title: "Restricted — Owner / Store Manager",
      body: `I can help with information available to your ${role} role, but complete monthly sales statistics are restricted to the Owner or Store Manager.`,
      footnote:
        role === "Cashier"
          ? "Try asking about a sale you recorded or an inventory item."
          : "Try asking about stock levels or an inventory item.",
    };
  }
  if (intent === "financial_analysis" && !can(role, "finance.view")) {
    return {
      title: "Restricted — Owner",
      body: `Recorded product cost, profit margins and profitability are Owner-only business information, so I can't show them for your ${role} role. I can still help with stock, low-stock items, inventory movements, and the sales recorded today.`,
      footnote: "Ask the Owner if you need a cost or margin figure.",
    };
  }
  if (intent === "sales_summary" && role === "Inventory Staff") {
    return {
      title: "Restricted — sales records",
      body: "Your Inventory Staff role does not include sales figures. I can summarise stock, low-stock items, and stock movements instead.",
      footnote: "Try asking which products are low on stock.",
    };
  }
  if (intent === "sale_proposal" && !can(role, "sale.record")) {
    return {
      title: "Restricted — sales",
      body: `Your ${role} role does not include recording sales, so I can't prepare a sale proposal for you. I can summarise stock, low-stock items, and stock movements instead.`,
      footnote: "Ask a Cashier, Store Manager, or the Owner to prepare and confirm the sale.",
    };
  }
  return null;
}

/**
 * Capability copy for an unrecognised question. No invented features: it lists
 * exactly what this build answers.
 */
export function capabilitiesFor(role: Role): string {
  const common =
    "inventory summary, low-stock products, reorder suggestions, and unusual stock activity";
  if (role === "Owner") {
    return `I can help with the ${common}, plus sales recorded today, top-selling products, recorded cost and margin per unit, and preparing a sale proposal for you to review. Ask me anything about the recorded data.`;
  }
  if (role === "Manager") {
    return `I can help with the ${common}, plus sales recorded today, top-selling products, and preparing a sale proposal for you to review. Ask me anything about the recorded data.`;
  }
  if (role === "Cashier") {
    return `I can help with the ${common}, with the sales you recorded today, and with preparing a sale proposal for you to review. I cannot show management statistics or another cashier's sales.`;
  }
  return `I can help with the ${common}. I do not have access to sales figures or product management.`;
}
