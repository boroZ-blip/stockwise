/**
 * Stockwise AI — grounded answer builder.
 *
 * The assistant's content is produced here from facts the signed-in role was
 * already allowed to read. This is the authoritative text: an optional language
 * model may rephrase the `body` for friendliness, but titles, result-card rows,
 * numbers, and refusals always come from this module.
 *
 * FR-110/FR-111: every answer is presented as assistance, never as a verified
 * business result. FR-112/FR-113: no answer performs or implies a write.
 */

import type { Role } from "@/lib/auth/roles";
import { formatPeso, formatQuantity } from "@/lib/inventory/model";
import {
  capabilitiesFor,
  restrictionFor,
  type AiIntent,
} from "@/lib/ai/intent";
import { UNUSUAL_MOVEMENT_TYPES, type AiFacts, type ProductFact } from "@/lib/ai/facts";

export type AiRow = { label: string; value: string; tone?: "warning" };

export type AiAnswer = {
  /** Result-card heading. Null for a plain text reply. */
  title: string | null;
  body: string;
  rows: AiRow[];
  footnote: string | null;
  /** True when the answer is a role restriction, so the UI can style it. */
  restricted: boolean;
  /** Intent used, for tests and diagnostics. */
  intent: AiIntent;
};

const ADVISORY = "AI assistance — review before acting.";

function productLabel(p: ProductFact): string {
  return p.brand ? `${p.name} (${p.brand} • ${p.variant})` : `${p.name} (${p.variant})`;
}

function plural(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

function totalUnits(products: ProductFact[]): number {
  return products.reduce((sum, p) => sum + p.quantity, 0);
}

function lowStockRows(products: ProductFact[]): AiRow[] {
  return products.slice(0, 8).map((p) => ({
    label: productLabel(p),
    value: `${formatQuantity(p.quantity)} left`,
    tone: "warning" as const,
  }));
}

/** Loose name matching for "how many X are left?" questions. */
export function matchProducts(question: string, products: ProductFact[]): ProductFact[] {
  const q = question.toLowerCase();
  const matches = products.filter((p) => {
    const words = `${p.name} ${p.brand ?? ""} ${p.variant}`.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
    return words.length > 0 && words.every((w) => q.includes(w));
  });
  if (matches.length > 0) return matches;
  // Fallback: a distinctive word of the product name appears in the question.
  return products.filter((p) => {
    const words = p.name.toLowerCase().split(/\s+/).filter((w) => w.length > 4);
    return words.some((w) => q.includes(w));
  });
}

export function buildAnswer(args: {
  intent: AiIntent;
  role: Role;
  facts: AiFacts;
  question: string;
  displayName: string;
}): AiAnswer {
  const { intent, role, facts, question } = args;
  const firstName = args.displayName.split(/\s+/)[0] || args.displayName;
  const products = facts.products.available ? facts.products.items : [];
  const lowStock = products.filter((p) => p.isLowStock);

  const restricted = restrictionFor(intent, role);
  if (restricted) {
    return {
      title: restricted.title,
      body: restricted.body,
      rows: [],
      footnote: restricted.footnote,
      restricted: true,
      intent,
    };
  }

  switch (intent) {
    case "action_request":
      return {
        title: "I can't change records",
        body:
          "I'm an advisory assistant, so I never create sales, move stock, change prices, or touch payments, receipts, or audit records. I can explain the steps, or you can do it yourself in the normal screens.",
        rows: [
          { label: "Receive stock", value: "Inventory → Add Stock" },
          { label: "Record a sale", value: "POS → Review sale → Confirm" },
          { label: "Edit a product", value: "Inventory → product → Edit Product" },
        ],
        footnote: ADVISORY,
        restricted: false,
        intent,
      };

    case "pos_help":
      return {
        title: "Recording a sale in POS",
        body:
          "Open POS, find the product, set the quantity, then choose Review sale. Pick the payment method, enter the amount received, and confirm. Stockwise re-checks the recorded price and available quantity when you confirm, and the receipt appears once the sale is stored. I can prepare nothing for you — the sale is recorded only by that flow.",
        rows: [],
        footnote: ADVISORY,
        restricted: false,
        intent,
      };

    case "low_stock": {
      if (!facts.products.available) return unavailableAnswer(intent, "inventory");
      if (lowStock.length === 0) {
        return {
          title: "Low stock — 0 items",
          body: `Good to know, ${firstName}: every product is currently above its low-stock level.`,
          rows: [],
          footnote: "Based on current recorded inventory.",
          restricted: false,
          intent,
        };
      }
      return {
        title: `Low stock — ${plural(lowStock.length, "item")}`,
        body: `${capitalise(plural(lowStock.length, "product"))} at or below the low-stock level recorded for it.`,
        rows: lowStockRows(lowStock),
        footnote: "Based on current recorded inventory · checked just now",
        restricted: false,
        intent,
      };
    }

    case "inventory_summary": {
      if (!facts.products.available) return unavailableAnswer(intent, "inventory");
      if (products.length === 0) {
        return {
          title: "Inventory summary — 0 products",
          body: "No products are recorded yet. Add a product in Inventory, then receive stock so the summary has quantities to work with.",
          rows: [],
          footnote: ADVISORY,
          restricted: false,
          intent,
        };
      }
      const zero = products.filter((p) => p.quantity === 0).length;
      const body = [
        `You have ${plural(products.length, "product")} recorded, holding ${formatQuantity(totalUnits(products))} units in total.`,
        lowStock.length > 0
          ? `${plural(lowStock.length, "product")} ${lowStock.length === 1 ? "is" : "are"} at or below the low-stock level.`
          : "All products are above their low-stock level.",
        zero > 0 ? `${plural(zero, "product")} ${zero === 1 ? "has" : "have"} no stock recorded.` : "",
      ]
        .filter(Boolean)
        .join(" ");
      return {
        title: `Inventory summary — ${plural(products.length, "product")}`,
        body,
        rows: lowStock.length > 0 ? lowStockRows(lowStock) : [],
        footnote: "Based on current recorded inventory · checked just now",
        restricted: false,
        intent,
      };
    }

    case "reorder": {
      if (!facts.products.available) return unavailableAnswer(intent, "inventory");
      if (lowStock.length === 0) {
        return {
          title: "Reorder suggestions — none",
          body: "No product is at or below its low-stock level, so nothing looks like it needs reordering from the recorded data.",
          rows: [],
          footnote: ADVISORY,
          restricted: false,
          intent,
        };
      }
      return {
        title: `Reorder suggestions — ${plural(lowStock.length, "item")}`,
        body:
          "These products are at or below their low-stock level. The recorded stock position is shown with each suggestion so it can be reviewed before any order is placed.",
        rows: lowStock.slice(0, 8).map((p) => ({
          label: productLabel(p),
          value: `${formatQuantity(p.quantity)} in stock · level ${formatQuantity(p.lowStockLevel)}`,
          tone: "warning" as const,
        })),
        footnote: "Suggestion only — place orders outside Stockwise. Stockwise does not record purchases.",
        restricted: false,
        intent,
      };
    }

    case "unusual_activity": {
      if (!facts.movements.available) return unavailableAnswer(intent, "movement");
      const unusual = facts.movements.items.filter((m) =>
        (UNUSUAL_MOVEMENT_TYPES as readonly string[]).includes(m.movementType),
      );
      const diffs = facts.counts.differences;

      if (diffs.length === 0 && unusual.length === 0) {
        return {
          title: "Unusual stock activity — none found",
          body:
            facts.counts.sessions === 0
              ? "No physical count has been recorded yet, so there is no recorded-versus-counted difference to compare. No damaged, missing, or adjustment movements are recorded either."
              : "The recorded quantities match the counted quantities in the count sessions on file, and no damaged, missing, or adjustment movements are recorded.",
          rows: [],
          footnote: "Based on recorded inventory counts and stock movements.",
          restricted: false,
          intent,
        };
      }

      const rows: AiRow[] = [];
      const nameFor = (productId: string) => {
        const match = products.find((p) => p.productId === productId);
        return match ? productLabel(match) : `Product ${productId}`;
      };
      for (const diff of diffs.slice(0, 5)) {
        rows.push({
          label: nameFor(diff.productId),
          value:
            diff.systemQuantity === null
              ? `counted ${formatQuantity(diff.countedQuantity)} · no recorded system quantity`
              : `recorded ${formatQuantity(diff.systemQuantity)} · counted ${formatQuantity(diff.countedQuantity)} · difference ${(diff.difference ?? 0) > 0 ? "+" : ""}${formatQuantity(diff.difference)}`,
          tone: "warning",
        });
      }
      for (const m of unusual.slice(0, 5)) {
        rows.push({
          label: `${m.productName}${m.productVariant ? ` (${m.productVariant})` : ""}`,
          value: `${m.movementType} · ${formatQuantity(Math.abs(m.quantity))} units`,
          tone: "warning",
        });
      }

      return {
        title: `Unusual stock activity — ${plural(rows.length, "item")}`,
        body:
          "These records do not line up. Review them before acting; nothing here has been changed.",
        rows,
        footnote: "Based on recorded counts and stock movements · for review only",
        restricted: false,
        intent,
      };
    }

    case "sales_summary": {
      if (!facts.sales.available) {
        if (facts.sales.reason === "not-permitted") return unavailableAnswer(intent, "sales");
        return unavailableAnswer(intent, "sales");
      }
      const { todayCount, todayTotal, scope, topSellers } = facts.sales;
      const scopeNote = scope === "own" ? " (your own recorded sales only)" : "";
      if (todayCount === 0) {
        return {
          title: "Sales today — none yet",
          body: `No sales have been recorded today${scopeNote}.`,
          rows: [],
          footnote: "Based on recorded sales · checked just now",
          restricted: false,
          intent,
        };
      }
      return {
        title: `Sales today — ${formatPeso(todayTotal)}`,
        body: `${plural(todayCount, "sale")} recorded today totalling ${formatPeso(todayTotal)}${scopeNote}.`,
        rows: topSellers.slice(0, 5).map((s) => ({
          label: s.variant ? `${s.name} (${s.variant})` : s.name,
          value: `${formatQuantity(s.quantity)} sold · ${formatPeso(s.revenue)}`,
        })),
        footnote: "Based on recorded sales · checked just now",
        restricted: false,
        intent,
      };
    }

    case "management_stats": {
      if (restrictionFor(intent, role)) {
        const r = restrictionFor(intent, role)!;
        return { title: r.title, body: r.body, rows: [], footnote: r.footnote, restricted: true, intent };
      }
      if (!facts.sales.available) return unavailableAnswer(intent, "sales");
      const { todayCount, todayTotal, topSellers } = facts.sales;
      return {
        title: `Sales overview — ${formatPeso(todayTotal)} today`,
        body:
          `${plural(todayCount, "sale")} recorded today totalling ${formatPeso(todayTotal)}. ` +
          "Monthly and per-period figures are computed on the Reports screen, which is the authoritative view; I only summarise what is recorded.",
        rows: topSellers.slice(0, 5).map((s) => ({
          label: s.variant ? `${s.name} (${s.variant})` : s.name,
          value: `${formatQuantity(s.quantity)} sold · ${formatPeso(s.revenue)}`,
        })),
        footnote: "Based on recorded sales · checked just now",
        restricted: false,
        intent,
      };
    }

    case "product_lookup": {
      if (!facts.products.available) return unavailableAnswer(intent, "inventory");
      const matches = matchProducts(question, products);
      if (matches.length === 0) {
        return {
          title: null,
          body: `I couldn't match that to a recorded product. ${capabilitiesFor(role)}`,
          rows: [],
          footnote: ADVISORY,
          restricted: false,
          intent,
        };
      }
      return {
        title: matches.length === 1 ? "Product" : `Products — ${matches.length} matches`,
        body:
          matches.length === 1
            ? `${productLabel(matches[0])} has ${formatQuantity(matches[0].quantity)} recorded in stock.`
            : "These recorded products match your question.",
        rows: matches.slice(0, 6).map((p) => ({
          label: productLabel(p),
          value:
            p.sellingPrice === null
              ? `${formatQuantity(p.quantity)} in stock`
              : `${formatQuantity(p.quantity)} in stock · ${formatPeso(p.sellingPrice)}`,
          tone: p.isLowStock ? ("warning" as const) : undefined,
        })),
        footnote: "Based on current recorded inventory.",
        restricted: false,
        intent,
      };
    }

    default:
      return {
        title: null,
        body: `I'm not sure how to answer that yet. ${capabilitiesFor(role)}`,
        rows: [],
        footnote: ADVISORY,
        restricted: false,
        intent: "out_of_scope",
      };
  }
}

function capitalise(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function unavailableAnswer(intent: AiIntent, what: "inventory" | "sales" | "movement"): AiAnswer {
  return {
    title: "Couldn't read the records",
    body: `I could not load ${what} data just now. This is a connection or permission limit, not an empty result — try again in a moment.`,
    rows: [],
    footnote: ADVISORY,
    restricted: false,
    intent,
  };
}

/** Compact, already-authorized fact block for the optional language model. */
export function groundingFor(answer: AiAnswer, facts: AiFacts): string {
  const products = facts.products.available ? facts.products.items : [];
  const lines = [
    `role=${facts.role}`,
    `products=${products
      .map((p) => `${p.name} [${p.variant}] qty=${p.quantity} low=${p.isLowStock ? "yes" : "no"}`)
      .join("; ") || "none"}`,
    facts.sales.available
      ? `sales_scope=${facts.sales.scope} today_count=${facts.sales.todayCount} today_total=${facts.sales.todayTotal}`
      : "sales=unavailable",
    `answer_title=${answer.title ?? "none"}`,
    `answer_rows=${answer.rows.map((r) => `${r.label}: ${r.value}`).join("; ") || "none"}`,
  ];
  return lines.join("\n");
}
