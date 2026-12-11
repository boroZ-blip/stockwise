import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { describe, expect, it } from "vitest";

import { SaleReceipt } from "@/components/receipt/sale-receipt";
import { receiptPropsFromSale } from "@/lib/pos/receipt";
import type { SaleResult } from "@/lib/pos/sale";

/**
 * Wave 6, 6B-1 — receipt retrieval (FR-073, FR-074, FR-075).
 *
 * The document is built from stored rows only. These tests pin the mapping
 * (amounts copied, change derived and never stored), the Manila date, and the
 * fact that the read-only page cannot create a business record.
 */

const SALE: SaleResult = {
  saleId: "42",
  saleDatetime: "2026-12-10T16:30:00Z",
  paymentMethodId: 1,
  totalAmount: 26,
  lines: [
    {
      productId: "7",
      productName: "Vape Device X",
      variant: "Black",
      quantity: 2,
      unitPrice: 10,
      lineTotal: 20,
    },
    {
      productId: "8",
      productName: "Coil Pack",
      variant: "1.2 ohm",
      quantity: 1,
      unitPrice: 6,
      lineTotal: 6,
    },
  ],
  payment: {
    paymentId: "9",
    amountCharged: 26,
    amountReceived: 100,
    paymentDatetime: "2026-12-10T16:30:00Z",
  },
  receiptId: "9",
};

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("receiptPropsFromSale", () => {
  it("copies the stored amounts and line prices without recalculating", () => {
    const props = receiptPropsFromSale(SALE, "cash");
    expect(props.saleId).toBe("42");
    expect(props.receiptId).toBe("9");
    expect(props.payment).toEqual({
      methodName: "cash",
      amountCharged: 26,
      amountReceived: 100,
      changeGiven: 74,
    });
    expect(props.lines).toHaveLength(2);
    expect(props.lines[0].lineTotal).toBe(20);
  });

  it("keeps a null receipt id", () => {
    const props = receiptPropsFromSale({ ...SALE, receiptId: null }, "cash");
    expect(props.receiptId).toBeNull();
  });

  it("derives change for an exact payment as zero, never negative", () => {
    const props = receiptPropsFromSale(
      { ...SALE, payment: { ...SALE.payment, amountReceived: 26 } },
      "cash",
    );
    expect(props.payment.changeGiven).toBe(0);
  });
});

describe("the receipt document", () => {
  const html = renderToStaticMarkup(
    createElement(SaleReceipt, {
      ...receiptPropsFromSale(SALE, "cash"),
      recordedByName: "owner",
    }),
  );

  it("shows the sale, the receipt and the Manila date", () => {
    expect(html).toContain("Sale 42");
    expect(html).toContain("Receipt 9");
    expect(html).toContain("11 Dec 2026, 00:30");
  });

  it("shows every amount with the approved labels", () => {
    expect(html).toContain("Total charged");
    expect(html).toContain("Amount received");
    expect(html).toContain("Change due");
    expect(html).toContain("Payment method");
  });

  it("states that change is display only, and names the recorder", () => {
    expect(html).toContain("Change is shown for reference and is not stored.");
    expect(html).toContain("Recorded by owner.");
  });

  it("carries the print scope class", () => {
    expect(html).toContain("receipt-print");
  });
});

describe("receipt retrieval stays read-only", () => {
  const page = read("src/app/reports/sales/[saleId]/receipt/page.tsx");
  const document = read("src/components/receipt/sale-receipt.tsx");
  const detail = read("src/app/reports/sales/[saleId]/page.tsx");

  it("uses the business-time helper in the document", () => {
    expect(document).toContain("formatBusinessDateTime(saleDatetime)");
    expect(document).not.toContain(".slice(0, 10)");
  });

  it("never creates, updates or records anything", () => {
    for (const source of [page, document]) {
      expect(source).not.toContain(".insert(");
      expect(source).not.toContain(".update(");
      expect(source).not.toContain(".delete(");
      expect(source).not.toContain("create_sale");
      expect(source).not.toContain("service_role");
    }
  });

  it("stays behind the existing reports permission", () => {
    expect(page).toContain('can(account.role, "report.view")');
  });

  it("links from the sale detail screen", () => {
    expect(detail).toContain("/receipt`");
    expect(detail).toContain("View receipt");
  });
});
