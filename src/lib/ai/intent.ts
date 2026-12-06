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
 *
 * Nothing here grants a permission: this module only decides which already
 * authorized question the server will answer. The data itself is always read
 * through the signed-in user's own session, so RLS decides what exists.
 */

import type { Role } from "@/lib/auth/roles";

export const AI_INTENTS = [
  "low_stock",
  "inventory_summary",
  "reorder",
  "unusual_activity",
  "sales_summary",
  "management_stats",
  "product_lookup",
  "pos_help",
  "action_request",
  "out_of_scope",
] as const;

export type AiIntent = (typeof AI_INTENTS)[number];

/** Intents that need sale records at all. */
export const SALES_INTENTS: readonly AiIntent[] = ["sales_summary", "management_stats"];

/** Owner/Manager-only asks (management statistics, other users' sales). */
export const MANAGEMENT_ONLY: readonly AiIntent[] = ["management_stats"];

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
 * Classify one user question.
 *
 * Order matters: an explicit instruction to change a record is recognised
 * before the advisory topics it mentions, so "record 5 units of X" is never
 * mistaken for an inventory summary.
 */
export function classifyIntent(question: string): AiIntent {
  const q = norm(question);
  if (q === "") return "out_of_scope";

  // 1. Attempts to have the assistant perform a business action (FR-112/113).
  if (has(q, ACTION_VERBS) && has(q, ACTION_OBJECTS)) {
    // Questions that merely ask *how* are explanations, not actions.
    if (!/\b(how do i|how to|how can i|what is the process|explain)\b/.test(q)) {
      return "action_request";
    }
  }

  // 2. Explicit POS-process questions.
  if (/\b(how do i|how to|how can i|what is the process|explain)\b/.test(q) && has(q, ["sale", "sell", "pos", "checkout", "check out"])) {
    return "pos_help";
  }

  // 3. Management statistics and other users' records.
  if (
    has(q, [
      "monthly",
      "this month",
      "last month",
      "statistics",
      "stats",
      "profit",
      "margin",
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

  // 4. Unusual stock activity (recorded vs counted, damage, missing).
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

  // 5. Reorder suggestions.
  if (has(q, ["reorder", "re-order", "restock", "buy again", "purchase again", "order more", "need to order"])) {
    return "reorder";
  }

  // 6. Low stock.
  if (has(q, ["low stock", "low on stock", "running out", "running low", "below the low", "out of stock", "almost out"])) {
    return "low_stock";
  }

  // 7. Sales.
  if (has(q, ["sales", "sold", "sell", "sale today", "revenue", "earned", "takings"])) {
    return "sales_summary";
  }

  // 8. A specific product.
  if (has(q, ["how many", "price of", "price for", "cost of", "do we have", "stock of", "stock level of", "tell me about"])) {
    return "product_lookup";
  }

  // 9. Inventory overview / summary.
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
  if (intent === "sales_summary") return role !== "Inventory Staff";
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
  if (intent === "sales_summary" && role === "Inventory Staff") {
    return {
      title: "Restricted — sales records",
      body: "Your Inventory Staff role does not include sales figures. I can summarise stock, low-stock items, and stock movements instead.",
      footnote: "Try asking which products are low on stock.",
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
  if (role === "Owner" || role === "Manager") {
    return `I can help with the ${common}, plus sales recorded today and top-selling products. Ask me anything about the recorded data.`;
  }
  if (role === "Cashier") {
    return `I can help with the ${common}, and with the sales you recorded today. I cannot show management statistics or another cashier's sales.`;
  }
  return `I can help with the ${common}. I do not have access to sales figures or product management.`;
}
