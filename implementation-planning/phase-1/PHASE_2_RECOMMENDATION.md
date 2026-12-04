# Stockwise — Phase 2 Recommendation

Phase 1 is a verified foundation, not a partial product. Phase 2 should build the
first business workflow on the write architecture Phase 1 deliberately left
closed, and should not start until a few business questions are answered.

---

## 1. Decisions needed before Phase 2 coding starts

| # | Question | Blocks | Recommendation |
| --- | --- | --- | --- |
| 1 | **Q-K: may one sale have more than one payment record?** | POS write function, `payment.sale_id` uniqueness | If yes, drop the UNIQUE constraint in a dedicated migration before writing the RPC, not after data exists |
| 2 | **P-2: which `payment_method_id` is authoritative — Sale's or Payment's?** | POS write function | Pick one as authoritative and derive the other; do not leave two unreconciled columns in a write path |
| 3 | **Q-L: which methods require provider / reference / account details?** | Payment form validation | Provide a per-method requiredness matrix; the DB keeps them nullable either way |
| 4 | **P-3: is change displayed only, or is a rounding rule required?** | Cash payment UI | Keep it derived (`amount_received - amount_charged`) unless a rounding rule is approved |
| 5 | **Q-A: do returned units go back to sellable stock, and how is a refund settled?** | Returns/refunds module | Answer before the return workflow; the schema currently has no stock link for returns |
| 6 | **Report access for Cashier / Inventory Staff** | Reports module, RLS | Confirm or keep Owner/Manager only |
| 7 | **Cashier visibility of other cashiers' sales** | Sale RLS policy | Phase 1 is deliberately narrow (own sales only); confirm the intended scope |
| 8 | **Q-E: Owner vs Manager differences** | Approval workflow | Both currently have identical permissions |
| 9 | **Q-M: chat soft vs hard delete** | Chat module | Decide the mechanism before adding a DELETE policy |
| 10 | **Q-N: persist AI sale proposals?** | AI-assisted sale | Phase 1 has no proposal table; provenance is designed to live in `audit_log.actor_context` |

## 2. Infrastructure tasks to close first (owner actions)

1. Authorise the Vercel GitHub App for `boroZ-blip/stockwise` so deployments run
   from GitHub rather than this machine.
2. Resolve the commit-author/team access mismatch so CLI deployments are not
   blocked.
3. Re-enable Vercel Deployment Protection for the project.
4. Decide whether the Supabase Auth site URL should point at a stable preview or
   custom domain before password reset is introduced.

## 3. Recommended Phase 2 sequence

**M1 — Write-architecture proof (smallest real slice).**
One `SECURITY DEFINER` function, e.g. `record_stock_movement(...)`, that inserts
the movement, adjusts `product.recorded_quantity`, and writes the `audit_log` row
in a **single transaction**. Grant execute to `authenticated`, keep direct table
writes closed, and add an integration test that proves rollback on failure.
This validates the pattern every later workflow will copy.

**M2 — Product and stock movement screens.**
Read/write UI for products (with the price-change authorization path) and for
received / damaged / missing movements, including the conditional received
fields. Server Actions call the M1 function; the UI never issues raw table writes.

**M3 — POS transaction.**
`record_sale(...)` implementing Sale + SaleLineItem + Payment + Receipt +
sale-type StockMovements + AuditLog atomically, with the stock check (BR-04) and
method requirement (BR-08). Only then expose the cart UI.

**M4 — Stock counting and adjustments.**
Count session → lines → difference → authorized adjustment with reason
(FR-033…FR-038, BR-11), reusing the M1 transaction pattern.

**M5 — Approvals, corrections, cancellations, returns/refunds.**
Once Q-A and the approval-queue questions are answered.

**M6 — Reports and audit viewer.**
Read-only aggregates; add RLS policies matching the confirmed report scope.

**M7 — AI chat and assisted sale.**
Chat tables already exist with owner-only RLS. Deletion mechanism (Q-M) and
proposal persistence (Q-N) must be settled first.

**M8 — Offline support.**
FR-099…FR-104 are V1 scope but conflict resolution is deliberately undefined;
do not start until the owner specifies the conflict rule.

## 4. Engineering guardrails to keep

- Every multi-table write is one database function; no client write sequences.
- RLS stays deny-by-default; new client policies are justified one by one.
- Requirement ids stay in comments so decisions remain traceable.
- `scripts/verify-phase1.mjs` becomes `verify-<phase>.mjs` and grows with each
  milestone; authorization regressions must fail the script.
- Migrations only, never dashboard DDL; regenerate Supabase types after each
  schema change and replace the hand-written `src/types/database.ts`.
- Keep the seeded test accounts fictional and password-free in the repository.

## 5. Suggested definition of done for Phase 2

Phase 2 is done when a Cashier can complete a sale from the deployed preview
against real product data, the sale, payment, receipt, stock movements and audit
entry are written in one transaction, an Inventory Staff account cannot alter a
price, an unauthorized account can read none of it, and every one of those
statements is demonstrated by a script or a recorded check — not by a build.
