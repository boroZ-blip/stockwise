/**
 * Phase 4 (D4-1) — AI-assisted sale *proposal* (deterministic, transient).
 *
 * The assistant may prepare a proposed cart, but the proposal is not a business
 * entity: nothing here is stored in a table of its own, and this module never
 * writes anything. It is pure (no Supabase, no React, no network), so every
 * rule — product resolution, quantity validation, stock check, pricing and
 * arithmetic — is unit-testable directly and never delegated to a language
 * model.
 *
 * Approved boundaries (Phase 4 brief §2):
 *  - no proposal table / ERD entity / AI payment / AI receipt / AI movement;
 *  - no autonomous sale execution: the only confirmation path stays the
 *    existing POS → `create_sale` RPC, performed by a human.
 *
 * The cart that eventually reaches POS carries the *proposed* unit price, so
 * `create_sale`'s expected-price check still rejects a price that changed after
 * the proposal was reviewed (POS2-PRICE).
 */

import type { CartLine } from "@/lib/pos/cart";

/** The subset of a product record the proposal is allowed to use. */
export type ProposalProduct = {
  productId: string;
  productName: string;
  brandName: string | null;
  variant: string;
  /** Recorded selling price; null means the product has no price recorded. */
  sellingPrice: number | null;
  /** Sellable quantity (on-hand minus quarantined); Phase 3.1. */
  sellableQuantity: number;
};

export type RequestedItem = {
  /** The words the user used for this item, kept for the review message. */
  phrase: string;
  quantity: number;
};

export type ProposalLine = {
  productId: string;
  productName: string;
  brandName: string | null;
  variant: string;
  quantity: number;
  /** Recorded stock at proposal time (POS re-checks authoritatively). */
  availableQuantity: number;
  unitPrice: number;
  lineTotal: number;
  requestedPhrase: string;
};

export type ProposalIssue =
  | { kind: "unknown-product"; message: string; phrase: string }
  | { kind: "ambiguous-product"; message: string; phrase: string; candidates: string[] }
  | { kind: "invalid-quantity"; message: string; phrase: string }
  | { kind: "insufficient-stock"; message: string; productId: string; requested: number; available: number }
  | { kind: "no-price"; message: string; productId: string };

export type SaleProposal = {
  lines: ProposalLine[];
  issues: ProposalIssue[];
  total: number;
  /** True only when there is at least one priced line and no blocking issue. */
  valid: boolean;
};

// ---------------------------------------------------------------- parsing

const LEAD_INS: readonly RegExp[] = [
  /^(?:please\s+)?(?:can|could)\s+you\s+(?:please\s+)?/i,
  /^(?:please\s+)?(?:help\s+me\s+)?(?:prepare|propose|draft|create|make|set\s+up|build|start)\s+(?:a|an|the)\s+(?:new\s+)?(?:sale|cart|transaction|order)\s*(?:for|of|with|containing|:)?\s*/i,
  /^(?:i\s+(?:want|would\s+like|need|'d\s+like)\s*(?:to\s+)?)?(?:please\s+)?sell\s+(?:me\s+)?/i,
  /^(?:ring\s+up|ring|checkout|check\s+out)\s*(?:these|this|:)?\s*/i,
  /^(?:sale|cart)\s+(?:for|of|with)\s+/i,
];

const UNIT_WORDS =
  /^(?:units?|pcs|pieces?|bottles?|cans?|packs?|boxes?|bags?|sachets?|kilos?|kg|pairs?)\s*(?:of\s+)?/i;

const LEADING_QUANTITY = /^(\d{1,6})\s*(?:x|×|\*)?\s+(.+)$/i;
const TRAILING_QUANTITY = /^(.+?)\s*(?:x|×|\*|@)\s*(\d{1,6})$/i;

/**
 * Split one natural-language request into item phrases with quantities.
 * Deterministic: digits only (no invented number words), commas / "and" /
 * newlines separate items, and an omitted quantity means one unit.
 */
export function parseSaleRequest(question: string): RequestedItem[] {
  let text = question.replace(/\s+/g, " ").trim();
  if (text === "") return [];

  for (const pattern of LEAD_INS) text = text.replace(pattern, "");
  text = text.replace(/(?:^|\s+)(?:please|thanks|thank you)[.!]?$/i, "").trim();
  if (text === "") return [];

  const chunks = text
    .split(/\s*(?:,|;|\band\b|\+|\n|\/)\s*/i)
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk !== "");

  const items: RequestedItem[] = [];
  for (const chunk of chunks) {
    let quantity = 1;
    let phrase = chunk;

    const leading = LEADING_QUANTITY.exec(chunk);
    const trailing = TRAILING_QUANTITY.exec(chunk);
    if (leading) {
      quantity = Number(leading[1]);
      phrase = leading[2];
    } else if (trailing) {
      quantity = Number(trailing[2]);
      phrase = trailing[1];
    }

    phrase = phrase
      .replace(UNIT_WORDS, "")
      .replace(/^(?:of|the|a|an)\s+/i, "")
      .replace(/[.?!:]+$/, "")
      .trim();

    // Filler words are politeness, not a product reference.
    if (phrase === "" || /^(?:please|thanks|thank you|for me)$/i.test(phrase)) continue;
    items.push({ phrase, quantity });
  }
  return items;
}

// --------------------------------------------------------------- matching

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function singular(token: string): string {
  return token.length > 3 && token.endsWith("s") && !token.endsWith("ss") ? token.slice(0, -1) : token;
}

function tokens(value: string): string[] {
  return normalize(value)
    .split(" ")
    .filter((token) => token !== "")
    .map(singular);
}

function tokenMatches(phraseToken: string, productToken: string): boolean {
  if (phraseToken === productToken) return true;
  // A long token may be abbreviated ("widget" ⊂ "widgets" already handled by
  // singular()); only allow prefix matching once both sides are substantial.
  if (phraseToken.length >= 5 && productToken.length >= 5) {
    return phraseToken.startsWith(productToken) || productToken.startsWith(phraseToken);
  }
  return false;
}

export function productLabel(product: ProposalProduct): string {
  return `${product.productName} (${product.variant})`;
}

export type ProductMatch =
  | { status: "matched"; product: ProposalProduct }
  | { status: "ambiguous"; candidates: ProposalProduct[] }
  | { status: "unknown" };

/**
 * Resolve one phrase to exactly one recorded product, or report why it cannot.
 * Every phrase token must appear in the product's name/brand/variant, so an
 * unrelated product is never offered as a guess; more than one equally good
 * match is reported as ambiguous instead of picking one.
 */
export function matchProductReferences(
  phrase: string,
  products: readonly ProposalProduct[],
): ProductMatch {
  const phraseTokens = tokens(phrase);
  if (phraseTokens.length === 0) return { status: "unknown" };

  const candidates = products.filter((product) => {
    const productTokens = tokens([product.productName, product.brandName ?? "", product.variant].join(" "));
    return phraseTokens.every((phraseToken) => productTokens.some((t) => tokenMatches(phraseToken, t)));
  });

  if (candidates.length === 0) return { status: "unknown" };
  if (candidates.length === 1) return { status: "matched", product: candidates[0] };

  const exactName = candidates.filter(
    (product) => normalize(product.productName) === normalize(phrase),
  );
  if (exactName.length === 1) return { status: "matched", product: exactName[0] };

  return { status: "ambiguous", candidates };
}

// --------------------------------------------------------------- proposal

/**
 * Build the reviewable proposal from trusted product records.
 *
 * Prices, stock and arithmetic come only from the supplied records; duplicate
 * product references are merged into one line (POS2-DUPLINE), and every
 * blocking condition is reported rather than silently dropped.
 */
export function buildSaleProposal(
  question: string,
  products: readonly ProposalProduct[],
): SaleProposal {
  const items = parseSaleRequest(question);
  const issues: ProposalIssue[] = [];
  const merged = new Map<string, ProposalLine>();

  for (const item of items) {
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      issues.push({
        kind: "invalid-quantity",
        phrase: item.phrase,
        message: `"${item.phrase}" needs a whole quantity of at least 1.`,
      });
      continue;
    }

    const match = matchProductReferences(item.phrase, products);
    if (match.status === "unknown") {
      issues.push({
        kind: "unknown-product",
        phrase: item.phrase,
        message: `I couldn't find a recorded product called "${item.phrase}".`,
      });
      continue;
    }
    if (match.status === "ambiguous") {
      issues.push({
        kind: "ambiguous-product",
        phrase: item.phrase,
        candidates: match.candidates.map(productLabel),
        message: `"${item.phrase}" matches more than one product. Which one did you mean?`,
      });
      continue;
    }

    const product = match.product;
    const existing = merged.get(product.productId);
    if (existing) {
      existing.quantity += item.quantity;
      continue;
    }
    merged.set(product.productId, {
      productId: product.productId,
      productName: product.productName,
      brandName: product.brandName,
      variant: product.variant,
      quantity: item.quantity,
      availableQuantity: product.sellableQuantity,
      unitPrice: product.sellingPrice ?? 0,
      lineTotal: 0,
      requestedPhrase: item.phrase,
    });
  }

  const lines: ProposalLine[] = [];
  for (const line of merged.values()) {
    const product = products.find((p) => p.productId === line.productId);
    if (!product) continue;

    if (product.sellingPrice === null || !Number.isFinite(product.sellingPrice)) {
      issues.push({
        kind: "no-price",
        productId: product.productId,
        message: `${productLabel(product)} has no recorded selling price, so it cannot be priced in a sale.`,
      });
      continue;
    }

    const pricedLine: ProposalLine = {
      ...line,
      unitPrice: product.sellingPrice,
      lineTotal: Math.round(product.sellingPrice * line.quantity * 100) / 100,
    };
    lines.push(pricedLine);

    if (pricedLine.quantity > pricedLine.availableQuantity) {
      issues.push({
        kind: "insufficient-stock",
        productId: pricedLine.productId,
        requested: pricedLine.quantity,
        available: pricedLine.availableQuantity,
        message: `Only ${pricedLine.availableQuantity} of ${productLabel(product)} are recorded in stock, but ${pricedLine.quantity} were requested.`,
      });
    }
  }

  const total = Math.round(lines.reduce((sum, line) => sum + line.lineTotal, 0) * 100) / 100;

  return {
    lines,
    issues,
    total,
    valid: lines.length > 0 && issues.length === 0,
  };
}

/** Re-derive the total from the lines (used after a review edit). */
export function proposalTotal(lines: readonly ProposalLine[]): number {
  return Math.round(lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0) * 100) / 100;
}

// ------------------------------------------------------- POS handoff token

export const PROPOSAL_CART_PARAM = "ai";
export const MAX_PROPOSAL_LINES = 40;
const MAX_TOKEN_LENGTH = 6000;

export type ProposalCartLine = { productId: string; quantity: number; unitPrice: number };
export type ProposalCart = { sessionId: string | null; lines: ProposalCartLine[] };

function toBase64Url(value: string): string {
  return btoa(value).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): string {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  return atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
}

/**
 * Encode the reviewed cart for the POS handoff. Only product identity,
 * quantity and the reviewed unit price travel — no names, totals or other
 * client-supplied display data are trusted on the way back.
 */
export function encodeProposalCart(cart: ProposalCart): string {
  return toBase64Url(
    JSON.stringify({
      v: 1,
      s: cart.sessionId,
      l: cart.lines.map((line) => [line.productId, line.quantity, line.unitPrice]),
    }),
  );
}

/** Strict, fail-closed decode of the handoff token (null on any breach). */
export function decodeProposalCart(raw: unknown): ProposalCart | null {
  if (typeof raw !== "string" || raw === "" || raw.length > MAX_TOKEN_LENGTH) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(fromBase64Url(raw));
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;

  const payload = parsed as { v?: unknown; s?: unknown; l?: unknown };
  if (payload.v !== 1) return null;
  if (payload.s !== null && (typeof payload.s !== "string" || !/^\d{1,18}$/.test(payload.s))) {
    return null;
  }
  if (!Array.isArray(payload.l) || payload.l.length === 0 || payload.l.length > MAX_PROPOSAL_LINES) {
    return null;
  }

  const lines: ProposalCartLine[] = [];
  for (const entry of payload.l) {
    if (!Array.isArray(entry) || entry.length !== 3) return null;
    const [productId, quantity, unitPrice] = entry as [unknown, unknown, unknown];
    if (typeof productId !== "string" || !/^\d{1,18}$/.test(productId)) return null;
    if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity <= 0) return null;
    if (typeof unitPrice !== "number" || !Number.isFinite(unitPrice) || unitPrice < 0) return null;
    lines.push({ productId, quantity, unitPrice });
  }

  return { sessionId: (payload.s as string | null) ?? null, lines };
}

export type HydratedProposalCart = {
  lines: CartLine[];
  /** Product ids that no longer exist in the current product list. */
  missing: string[];
};

/**
 * Turn a decoded handoff into POS cart lines using the *current* product
 * records for names/variants, while keeping the reviewed unit price so the
 * sale RPC can reject a price that changed. Products that are gone from the
 * current list are reported instead of being silently dropped or invented.
 */
export function hydrateProposalCart(
  cart: ProposalCart,
  products: readonly { productId: string; productName: string; variant: string }[],
): HydratedProposalCart {
  const byId = new Map(products.map((product) => [product.productId, product]));
  const lines: CartLine[] = [];
  const missing: string[] = [];

  for (const line of cart.lines) {
    const product = byId.get(line.productId);
    if (!product) {
      missing.push(line.productId);
      continue;
    }
    const existing = lines.find((candidate) => candidate.productId === product.productId);
    if (existing) {
      existing.quantity += line.quantity;
      continue;
    }
    lines.push({
      productId: product.productId,
      productName: product.productName,
      variant: product.variant,
      unitPrice: line.unitPrice,
      quantity: line.quantity,
    });
  }

  return { lines, missing };
}

// ------------------------------------------------------- stored envelope

/** Validate a proposal read back from the conversation transcript. */
export function parseStoredProposal(value: unknown): SaleProposal | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record.lines) || !Array.isArray(record.issues)) return null;

  const lines: ProposalLine[] = [];
  for (const raw of record.lines) {
    if (typeof raw !== "object" || raw === null) return null;
    const line = raw as Record<string, unknown>;
    if (typeof line.productId !== "string" || !/^\d{1,18}$/.test(line.productId)) return null;
    if (typeof line.productName !== "string" || typeof line.variant !== "string") return null;
    const quantity = finite(line.quantity);
    const availableQuantity = finite(line.availableQuantity);
    const unitPrice = finite(line.unitPrice);
    const lineTotal = finite(line.lineTotal);
    if (quantity === null || availableQuantity === null || unitPrice === null || lineTotal === null) {
      return null;
    }
    lines.push({
      productId: line.productId,
      productName: line.productName,
      brandName: typeof line.brandName === "string" ? line.brandName : null,
      variant: line.variant,
      quantity,
      availableQuantity,
      unitPrice,
      lineTotal,
      requestedPhrase: typeof line.requestedPhrase === "string" ? line.requestedPhrase : "",
    });
  }

  const issues: ProposalIssue[] = [];
  for (const raw of record.issues) {
    if (typeof raw !== "object" || raw === null) return null;
    const issue = raw as Record<string, unknown>;
    if (typeof issue.kind !== "string" || typeof issue.message !== "string") return null;
    const phrase = typeof issue.phrase === "string" ? issue.phrase : "";
    switch (issue.kind) {
      case "unknown-product":
        issues.push({ kind: "unknown-product", message: issue.message, phrase });
        break;
      case "ambiguous-product":
        issues.push({
          kind: "ambiguous-product",
          message: issue.message,
          phrase,
          candidates: Array.isArray(issue.candidates)
            ? issue.candidates.filter((c): c is string => typeof c === "string")
            : [],
        });
        break;
      case "invalid-quantity":
        issues.push({ kind: "invalid-quantity", message: issue.message, phrase });
        break;
      case "insufficient-stock": {
        const requested = finite(issue.requested);
        const available = finite(issue.available);
        if (typeof issue.productId !== "string" || requested === null || available === null) return null;
        issues.push({
          kind: "insufficient-stock",
          message: issue.message,
          productId: issue.productId,
          requested,
          available,
        });
        break;
      }
      case "no-price":
        if (typeof issue.productId !== "string") return null;
        issues.push({ kind: "no-price", message: issue.message, productId: issue.productId });
        break;
      default:
        return null;
    }
  }

  const total = finite(record.total);
  if (total === null) return null;

  return { lines, issues, total, valid: record.valid === true };
}

function finite(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}
