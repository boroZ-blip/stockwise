/**
 * OBS-05 / TC-MOV-08 / TC-SAL-08 — a rejected form keeps what the user entered.
 *
 * React resets an uncontrolled form after a server action, and a native reset
 * puts every <select> back on its first option. The stock forms therefore lost
 * the chosen product, and the reversal form lost the refund, reference and
 * reason. Each form now remounts once per rejected attempt and rebuilds its
 * fields from the values the server handed back.
 *
 * These tests pin both halves: the rendered form can show a retained product,
 * and each form carries the remount key and the restored defaults.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ReceivingForm } from "@/components/inventory/receiving-form";
import { NonSaleForm } from "@/components/inventory/non-sale-form";
import { canPreviewCart, type CartLine } from "@/lib/pos/cart";

vi.mock("@/app/inventory/movements/actions", () => ({
  recordReceived: vi.fn(),
  recordNonSale: vi.fn(),
}));

const OPTIONS = [{ productId: "7", label: "Vape Device X — Black" }];

function source(path: string): string {
  return readFileSync(join(process.cwd(), path), "utf8");
}

describe("receiving form keeps the chosen product", () => {
  it("marks the retained product as selected in the select", () => {
    const html = renderToStaticMarkup(
      createElement(ReceivingForm, {
        products: OPTIONS,
        productsError: false,
        initial: {
          productId: "7",
          quantity: "1",
          supplier: "QA Supplier",
          purchaseCost: "",
          referenceNumber: "QA-1",
          receivedDate: "2026-12-11",
        },
        showPurchaseCost: true,
      }),
    );
    expect(html).toMatch(/<option value="7" selected/);
  });

  it("submits without the native form-action reset", () => {
    const text = source("src/components/inventory/receiving-form.tsx");
    expect(text).toContain("function handleSubmit(event: FormEvent<HTMLFormElement>)");
    expect(text).toContain("event.preventDefault();");
    expect(text).toContain("<form onSubmit={handleSubmit}");
    expect(text).not.toContain("action={formAction}");
  });
});

describe("damaged / missing form keeps the chosen product", () => {
  it("marks the retained product as selected in the select", () => {
    const html = renderToStaticMarkup(
      createElement(NonSaleForm, {
        products: OPTIONS,
        productsError: false,
        initial: {
          productId: "7",
          movementType: "damaged",
          quantity: "999",
          reason: "QA validation check",
        },
      }),
    );
    expect(html).toMatch(/<option value="7" selected/);
    expect(html).toMatch(/value="999"/);
  });

  it("submits without the native form-action reset", () => {
    const text = source("src/components/inventory/non-sale-form.tsx");
    expect(text).toContain("function handleSubmit(event: FormEvent<HTMLFormElement>)");
    expect(text).toContain("<form onSubmit={handleSubmit}");
    expect(text).not.toContain("action={formAction}");
  });
});

describe("reversal form keeps the entered values", () => {
  it("restores the refund, reference and reason from the action state", () => {
    const text = source("src/components/reversals/reversal-form.tsx");
    expect(text).toContain('defaultValue={submitted?.refundAmount ?? ""}');
    expect(text).toContain('defaultValue={submitted?.refundReference ?? ""}');
    expect(text).toContain('defaultValue={submitted?.reason ?? ""}');
    expect(text).toContain("<form onSubmit={handleSubmit}");
    expect(text).not.toContain("action={formAction}");
  });

  it("hands the submitted values back on a rejected attempt", () => {
    const text = source("src/app/reports/sales/[saleId]/reversal-actions.ts");
    expect(text).toContain("export type ReversalDraft = {");
    expect(text).toContain("values: {");
    expect(text).toContain('refundAmount: field(formData, "refundAmount")');
    expect(text).toContain('reason: field(formData, "reason")');
  });
});

describe("POS review waits for a valid quantity field (TC-POS-04)", () => {
  const line: CartLine = {
    productId: "9",
    productName: "Presentation Demo Widget",
    variant: "Standard",
    unitPrice: 25,
    quantity: 1,
  };
  const availability = new Map([["9", 14]]);

  it("allows review when every field is valid", () => {
    expect(canPreviewCart([line], availability, 0)).toBe(true);
  });

  it("blocks review while a quantity field holds an invalid entry", () => {
    expect(canPreviewCart([line], availability, 1)).toBe(false);
  });

  it("blocks review when the cart exceeds the recorded stock", () => {
    expect(canPreviewCart([{ ...line, quantity: 15 }], availability, 0)).toBe(false);
  });
});

describe("the receipt stays a narrow document (TC-UX-02)", () => {
  it("constrains the receipt column on the read-only receipt page", () => {
    const text = source("src/app/reports/sales/[saleId]/receipt/page.tsx");
    expect(text).toContain('max-w-[420px]');
  });
});

describe("demo-view control no longer covers a form control", () => {
  it("reserves the control band only when the demo view is enabled", () => {
    const text = source("src/components/app-shell.tsx");
    expect(text).toContain("const demoView = isDemoViewEnabled();");
    expect(text).toContain('demoView ? "px-4 pb-20 lg:pb-4" : "px-4"');
  });
});
