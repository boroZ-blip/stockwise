/**
 * Daily closing summary (Wave 6, 6B-2 / FR-065, FR-084).
 *
 * The figures already exist in the range report; this module composes them for
 * one business day so the end-of-day task has its own screen.
 *
 * What the numbers mean — stated once, here and on the screen:
 *  - **Charged** is the sale total: what the customer was billed.
 *  - **Received** is what the cashier entered at checkout. It is not revenue, and
 *    for cash it can be higher than the total because the customer tendered more.
 *  - **Change given** is cash handed back. It is not a discount and it is not
 *    stored; it is derived from received minus charged (POS2-P3).
 *  - **Shortfall** is the recorded case where less was received than charged. It
 *    is reported as a data fact and never netted against change.
 *  - **No physical cash count exists in this system.** This module therefore
 *    cannot and does not reconcile a drawer.
 *
 * Pure module: no Supabase, React or DOM access.
 */

import {
  summarizePaymentChange,
  summarizeSales,
  type PaymentChange,
  type PaymentRow,
  type SaleRow,
} from "@/lib/reports/queries";

export type DailyClosing = {
  dayKey: string;
  transactionCount: number;
  charged: number;
  received: number;
  changeGiven: number;
  shortfall: number;
  methods: PaymentChange[];
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function summarizeMethods(changes: readonly PaymentChange[]): PaymentChange[] {
  return [...changes];
}

/**
 * Compose one business day.
 *
 * `sales` supplies the transaction count. `changes` supplies the money, because
 * the payment rows are what carry charged and received per method. Both come
 * from the same day window, so the method totals always add up to the day total.
 */
export function buildDailyClosing(args: {
  dayKey: string;
  sales: readonly SaleRow[];
  changes: readonly PaymentChange[];
}): DailyClosing {
  const summary = summarizeSales(args.sales);
  const methods = summarizeMethods(args.changes);

  const charged = round2(methods.reduce((total, method) => total + method.charged, 0));
  const received = round2(methods.reduce((total, method) => total + method.received, 0));
  const changeGiven = round2(methods.reduce((total, method) => total + method.changeGiven, 0));
  const shortfall = round2(methods.reduce((total, method) => total + method.shortfall, 0));

  return {
    dayKey: args.dayKey,
    transactionCount: summary.count,
    charged,
    received,
    changeGiven,
    shortfall,
    methods,
  };
}

/**
 * Build the per-method change rows from raw payment rows.
 *
 * Exported so the page and the tests use exactly one implementation of the
 * charged / received / change / shortfall rule.
 */
export function closingChanges(rows: readonly PaymentRow[]): PaymentChange[] {
  return summarizePaymentChange(rows);
}
