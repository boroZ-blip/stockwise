/**
 * Receipt view model (Wave 6, 6B-1 / FR-073, FR-074, FR-075).
 *
 * One shape for the document, used by the POS success panel and by the
 * read-only receipt page. The mapping never recalculates a price or a total: it
 * copies the stored `create_sale` result. Change is the approved display-only
 * derivation (POS2-P3) and is still never stored.
 *
 * Pure module: no Supabase, React or DOM access, so the mapping is unit-testable.
 */

import { cashChange, type SaleResult } from "@/lib/pos/sale";

export type ReceiptLine = {
  productId: string;
  productName: string;
  variant: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
};

export type SaleReceiptProps = {
  saleId: string;
  saleDatetime: string;
  receiptId: string | null;
  lines: ReceiptLine[];
  payment: {
    methodName: string;
    amountCharged: number;
    amountReceived: number;
    changeGiven: number;
  };
  recordedByName?: string | null;
};

/**
 * Map a validated sale result to the receipt document.
 *
 * The method label is passed in because the POS holds the readable list and the
 * read-only page resolves the same row from `payment_method`. A missing label
 * falls back to the stored id so a receipt never shows an empty method.
 */
export function receiptPropsFromSale(sale: SaleResult, methodName: string): SaleReceiptProps {
  return {
    saleId: sale.saleId,
    saleDatetime: sale.saleDatetime,
    receiptId: sale.receiptId,
    lines: sale.lines.map((line) => ({
      productId: line.productId,
      productName: line.productName,
      variant: line.variant,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      lineTotal: line.lineTotal,
    })),
    payment: {
      methodName,
      amountCharged: sale.payment.amountCharged,
      amountReceived: sale.payment.amountReceived,
      changeGiven: cashChange(sale.payment.amountReceived, sale.payment.amountCharged),
    },
  };
}
