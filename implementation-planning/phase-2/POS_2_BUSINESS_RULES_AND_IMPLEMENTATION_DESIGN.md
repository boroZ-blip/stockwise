# POS-2 — Business Rules and Atomic Sale Transaction Design

**Status: APPROVED AND IMPLEMENTED LOCALLY (migrations not applied).** The owner has approved **Option A for all ten decisions** in the approval register (`POS_2_OWNER_APPROVAL_REGISTER.md`, IDs POS2-QK … POS2-DUPLINE). This document is the finalized design; implementation evidence is in `POS_2_IMPLEMENTATION_REPORT.md`. No migration was applied to Supabase, and no deployment occurred.
**Feasibility verdict: the atomic transaction is feasible with the current schema** (one `SECURITY DEFINER` function can write Sale + SaleLineItem + Payment + Receipt + StockMovement + quantity deduction + AuditLog in a single transaction), the §4 decisions are now **approved**, and the implementation exists locally. The M2 migration cutover (§11) must still land before any live use.

---

## 1. Executive summary

- POS-1 delivered a read-only picker + in-memory cart (`src/lib/pos/cart.ts`, `src/components/pos/*`). The sale-confirmation workflow (POS-2) does not exist: there is no `create_sale` function, no sale query module, no payment/receipt UI, and the sale/payment tables have **SELECT-only grants and no write policies** (`supabase/migrations/20261204130400_rls_policies.sql` L112–128, L216). Any client-side multi-insert sequence would violate the approved atomicity rule (M2 D-6) and must not be built.
- The schema **supports** the full transaction: `sale`, `sale_line_item`, `payment`, `payment_method`, `receipt`, `stock_movement.sale_id` (with the `stock_movement_sale_link` CHECK enforcing sale linkage), and an append-only `audit_log` all exist (`supabase/migrations/20261204130000_initial_schema.sql`). The guards migration already documents the intended shape: "The POS write path (Sale + SaleLineItem + Payment + Receipt + StockMovement + AuditLog) must be one transaction… Later phases implement it as a SECURITY DEFINER function" (`20261204130200_functions_and_guards.sql` L212+).
- **All ten decisions were owner-approved as Option A** (§4; register IDs POS2-QK … POS2-DUPLINE): one payment per sale; e-wallet fields optional/cash N/A; dual method refs with RPC equality; display-only change; signed deltas; `sale:<id>` audit ref; Cashier own-sales-only; DB-enforced idempotency + fingerprint; reject-stale-prices; merged duplicate lines. R-1/R-4 were verified and do **not** materially affect POS-2 (§4.8).
- The recommended shape follows the proven M2 pattern exactly: one `SECURITY DEFINER plpgsql` function, `auth.uid()` identity, active-account + fail-closed role checks, `FOR UPDATE` row locks in deterministic product order, server-side price capture and totals, full rollback on any failure, `EXECUTE` for `authenticated` only, and fixed-key JSON return (§6–§8).
- **Rollout order matters:** POS-2's migration must land *after* M2 Phase A/B (the audit payload columns POS-2's audit design reuses are added by Phase A, and POS-1's read RPCs must exist), and Phase C only after no deployed app version needs direct product access (§11). No rehearsal evidence exists in the repository for any of this; the disposable-database rehearsal in §11 is a prerequisite, not a formality.

## 2. Authoritative sources inspected

| # | Source | Used for |
|---|---|---|
| 1 | `Stockwise_Requirements_Definition_Report.pdf` (RDR V1.0, 36 pp.; text extracted to `/tmp`, outside repo) | §3.1.7 FR-048…059 (POS), §3.1.8 FR-060…065 (payment), §3.1.9 FR-066…072 (reversals), §3.1.10 FR-073…076 (receipts), §3.1.13 FR-093…098 (audit), §3.1.15 FR-110…113 (AI), §3.1.16 FR-099…104 (offline), BR-03/BR-04/BR-05/BR-08/BR-10 |
| 2 | M1 scope (M1 report + `src/lib/inventory/*`, `src/app/inventory/**`) | Read surface and role gates POS-1 reuses |
| 3 | M2 design (`M2_PRODUCT_MANAGEMENT_WRITE_DESIGN.md`, D-1…D-14 APPROVED) + `M2_1_*` + `M2_2_DESIGN_CORRECTION_REPORT.md` (read RPC contracts, R-1/R-4, row-lock/concurrency, cutover) + `M2_IMPLEMENTATION_REPORT.md` | Approved atomicity (D-6), audit payload model (D-5), audit ref format (D-12), no-quantity-write rule (D-8/D-13), hardening requirements (M2.1 §3.2, M2.2 §7), rollback prohibitions (M2.2 §5) |
| 4 | `ERD_Documentation.pdf` (rev. 2026-12-04) §§4.2, 4.10–4.17; unresolved register Q-B, Q-K, Q-L, P-1…P-4, G-24, G-26 | Payment (RA-1), Sale, SaleLineItem, Receipt, PaymentMethod, AuditLog; open items |
| 5 | `UML_DocumentationFinal.pdf` §4.3 `activity_sale_flow`, §4.2 class/REL notes, actor table | AI proposal → human review → ordinary POS path; provisional 1:1 payment; no change rule drawn (Q-B) |
| 6 | `POS_SALE_READINESS_ASSESSMENT.md` | Verified current state, §10 POS-1 definition |
| 7 | M3 readiness + implementation reports | U-1…U-5, B-M3-1…4; sensitive movement fields withheld |
| 8 | `POS_1_IMPLEMENTATION_REPORT.md` (this session's predecessor) | Implemented POS-1 files, tests, limitations |
| 9 | Migrations `20261204130000_initial_schema.sql` (L44–199, L299–311), `20261204130200_functions_and_guards.sql` (helpers, `can_read_sale`, triggers, sequencer comment), `20261204130400_rls_policies.sql` (sale/payment policies, grants), `20261204130600_reference_data.sql` (method seed), `20261204140000_grant_product_writes.sql`, `20261206090000_m2_product_management_phase_a.sql` (4 RPCs, audit columns L26–29, `FOR UPDATE` lock L305, grants L396–404), `20261206090100_m2_phase_c_revokes.sql` (not applied) | Every schema/policy/function fact below |
| 10 | `src/app/pos/page.tsx`, `src/components/pos/*`, `src/lib/pos/cart.ts`, `src/lib/inventory/queries.ts`, `src/lib/auth/roles.ts`, `src/lib/auth/session.ts`, `src/lib/supabase/server.ts` | POS-1 implementation and the read/gate patterns POS-2 would extend |

**Conflicts and staleness found (not silently resolved):**
1. **M2.2 §6 is stale:** it states POS "today is only a permission-gated shell with no implemented sale screen" — POS-1 has since implemented the picker/cart. Consequence: none for design; the Cashier read set it confirmed remains sufficient.
2. **RDR FR-054/055/056 numbering:** the RDR's Table 3.8 text extraction compresses the compute-total/accept-payment/deduct/warn rows; UML cross-references (`u_deduct` = FR-055, `u_warn` = FR-056/057) disambiguate. Consequence: cite FR-053 (compute), FR-055 (deduct), FR-056/057 (warn/block) with the UML as corroboration.
3. **Audit payload columns vs. migration order:** `audit_log.changed_fields/old_values/new_values` (D-5) are added by **M2 Phase A** (`20261206090000…` L26–29) and do not exist in the live database. POS-2's audit design (§9) reuses them, so POS-2's migration *must* follow Phase A — a hard ordering dependency, not a preference.
4. **P-2 redundancy** (see §4.3) is a live schema inconsistency by design (both columns NOT NULL, no equality rule) — the RPC must paper over it until the owner decides.

## 3. Current implementation and database state

**Application (verified):**
- POS-1: `src/app/pos/page.tsx` (server gate `sale.record`, `listProducts()` read, error/empty states), `src/components/pos/{pos-client,product-picker,cart-panel}.tsx`, `src/lib/pos/cart.ts`. In-memory cart; captured unit price at add; no write code anywhere. `tests/pos-cart.test.ts` + `tests/pos-routes.test.ts` (23 tests) and full suite 127/127.
- Read path: `src/lib/inventory/queries.ts` → `rpc("list_products")` / `rpc("get_product")` via cookie-bound client (`src/lib/supabase/server.ts`, publishable key only; service-role never reaches this code). **The M2 RPCs are not applied to the live database**, so the picker shows the honest error state live today.
- Roles: `src/lib/auth/roles.ts` — `sale.record` = Owner/Manager/Cashier; `tests/roles.test.ts` asserts Staff denial.

**Database (verified):**
- Catalog: `payment_method` (open set, seeded `cash`, `e-wallet` — `20261204130600_reference_data.sql` L17–18), `product`, `sale`, `sale_line_item`, `receipt`, `payment`, `stock_movement`, `audit_log` (+ `changed_fields`/`old_values`/`new_values` **only after M2 Phase A**).
- No `create_sale` (or any sale-writing) function exists. No trigger touches `product.recorded_quantity` (only three triggers exist: price guard, role guard, audit append-only — `20261204130200…` L137/179/204).
- Sale/payment/receipt/line-item tables: RLS **SELECT-only** (`sale_select_own_or_managed`, `sale_line_item_select_via_sale`, `receipt_select_via_sale`, `payment_select_via_sale` — `20261204130400…` L112–128); grants `select` only (L216); `anon` revoked everywhere (L202–203). Direct client writes are denied for every role.
- `can_read_sale(bigint)` (guards L61–77): Owner/Manager all sales; Cashier only `recorded_by = auth.uid()` + active account. **Provisional** (FR-017 scope unresolved; `roles.ts` `PERMISSION_NOTES`).
- `stock_movement_select_active_account`: SELECT for any active account (M3 history consumes it; sale movements will appear there once created).

## 4. Owner decision register

> *Every "Recommendation" below is a proposal. No option has been selected on the owner's behalf, and no option is treated as approved.*

### 4.1 Q-K — Multiple or split payments

- **Source:** ERD §4.10/§4.16 ("provisionally 1 : 1", REL-26, P-1); schema `payment.sale_id … UNIQUE` with comment "Multiple payments per sale are undecided (Q-K)" (`20261204130000…` L150–165). RDR FR-058/FR-060 require *the* payment method per transaction (singular) but do not address split tender.
- **Why it matters:** determines whether `create_sale` inserts one payment row or many, whether the UI needs a multi-payment builder, and how FR-064 payment-method summaries aggregate.
- **Options (schema-supported):**
  - **Option A — One payment per sale (status quo).** No migration. `create_sale` inserts exactly one `payment`. Partial payments and split tender cannot be recorded.
  - **Option B — Multiple payments per sale.** Migration required: drop the `UNIQUE` on `payment.sale_id` (replace with a plain FK or a unique `(sale_id, …)` if needed). `create_sale` accepts a payment array; FR-064 summaries sum by method across rows; the UI needs split-tender entry; change display becomes per-payment-row. Also relaxes the "one payment per sale" reading of REL-26 in ERD/UML.
- **Decision: APPROVED — Option A** (owner). It matches every approved source (FR-058, FR-060, REL-26 as drawn, the UNIQUE constraint), needs no migration, and leaves Option B available later via an additive migration. Risk accepted: a customer paying cash + e-wallet on one sale cannot be recorded in V1.
- **Migration/implementation impact:** A = none. B = one migration + RPC + UI + reporting changes.
- **Blocks POS-2?** **Yes, in the sense that the RPC's payment shape cannot be finalized without it** — but Option A is the schema status quo, so approving A unblocks immediately. Rejecting both (demanding B) blocks until the B migration is designed.

### 4.2 Q-L / P-4 — Payment details required by method

- **Source:** ERD §4.10 + §4.11 ("the exact requiredness of each by payment method remains an open business decision (Q-L, P-4) — none is universally mandatory and no per-method matrix is drawn"). Schema: `provider_name`, `reference_number`, `account_name`, `account_number` all nullable; `amount_charged`, `amount_received` nullable; `payment_datetime NOT NULL`.
- **Why it matters:** `create_sale` must validate *something* per method or accept arbitrary nulls; the UI must render the right fields; FR-065 closing summaries compare "actual cash and other payments received".
- **Field matrix (proposal — see §5 for the full table):**

| Field | Cash | E-wallet | Source support |
|---|---|---|---|
| `payment_method_id` | Required | Required | FR-060/BR-08 — **approved** |
| `amount_charged` | Required (= sale total) | Required (= sale total) | FR-058/RA-1; server-derived — **approved** |
| `amount_received` | Required (tendered) | Required (= charged; over-tender has no meaning) | RA-1 column exists; requiredness is **owner decision** |
| `payment_datetime` | Server `now()` | Server `now()` | FR-095 — **approved** |
| `provider_name` | Not applicable | Optional (never mandatory without owner rule) | Q-L open |
| `reference_number` | Not applicable | Optional | Q-L open |
| `account_name` | Not applicable | Optional | Q-L open |
| `account_number` | Not applicable | Optional | Q-L open |

- **Decision: APPROVED — Option A:** mark all four provider/account fields **Optional for e-wallet, Not applicable for cash**, and **never** hard-require them in the RPC or UI. This is the only option that cannot fabricate a business rule. If the owner later wants e.g. `reference_number` required for e-wallet, that becomes a one-line RPC validation change.
- **Blocks POS-2?** The payment-form validation section does; the transaction core (method + amounts) does not. Approving the matrix above unblocks everything in §6.

### 4.3 P-2 — Duplicate payment-method references

- **Source:** ERD §4.10/§4.16, P-2 ("Sale.payment_method_id is retained alongside Payment.payment_method_id and may be redundant — which is authoritative… is undecided; no rule guarantees they match"). Schema: both `NOT NULL`.
- **Options:**
  - **Option A — Keep both; RPC enforces equality (recommended).** `create_sale` writes the same validated `payment_method_id` to `sale` and `payment` inside the transaction. No migration; both NOT NULL constraints satisfied; no reader can see a mismatch from this write path. Pre-existing rows (none expected — no sale writes have ever occurred) would be unaffected.
  - **Option B — Drop one column via migration.** Cleaner long-term, but `sale.payment_method_id` is NOT NULL and referenced by REL-13; dropping it changes the ERD and any future report that reads it, and the retained column still needs the NOT NULL rule. Also destroys the "redundancy flag" the ERD deliberately preserved for the owner's later decision.
  - **Option C — Relax one column to NULL.** Adds a third state (which column is authoritative?) and weakens BR-08 enforcement; not recommended.
- **Decision: APPROVED — Option A.** It is the only option with zero schema risk and zero data-loss risk, and it keeps P-2 open for a later, deliberate decision.
- **Blocks POS-2?** No, if Option A is approved (it is the default-safe path). Option B blocks on a separate migration design.

### 4.4 P-3 — Cash change

- **Source:** ERD §4.10 ("the displayed change is a calculated UI value derived from Payment.amount_charged and amount_received… No change-calculation business rule has been formally approved (P-3)"); schema comment on `payment.amount_received` ("Cash change is a calculated UI value, not a column"). UML: "No change calculation or cash-change rule is drawn (Q-B)."
- **What is safe to display (approved):** `amount_received − amount_charged` as a *derived display value* in the receipt/result UI. Nothing is persisted.
- **What requires an owner decision:** any rule such as "reject when `amount_received < amount_charged`" (underpayment), "reject when change exceeds some amount", or cash-rounding. **No source supports rejecting underpayment** — FR-055/FR-058 say the sale is recorded once payment is accepted; there is no approved validation that tendered ≥ charged. POS-2 must therefore accept `amount_received < amount_charged` without inventing a rejection (the UI may show a negative change as a derived value; whether to warn is itself an owner choice).
- **Decision: APPROVED — Option A:** display-only derivation; no RPC validation on the relationship between the two amounts beyond numeric sanity (`amount_received ≥ 0`, both within `numeric(10,2)` range). If the owner wants underpayment rejection, approve it explicitly as a new business rule.
- **Blocks POS-2?** No for the transaction core. Only the receipt/result display copy depends on it.

### 4.5 M3 U-1 — Stock movement quantity sign convention

- **Source:** M3 readiness U-1 (verified there): "`stock_movement.quantity` is an integer without a sign constraint… FR-032 says 'update the recorded quantity' without a sign rule." Schema: `quantity integer NOT NULL`, no sign CHECK (`20261204130000…` L171+). Movement types: `received, damaged, missing, adjustment, sale`.
- **Why it matters:** `create_sale` must write a sale movement *and* deduct quantity atomically; the two must agree, or history and `recorded_quantity` diverge. The same rule will govern every future movement write (received/damaged/missing/adjustment) and the M3 history display (which today shows the stored value verbatim).
- **Options:**
  - **Option A — Signed delta (recommended).** `received` = **+n**; `sale`, `damaged`, `missing` = **−n**; `adjustment` = signed by direction of change (+ or −). Rule: `recorded_quantity_new = recorded_quantity_old + quantity`. One arithmetic rule for all types; SQL-summable (`SUM(quantity)` per product = net change); reversals (a return) are naturally a `received`/`adjustment` +n row. The sale RPC writes `quantity = −sold_qty` and deducts by the same signed value — one expression, no branching.
  - **Option B — Magnitude + type-implied direction.** `quantity` always ≥ 0; direction inferred from `movement_type` (received adds; sale/damaged/missing subtract; adjustment needs an extra direction indicator that **does not exist** in the schema). Adjustment becomes unrepresentable without a reason-string convention (inventing one = new rule), and every consumer must branch on type.
- **Decision: APPROVED — Option A (signed delta).** It is the only convention under which all five existing types — including sign-ambiguous `adjustment` — are representable without inventing fields or string conventions, and it makes the sale deduction a single signed update. **This is unapproved** and must be owner-approved before any movement write (sale or otherwise).
- **Migration impact:** none under either option (integer column already accepts negatives; no new CHECK is required, though a future CHECK enforcing the convention per type is possible and would need its own approval).
- **Blocks POS-2?** **Yes — hard blocker** for the movement + deduction steps. The rest of the transaction can be designed without it; the movement/deduction inserts cannot.

### 4.6 Sale audit reference format

- **Source:** `audit_log.action_ref` is free `text`, nullable (`20261204130000…` L299–311). The only approved format precedent is **D-12 APPROVED: `product:<product_id>`** ("stable, linkable, render name at read time"), with D-5 before/after payload columns (`changed_fields`, `old_values`, `new_values` — added by M2 Phase A) and D-9's free-text labels ("Product Created").
- **Decision: APPROVED — `action_ref = 'sale:' || sale_id`** (mirroring D-12's `<entity>:<id>` shape exactly), `action_type = 'Sale Recorded'` (mirroring D-9's label pattern), payload columns carrying the quantity before/after per line (D-5 pattern). ERD G-7 still states no number/format is sourced; the `sale_id` is an identity bigint with no human-friendly format (G-24), so the ref is a join key, not a customer-facing number.
- **Consequences:** consistent with the existing audit feed rendering; customer-facing transaction numbers (Q-B) remain a separate, unapproved idea and must not be conflated with `action_ref`.
- **Blocks POS-2?** No — the RPC can write the proposed format behind this approval; declining it only changes a string constant, after which a forward-fix migration changes it. But it should be approved alongside the RPC, not after.

### 4.7 Cashier sales visibility

- **Source:** RDR FR-017 ("staff may view only what their task requires", scope unnamed) + `can_read_sale` provisional narrow reading (own sales only), flagged unresolved in `src/lib/auth/roles.ts` `PERMISSION_NOTES` and the readiness assessment §7.
- **Options:**
  - **Option A — Own sales only (status quo).** No change. Cashier sees their `sale`/`sale_line_item`/`payment`/`receipt` rows via existing policies. Daily totals for a Cashier = their own sales only (FR-059/FR-082 reports, when built, must scope accordingly).
  - **Option B — All sales read.** Broaden `can_read_sale` for Cashier (policy/function change). Simplest reporting; widest disclosure — includes other cashiers' payment provider/account fields, which Option A keeps private.
  - **Option C — Restricted summary of others' sales.** New read RPC returning masked aggregates (counts/totals, no payment detail) for Cashier; requires a new migration + report design; best privacy/reporting balance, most work.
- **Decision: APPROVED — Option A** for POS-2 (it is the status quo, requires no broadening, and POS-2's receipts are still readable by the confirming Cashier since `recorded_by = auth.uid()`). Option C is the right long-term answer only if the owner wants Cashiers to see day totals they didn't ring.
- **Blocks POS-2?** No for the transaction itself (writes don't depend on read scope). It blocks the *receipt/history/reporting* surfaces built on top.

### 4.8 M2 owner decisions R-1 and R-4 — included only because they were asked; **do not materially affect POS-2**

- **Verified state:** M2.2 §6 lists R-1 and R-4 as "the only two narrow outstanding owner approvals… must not be silently treated as approved". R-1: may Staff stop receiving `cost`/`supplier`? R-4: may Staff retain `selling_price`? The M2 implementation followed the *proposal* inside the two read RPCs' `CASE` expressions (`M2_IMPLEMENTATION_REPORT.md` §R-1/R-4 note) — **not approved**.
- **Why they don't affect POS-2:** both concern **Inventory Staff** read projections. Staff holds no `sale.record` and cannot open `/pos` (`roles.ts`, `tests/roles.test.ts`), so neither decision changes any POS-2 input, output, or permission. Cashier's read set (which POS-2 needs: name, variant, brand, `selling_price`, `recorded_quantity`) was confirmed sufficient in M2.2 §6 and is unaffected by either outcome. M2.2 §6 also confirms: "the write path does not depend on them."
- **Action:** R-1/R-4 remain open owner approvals for the M2 read surface; they must be decided before the M2 read RPCs are treated as final, but they are **not POS-2 blockers**. This design does not assume either outcome.

### 4.9 NEW item — Sale idempotency (surfaced by this design; not in prior registers)

- **Source:** FR-104 ("shall not duplicate or omit" recorded sales/stock transactions — offline-sync scope, but the no-duplication principle) + RDR §3.1.16; **verified by grep: no idempotency mechanism exists anywhere** in the repo (no column, no client key, no dedupe logic). A network retry, a double-tap, or an offline-sync replay during POS-2 would create two authoritative sales.
- **Refinement (concurrency-safe design; register ID POS2-IDEM):** the original check-then-insert sketch is **not** concurrency-safe — two concurrent same-key requests can both observe "no sale" and both insert. The refined design requires **database-enforced uniqueness**: a nullable unique column `sale.client_reference text` (partial unique index `… WHERE client_reference IS NOT NULL`, so unrelated NULL keys can never collide) plus a companion `sale.request_fingerprint text` column holding a canonical request fingerprint (see §6.2 for its exact construction — client-derived fields only: normalized product IDs + quantities, payment method, tendered amount, normalized payment metadata, actor context; **no** server-derived prices or timestamps). The RPC: (1) looks up the key; if found, compares fingerprints — equal ⇒ return the original stored result, different ⇒ raise a conflict error (`40001`, M2 D-11 style) with **no writes**; (2) otherwise inserts inside a savepoint and catches `unique_violation` — on violation, re-reads the concurrent winner's committed row and returns it (identical payload) or raises the conflict error (different payload); (3) a rolled-back transaction leaves **no row, so the key is never reserved** — a retry simply creates the sale. The exact five-case analysis is in §6.2. A `pg_advisory_xact_lock` alternative was considered and rejected as the primary mechanism: it only serializes callers that take it, while the unique constraint is authoritative for every writer.
- **Options:**
  - **Option A — DB-enforced key + fingerprint (recommended).** Migration adds both columns + partial unique index. Satisfies FR-104 by construction.
  - **Option B — UI-only double-submit protection.** Disable the button while pending and accept network-retry duplication risk in writing. Violates the spirit of FR-104; stopgap only.
- **Decision: APPROVED — Option A.** Without it, POS-2 cannot honestly claim duplicate-safety.
- **Blocks POS-2?** **Yes** — the RPC contract (§6) is written around the key; the migration must be approved and included. This is a *new* approval item, not a pre-existing Q/P/U decision. **Register ID: POS2-IDEM.**

### 4.10 NEW item — `create_sale` input/return contract and stale-price behavior

- **Products/quantities:** the client submits `(product_id, quantity)` per line **plus, under stale-price Option A below, the reviewed unit price per line**. The RPC re-reads `selling_price` under row lock and uses the stored price for capture (ERD G-11/G-12 rule, already in the schema as `sale_line_item.unit_price`); the submitted price is a *review assertion*, never a charge instruction.
- **Stale-price behavior (refined; register ID POS2-PRICE). Mandatory principle:** the application must **never silently charge a total different from the amount the cashier explicitly reviewed and confirmed.** The earlier "charge the current price and return it" sketch is therefore **withdrawn** — it could charge more than reviewed. Three options are now designed (full analysis in §6.4):
  - **Option A — Reject stale prices (recommended).** The client submits each line's reviewed (captured) price; after locking, the RPC compares it with the stored `selling_price`. Any mismatch ⇒ raise `40001` "Price changed. Review and confirm again." with **zero writes** (the exception rolls the transaction back). The cart stays intact; the UI reloads current prices, shows the new total explicitly, and the cashier confirms again. Race-safe: the row lock makes price stable between the check and the insert (a concurrent price edit needs the same `FOR UPDATE` lock, `update_product` L305). No quote, no TTL, no new function, no schema change. Second confirmation: **yes**, explicitly, at the new total.
  - **Option B — Quote then confirm.** A first call validates stock and returns a current price quote without writing; the UI shows the new total; the cashier explicitly confirms; the final RPC **revalidates price and stock under lock before writing**. Quote can expire arbitrarily (any TTL is an invented rule); adds a second RPC surface; risk that a UI bug confirms an unseen amount. The final RPC's revalidation is mandatory, not optional.
  - **Option C — D-11 token per line.** Client submits each product's `updated_at` (the M2 concurrency token); the RPC rejects (`40001`) if *any* of the submitted tokens differs. Reuses D-11 exactly, but also rejects on irrelevant changes (e.g. a description edit), causing false stale rejects. Viable variant of A.
- **Decision: APPROVED — Option A.** It satisfies the mandatory principle with the least new surface and the strongest precedent (D-11). Under every option, a prior quote or client-side check is never authoritative — the final transaction always revalidates stock and price under lock.
- **Blocks POS-2?** The confirmation UX + RPC validation sections only. **Register ID: POS2-PRICE.**

### 4.11 NEW item — Duplicate product lines (G-22 / Q-G; refined)

- **Source (reinspected):** ERD §4.17 + §7.2 + Q-M: "whether one sale may reference the same variant on two lines (G-22/Q-G) — **no source addresses either**; no unique constraint drawn." The POS-1 cart *already merges* duplicate adds into one line (`src/lib/pos/cart.ts` `addToCart` updates the existing line), so the current app never submits duplicates — but that is an implementation choice, not an approved rule, and it must not be mistaken for one.
- **Consequences:** if lines are *distinct*, `sale_line_item` keeps as-submitted rows (distinct `line_id`s, receipt shows both, fingerprint preserves the raw line sequence); stock validation, deduction, and `stock_movement` records still aggregate **per product** (a movement is a product-level quantity change, REL-23 — one movement per product regardless). If *merged*, one line + one movement per product and the fingerprint uses the aggregated form.
- **Decision: APPROVED — Option A (merge)** for parity with POS-1 and simpler receipts/audit/fingerprint — but the ERD deliberately leaves G-22 open, so this needs explicit owner approval. **Register ID: POS2-DUPLINE.**
- **Blocks POS-2?** The line-insert and fingerprint-normalization sections only.

## 5. Payment field matrix (proposal — pending owner approval per §4.2)

| `payment` field | Cash | E-wallet | Enforcement |
|---|---|---|---|
| `payment_method_id` | Required | Required | RPC validates against `payment_method` (must exist; open set per FR-063) |
| `amount_charged` | Required, server = sale total | Required, server = sale total | **Server-derived; client value ignored** (FR-058, FR-053) |
| `amount_received` | Required, client-supplied tendered | Required, client-supplied | Numeric sanity only: `≥ 0`, `≤ 99999999.99` (mirrors M2 range validation). No ≥/≤ relationship rule (P-3) |
| `payment_datetime` | Server `now()` | Server `now()` | FR-095; client cannot supply |
| `provider_name` | Not applicable (stored NULL) | Optional | Q-L open; RPC normalizes empty → NULL (M2 pattern) |
| `reference_number` | Not applicable (stored NULL) | Optional | Q-L open |
| `account_name` | Not applicable (stored NULL) | Optional | Q-L open |
| `account_number` | Not applicable (stored NULL) | Optional | Q-L open |

Cash change display: `amount_received − amount_charged`, computed in the result UI only, never stored (§4.4). Sensitive-field handling note: `payment.account_number` etc. are readable by Owner/Manager and by the confirming Cashier (via `can_read_sale`); no additional masking exists in the schema — if the owner wants stronger masking, that is a new RLS/RPC decision (§4.7 Option C territory), not assumed here.

## 6. Atomic sale transaction design — `create_sale` (proposed, not created)

**Function shape (proposed):**
```sql
create or replace function public.create_sale(
  p_lines jsonb,                          -- [{product_id: bigint, quantity: int}, ...]
  p_payment_method_id bigint,
  p_amount_received numeric,              -- tendered; RPC validates range only
  p_provider_name text default null,      -- e-wallet optional fields (§5)
  p_reference_number text default null,
  p_account_name text default null,
  p_account_number text default null,
  p_actor_context text default 'human',   -- 'human' | 'ai_assisted' only (§9)
  p_client_reference text                 -- idempotency key (§4.9 Option A)
) returns jsonb                           -- fixed-key result object (§6.3)
language plpgsql
security definer
set search_path = pg_catalog
as $func$ … $func$;
```
**Why this shape:** prices, totals, datetimes, and the actor are never inputs — the M2 "server derives everything, client supplies only intent" pattern (D-6, M2.1 §3.2). Method + tendered amount are the only payment inputs; provider/account fields are optional metadata. `p_actor_context` is the *only* audit-related input and is allow-listed to the two CHECK values; there is **no** `user_id`, `recorded_by`, or actor parameter of any kind.

### 6.1 Step-by-step (all steps inside the single function transaction)

1. **Authenticate.** `v_actor := auth.uid()`; `NULL` → `42501` "Not signed in." (M2 pattern).
2. **Active account.** `not public.is_active_account()` → `42501`.
3. **Fail-closed role allow-list.** Current role (via `public.current_app_role()`) must be one of the four approved roles (M2.2 §2.4/§7 pattern); then `sale.record` allow-list = Owner/Manager/Cashier. Inventory Staff or unknown role → `42501` "Access denied."
4. **Validate the line set.** `p_lines` must be a non-empty JSON array; each entry must have an integer `product_id` and a positive-integer `quantity` (`22023` on any breach; mirrors M2 §3.4 validation style with length/range checks). Aggregate quantities **per product** before locking (the schema allows duplicate same-variant lines, G-22 — aggregation makes the stock check exact while inserts may still use one line per product).
5. **Idempotency (concurrency-safe; §4.9, §6.2).** Compute the request fingerprint (§6.2) from normalized client-derived fields. Look up `sale` by `client_reference`: if a row exists and its stored fingerprint equals the computed one, **return the original stored result** (§6.3 reconstruction) with no writes; if it exists with a **different** fingerprint, raise `40001` "This checkout key was already used with different details." with no writes. If no row exists, proceed — the insert in step 9 runs inside a savepoint that catches `unique_violation` (a concurrent same-key request won the race): re-read the winner's committed row, apply the same fingerprint comparison, and return-or-conflict exactly as above.
6. **Lock product rows in deterministic order.** `SELECT … FROM public.product WHERE product_id IN (…) ORDER BY product_id FOR UPDATE` (M2 Phase A L305 pattern). Ordering by `product_id` makes concurrent multi-line sales deadlock-free by construction. Any requested product not found → `P0002` "Product not found." (M2 pattern). Unsellable rows (e.g. `selling_price IS NULL`) are rejected here (`22023` "has no recorded price") — a sale must never record a line without a price.
7. **Recheck stock under lock (oversell prevention).** For each aggregated product: `quantity > recorded_quantity` → abort the whole transaction (`22023` "Insufficient stock for \<name\>."). Because the rows are locked, no concurrent sale can interleave between check and deduct (§8).
8. **Stale-price validation, then capture prices and compute totals server-side (§4.10 Option A, recommended).** Under the row lock, compare each locked `selling_price` with the client-submitted reviewed price for that line. Any mismatch ⇒ raise `40001` "Price changed. Review and confirm again." — the exception rolls back the whole transaction, **nothing is written**, and the cart stays intact for re-review. On match: `unit_price := locked.selling_price`; `line_total := unit_price × quantity`; `sale_total := Σ line_total` (FR-053). Because the rows are locked, no price edit can interleave between this check and the inserts below.
9. **Insert the sale.** `sale_datetime := clock_timestamp()` (FR-095), `recorded_by := v_actor`, `payment_method_id := p_payment_method_id` (validated to exist in `payment_method`), `total_amount := sale_total`, plus `client_reference`.
10. **Insert sale line items.** Line structure per POS2-DUPLINE (§4.11): if *merged*, one row per product; if *distinct*, one row per submitted line as submitted. Either way: `quantity`, captured `unit_price`, `line_total` (FR-058, G-11/G-12). Stock validation, deduction, and movements (steps 7/13/14) always aggregate **per product** regardless of this choice.
11. **Insert the payment.** One row (Q-K Option A): `amount_charged := sale_total` (server-derived), `amount_received := p_amount_received` (range-validated only), `payment_datetime := clock_timestamp()`, `payment_method_id` **equal to the sale's** (P-2 Option A equality), optional fields normalized per §5.
12. **Insert the receipt.** `sale_id`, `issued_datetime := clock_timestamp()` (FR-073/074; 1:1 via UNIQUE).
13. **Insert sale stock movements.** One `stock_movement` per aggregated product: `movement_type = 'sale'`, `sale_id` set (satisfies `stock_movement_sale_link`), `quantity := −sold_qty` **under U-1 Option A** (§4.5), `movement_datetime := clock_timestamp()`, `recorded_by := v_actor`, `reason`/`supplier`/`purchase_cost`/`reference_number` NULL (the `received`-details CHECK does not apply to `sale`).
14. **Deduct inventory.** `UPDATE public.product SET recorded_quantity = recorded_quantity − sold_qty` **per locked row** (the same signed value as step 13 — one expression, U-1 Option A), and advance `updated_at` with the M2 monotonic expression (`greatest(clock_timestamp(), stored + interval '1 microsecond')`, M2.2 §3) so POS sales participate in the same concurrency-token discipline as product edits. No direct-table path is used; Phase C's revokes do not affect the definer RPC.
15. **Insert the audit record.** `user_id := v_actor` (never client-supplied), `action_type := 'Sale Recorded'` (proposed, §4.6), `action_ref := 'sale:' || sale_id` (proposed, §4.6), `actor_context := p_actor_context` (allow-listed), `action_datetime := clock_timestamp()`, and the D-5 payload columns (`changed_fields`, `old_values`, `new_values`) carrying per-line quantity before/after (proposed; requires M2 Phase A to have landed — §2 conflict 3). Any audit INSERT failure aborts the transaction (D-6) — a sale without an audit row cannot exist.
16. **Return the completed result** (fixed-key JSON, §6.5). Returning inside the function is still atomic — the transaction commits when the function returns successfully.

**Atomicity guarantee:** a Postgres `plpgsql` function body executes in the caller's single transaction; any raised exception rolls back **all** steps above. There is no partial-success path (D-6). The app's only outcomes are "committed sale with all seven artifacts" or "nothing happened, here's a safe error."

### 6.2 Post-lock price-change note

  If a Manager edits a product price between the cashier's cart preview and confirmation, step 8 **rejects** the transaction (`40001`) instead of charging the new price (§6.4 Option A). The result payload (§6.5) includes the actual charged `unit_price` per line so the receipt always shows what was charged on *that* confirmed attempt. The D-11 `updated_at` token (Option C) remains available as an alternative stale detector.

### 6.2 Idempotency: fingerprint, uniqueness, and the five cases (refined)

**Schema (migration, §11):** `sale.client_reference text` + partial unique index `… ON public.sale (client_reference) WHERE client_reference IS NOT NULL`, and `sale.request_fingerprint text`. The RPC requires a non-NULL key on every call. Rows are never locked *by key* — uniqueness is enforced by the index, which is authoritative for every writer.

**Fingerprint (computed inside the RPC, not supplied by the client):** canonical JSON built from *normalized client-derived fields only*:
```jsonc
{ "lines": [ {"product_id": 7, "quantity": 2}, … ],   // sorted by product_id; aggregated iff POS2-DUPLINE = merged
  "payment_method_id": 1, "amount_received": 2200.00,
  "provider_name": null, "reference_number": null,
  "account_name": null, "account_number": null,
  "actor_context": "human" }
```
Prices, timestamps, sale ids, and receipt ids are **excluded** (server-derived; they differ legitimately between a failed attempt and its retry). Metadata is normalized first (trim; empty → NULL, M2 pattern) so `null` and `""` fingerprint identically. The fingerprint must be **stored** (`request_fingerprint`) or a later retry could not be compared — storing it needs the second column; there is no column-free way to compare payloads across transactions.

**Five cases:**
1. **Concurrent same key + identical payload:** one transaction wins the insert; the other blocks on the unique index, catches `unique_violation` in its savepoint, re-reads the winner's *committed* row, fingerprint matches ⇒ returns the winner's result. Guarantees: exactly one sale, one deduction, one audit row; both callers observe the same `sale_id`. A concurrent retry can never return an incomplete transaction because the winner's row is only visible after commit.
2. **Concurrent same key + different payload:** loser catches `unique_violation`, re-reads the winner, fingerprint differs ⇒ raises `40001`, writes nothing. A key can never silently cover two different payloads.
3. **Retry after commit, response lost:** lookup by key finds the committed sale, fingerprint equal ⇒ returns the original result (reconstructed per §6.3). No duplicate is created.
4. **Retry after rollback:** no row exists (rollback removes the key too), so the retry proceeds as a fresh attempt — **a failed transaction never reserves its key**. (Subtlety, documented: a same-key *different*-payload call after a rollback therefore creates a sale — safe, because no sale ever existed under that key; the guarantee is "one key, one sale" and "an *existing* key never covers a different payload".)
5. **New checkout attempt, new key:** normal path; its own row becomes the key's single owner.

**UI note:** a disabled Confirm button is *necessary but not sufficient* — the unique index is the guarantee; the button only reduces wasted work.

### 6.3 Duplicate lines: validation vs. storage (refined; POS2-DUPLINE)

**Stock validation always aggregates per product:** after step 4's per-line validation, sum quantities `GROUP BY product_id` and compare each sum with the locked `recorded_quantity` (step 7). This makes the oversell check exact under *both* owner options — distinct lines can never smuggle extra units past a per-line check.
**Storage follows the owner decision:** *merged* ⇒ one `sale_line_item` per product (matches POS-1 cart behavior); *distinct* ⇒ insert as submitted, preserving distinct `line_id`s. **Movements and deduction always aggregate per product** (one `stock_movement` per product, REL-23 is product-level) in both cases. **Receipt** renders the stored lines as-is. **Audit payload** reports per-product quantities (§9). **Fingerprint** uses the aggregated form if merged, else the sorted raw line sequence (stable sort by `product_id`, ties keep submitted order). **Safest boundary until decided:** implement validation/deduction/movement/audit per-product-aggregated and confine the *only* variable behavior to the line-insert + fingerprint-normalization steps, so approving either option changes two localized places.

### 6.4 Stale-price handling: Options A / B / C compared (refined; POS2-PRICE)

| | A — Reject stale (recommended) | B — Quote then confirm | C — D-11 token per line |
|---|---|---|---|
| Mechanism | Client submits reviewed price per line; RPC compares under lock; mismatch ⇒ `40001`, zero writes | First call returns a price quote (no writes); UI shows new total; cashier explicitly confirms; final RPC revalidates price + stock | Client submits each product's `updated_at`; RPC rejects (`40001`) on *any* product change |
| Race conditions | Safe: row lock serializes price edits vs. check+insert | Quote can be stale immediately; final RPC **must** revalidate (mandatory) or the drift is silent | Safe: token comparison under the same lock; but false rejects on irrelevant changes (name/brand edits) |
| Quote expiry | N/A (no quote) | Any TTL is an invented rule; owner must set one | N/A |
| Second confirmation | **Yes**, at the new total (explicit) | **Yes** (the point of the design) | **Yes**, after reload |
| New function / schema | None (parameters only) | New quote read path (or per-line `get_product` calls) | None (token already exists post-Phase-A) |
| Cashier sees authoritative amount | Re-review screen after refresh; receipt shows charged total | Quote screen + receipt | Re-review screen after reload |

**Mandatory principle (all options):** the application never silently charges a total different from the explicitly reviewed one, and the final transaction always revalidates stock **and** price under lock — a quote or client-side check is never authoritative. **Recommendation (proposal): Option A** (C acceptable). Option B is the only option needing a new RPC surface; it is included for completeness and because a future multi-step checkout might prefer it.

### 6.5 Return contract (proposed, fixed keys — M2 read-RPC style)

```jsonc
{
  "sale_id": 123,
  "sale_datetime": "2026-12-06T…Z",
  "recorded_by": "<uuid>",
  "payment_method_id": 1,
  "total_amount": 2125.00,
  "lines": [ { "product_id": 7, "product_name": "…", "variant": "…",
               "quantity": 2, "unit_price": 1250.00, "line_total": 2500.00 } ],
  "payment": { "payment_id": 55, "amount_charged": 2125.00,
               "amount_received": 2200.00, "payment_datetime": "…" },
  "receipt_id": 9,
  "movement_ids": [101, 102]
}
```
The app treats this payload as untrusted and validates it fail-closed (the `parseProductRpcPayload` pattern in `src/lib/inventory/model.ts`) before rendering the receipt. Errors are the safe M2-style messages (§7), never raw SQL.

## 7. Database security and authorization design

| Requirement | Design |
|---|---|
| `SECURITY DEFINER` + `SET search_path = pg_catalog` + fully qualified `public.*` names | Mirrors M2 Phase A (`create_product` L145+, `update_product` L242+) and guards helpers |
| Identity | `auth.uid()` only; no actor/user parameter exists, so "no client-controlled audit actor" holds by construction |
| Active account | `public.is_active_account()` gate (M2 pattern) |
| Role allow-list | Fail-closed four-role list (M2.2 §7), then `sale.record` = Owner/Manager/Cashier; Staff → `42501` |
| Input validation | All product IDs/quantities/method/amounts validated in-function (`22023`); lengths and numeric ranges mirror M2 (`> 99999999.99` rejected) |
| Monetary totals | Server-computed from locked rows only |
| Grants | `revoke all on function public.create_sale(…) from public; grant execute … to authenticated;` (M2 Phase A L396–404 pattern). Authorization is enforced **inside** the function, never by the grant alone |
| Audit append-only | Existing `audit_log_append_only` trigger; `audit_log` keeps SELECT-only grants; the definer function is the only write path (M2.2 §5) |
| No service-role | The app calls the RPC with the cookie-bound publishable-key client (`src/lib/supabase/server.ts`); nothing new is introduced |
| Error codes (proposed mapping, M2-consistent) | `42501` unauthenticated/forbidden · `22023` validation (bad lines, bad amounts, no price, insufficient stock) · `P0002` product not found · `40001` stale-price rejection *only if* §4.10(b) is chosen · any other error surfaces to the app as a generic failure (never raw SQL text) |
| Audit payload | Generated inside the transaction from locked rows (D-5 pattern); client supplies no audit fields |

## 8. Inventory concurrency and oversell protection

- **Mechanism:** `SELECT … FOR UPDATE` on all involved `product` rows (step 6), recheck (step 7), deduct (step 14) — all inside one transaction. Two concurrent sales for the same product serialize on the row lock: the second waits, then re-reads the *reduced* quantity and either succeeds with the remainder or fails with insufficient stock. Oversell is therefore impossible, not merely warned about (FR-057/BR-04 enforced at the database boundary, unlike today's behavioral-only state).
- **Deadlock safety:** locks are taken in ascending `product_id` order regardless of line order in the request, so two multi-line sales cannot hold-and-wait in opposite orders.
- **Interaction with M2 edits:** `update_product` also locks the row `FOR UPDATE` and advances `updated_at`; a sale and an edit on the same product serialize on the same lock. The sale's step 14 advances `updated_at` monotonically so a subsequent edit carrying the old token correctly fails with `40001` (D-11) instead of silently overwriting the sale's quantity change.
- **Scope of the guarantee:** the guarantee covers sales made through `create_sale`. Other movement types (received/damaged/missing/adjustment) have no write function yet (M3 B-M3-2) and must obey the same lock-then-check-then-write discipline when designed — they are out of POS-2 scope but the U-1 convention (§4.5) is shared.
- **`recorded_quantity` protection:** after M2 Phase C, direct `UPDATE product` is revoked, so `create_sale` becomes the *only* path that changes quantity for sales; the M2 "no quantity parameter" rule (D-8) is untouched because the RPC deducts server-side and accepts no quantity target.
- **`updated_at` consistency (verified).** `product.updated_at` is added by **M2 Phase A** (`…phase_a.sql` L18, `NOT NULL DEFAULT now()`); `create_product` relies on the default; `update_product` advances it with the monotonic `greatest(clock_timestamp(), stored + 1 microsecond)` expression (L372) and its **no-op policy** (M2.2 §5: identical values ⇒ no UPDATE, **no `updated_at` advance**, no audit row) and explicitly pins `recorded_quantity = v_old.recorded_quantity` (L375). **No timestamp trigger exists** (only three triggers: price guard, role guard, audit append-only). Advancing `updated_at` on a sale deduction is therefore *consistent* with D-11: the token means "the product row last changed by any write path", and quantity **is** a product change (D-11's stated purpose: "cheap last changed"). **Interaction:** a cashier's sale advances the token, so a concurrent `update_product` edit carrying the older token correctly fails with `40001` and the editor reloads, seeing the new quantity — the deduction cannot be silently overwritten. A sale always changes quantity (qty ≥ 1), so it always advances the token; there is no conflict with the no-op policy. **Recommendation:** future movement-write functions (received/damaged/missing/adjustment) must follow the same convention (advance `updated_at` monotonically on any quantity change) so the token stays a single coherent "last changed" signal — documented here so a later milestone does not invent a second timestamp policy. No new timestamp policy is introduced by POS-2; the M2 convention is reused as-is.

## 9. Audit and AI-assisted sale design

- **Audit row (per sale):** `user_id = auth.uid()` (confirming human), `action_type = 'Sale Recorded'` (proposed), `action_ref = 'sale:' || sale_id` (proposed), `actor_context` from the validated `p_actor_context` parameter, `action_datetime = clock_timestamp()`. Written inside the transaction (D-6): audit failure ⇒ sale rollback.
- **Precise payload design (refined; reuses the D-5 columns, no schema change).** The M2 payload convention is: `changed_fields text[]` (names of changed aspects), `old_values jsonb`, `new_values jsonb`; creation events use `old_values = {}` (M2 `create_product`, Phase A L224). A sale is a creation event, so the payload follows that convention exactly:

```jsonc
changed_fields = ['sale', 'lines', 'payment', 'receipt', 'stock_movements', 'recorded_quantity']
old_values = {}   // creation event, like 'Product Created'
new_values = {
  "sale_id": 123,
  "total_amount": 2125.00,
  "payment_method_id": 1,
  "lines": [ {"product_id": 7, "quantity": 2, "unit_price": 1250.00, "line_total": 2500.00} ],
  "payment": { "payment_id": 55, "amount_charged": 2125.00, "amount_received": 2200.00,
               "payment_datetime": "2026-12-06T…Z", "provider_name": null,
               "reference_number": null },
  "receipt_id": 9,
  "stock_movements": [ {"movement_id": 101, "product_id": 7,
                        "quantity": -2,                  // signed, U-1 Option A
                        "quantity_before": 12, "quantity_after": 10} ],
  "recorded_by": "<uuid>",
  "actor_context": "human"
}
```
  Design choices, with reasons: **sale-level structured combination** (a single object with named sections, *not* one audit row per line — one event per sale matches one-row-per-transaction and keeps the feed readable); `quantity_before`/`quantity_after` per product come from the locked rows, so the deduction is evidenced, not just asserted; **sensitive payment details are minimized** — `account_name`/`account_number` are *excluded entirely* (not needed for traceability, and the audit table is Owner/Manager-readable, so excluding them limits exposure — if the owner later wants them, that is a separate decision); `provider_name`/`reference_number` are included because e-wallet reconciliation (FR-065) needs the trace reference. **Compatibility:** no change to the append-only trigger, no change to grants/policies; the columns are nullable and already approved (D-5) — **provided M2 Phase A has landed** (§2 conflict 3, §11 step 3). **Trade-off if the owner declines payload reuse:** a minimal audit row (labels + ref only, no payload) keeps POS-2 shippable but loses the per-product before/after evidence that makes the trail reviewable (the exact reason D-5 was approved for products) — recorded here so the trade-off is explicit, not hidden. No other alternative is proposed: a separate sale-audit table would be a new schema entity with no approved source.
- **AI-assisted path (no second write mechanism):** an AI proposal is transient and non-persisted (UML `activity_sale_flow`, AI-01…03); the human reviews it in the UI and confirms through the *same* `create_sale` call with `p_actor_context = 'ai_assisted'`. The identity check (steps 1–3) still runs against the confirming human's `auth.uid()` and role. **No AI account, no AI role, no AI identity parameter exists or is proposed.** FR-113 and BR-10 are satisfied by construction: AI output can only become a sale by passing through the human-gated RPC, and the audit row attributes it as `ai_assisted` + the human's `user_id` (FR-093/FR-096/BR-13).
- **Future AI UI (out of POS-2 scope):** a proposal screen may pre-fill the POS-1 cart; confirmation always re-enters the ordinary path (UML: "u_ai_sale includes u_pos, so an AI proposal always re-enters the ordinary point-of-sale flow").

## 10. POS application integration design (proposed — not implemented)

**Reuse (unchanged):** `src/lib/auth/roles.ts` (`sale.record` gate), `src/lib/auth/session.ts` (`requireAccount`), `src/lib/supabase/server.ts` (cookie-bound client), `src/lib/inventory/queries.ts` (`listProducts` for the picker), `src/lib/inventory/model.ts` (`formatPeso`, `formatQuantity`, fail-closed payload parsing pattern), `src/lib/pos/cart.ts` (all cart math), `src/components/pos/{pos-client,product-picker,cart-panel}.tsx` (picker + cart UI), `AppShell`/`AccessRestricted` shell.

**New / modified:**
| File | Change (proposed) |
|---|---|
| `src/lib/pos/sale.ts` (new) | `completeSale(input)` server helper: calls `rpc("create_sale")` with the cookie client, validates the fixed-key result fail-closed, maps error codes to safe messages |
| `src/app/pos/actions.ts` (new) | Server action `confirmSale`: re-verifies `requireAccount` + `can(…, "sale.record")` server-side (never trusts the client gate), calls `completeSale`, returns a discriminated result. No direct table writes |
| `src/components/pos/pos-client.tsx` (modify) | Add review/payment state: cart review summary, payment-method picker (read from `payment_method` via the existing RLS SELECT grant — `payment_method_select_active_account` — or a future read RPC if the owner prefers RPC-only read consistency), `amount_received` entry, derived change display (`received − charged`, display-only), Confirm control |
| `src/components/pos/cart-panel.tsx` (modify) | Review mode + stale-stock/price messaging hooks |
| `src/components/pos/receipt-view.tsx` (new) | Renders the returned transaction (lines, totals, payment summary, receipt id) from the RPC payload — the FR-073/074 digital receipt surface |
| `src/lib/pos/cart.ts` (minor) | Add a `toSaleLines` mapper (cart lines → `p_lines` JSON) and cart-clearing helper; keep existing pure functions |
| `tests/pos-*.test.ts` (extend) | §12 |

**Behavioral design:**
- **Review:** shows lines, captured prices, total, payment entry. The persistent "Preview only" notice is replaced by the review area *only* in POS-2; until then it stays.
- **Final stock validation:** the client re-runs the POS-1 check against the loaded quantities, but the **RPC is authoritative** — a UI pass never implies a guaranteed sale (copy must say so, as POS-1 already does).
- **Loading / duplicate submission:** Confirm is disabled while pending (`useTransition` + local pending flag); each checkout attempt generates one `p_client_reference` UUID; a retry after a network failure reuses the *same* key (safe under §4.9 Option A) — a new cart session generates a new key.
- **Success:** render `receipt-view` from the RPC payload; **clear the cart only now**; reload the product list (quantities changed).
- **Failure:** keep the cart intact, show the mapped safe error (e.g. "Insufficient stock for X — cart preserved"), reload availability, and let the cashier adjust. **A failure never renders the receipt or any success copy** — success rendering is gated strictly on a validated RPC ok-result.
- **Stale stock/price:** handled by the RPC (lock + recheck + capture); the UI surfaces the returned actual prices and any "price changed since preview" difference (§4.10) instead of discarding the sale.

## 11. Migration and rollout sequence (proposed)

No migration exists for POS-2 yet; this sequence must be followed in order. **No rehearsal evidence exists in the repository** (M2 report: disposable-DB rehearsal unavailable) — step 2 is mandatory, not optional.

1. **Owner approves §4 decisions** (Q-K, Q-L/P-4, P-2, P-3 display rule, U-1, audit ref, Cashier visibility, idempotency §4.9, stale-price §4.10). Record approvals in the decision register; update ERD/UML cross-references (G-7/G-24) for the audit ref.
2. **Disposable-database rehearsal of M2 A→B→C** (M2.2 §4): apply Phase A, verify the 4-role read/write RPC matrix, simulate the Phase B app against it, apply Phase C, verify the post-C denial matrix, and rehearse forward-fix rollback at each boundary. *Prerequisite for everything below.*
3. **Apply M2 Phase A to the target project** (owner authorization + the exact `supabase db push` commands in `M2_IMPLEMENTATION_REPORT.md` §8; `--dry-run` first). Verify `list_products`/`get_product`/`create_product`/`update_product` exist and behave per the M2.2 contracts.
4. **Deploy Phase B (app) and verify:** POS-1 picker loads live; M1/M2 screens still green; MD: this step needs no app change (the app is already RPC-based) — it is a *verification* deploy.
5. **Apply M2 Phase C** only after confirming no deployed app version (including Preview) touches `product` directly. Re-verify the denial matrix (`SELECT *` / `cost` / `low_stock_level` / `supplier` / `selling_price` per role → `42501` for direct reads).
6. **Design + rehearse the POS-2 migration** on the disposable database: `create_sale` + `sale.client_reference` / `sale.request_fingerprint` + partial unique index (POS2-IDEM Option A) with grants/revokes modeled on M2 Phase A L396–404. Rehearse: valid cash sale, valid e-wallet sale, multi-line, insufficient stock rollback, concurrent-sale contention (two sessions, same stock), audit-write failure rollback (sabotage the audit insert and confirm no sale survives), idempotent retry (same key ⇒ one sale; same key different payload ⇒ conflict; rolled-back attempt leaves the key free), stale-price rejection with zero writes, Staff/anonymous/inactive denial.
7. **Implement the POS-2 app changes** (§10) against the rehearsal database (local Wrangler/Supabase preview with the migration applied — never Production).
8. **Preview verification:** deploy to Vercel **Preview** only; verify the 4-role matrix (Owner/Manager/Cashier can complete a sale; Staff cannot open POS), POS-1 regression (picker/cart unchanged), receipt rendering, failure-preserves-cart, success-clears-cart, and the audit trail (Owner/Manager `audit_log` read).
9. **Production deployment + migration push** only after a *separate explicit owner authorization* covering both the migration push and the production deploy, per the standing boundary ("Do not use a production deployment as a test"). Rollback for the sale migration is a forward fix (drop/replace the function), never a restore of broad table writes (M2.2 §5 prohibitions).

**POS-2 migration content (proposed, not created):** `create_sale` function (§6), `revoke … from public` + `grant execute … to authenticated`, `sale.client_reference text` + `sale.request_fingerprint text` + partial unique index (§4.9, §6.2 — required if POS2-IDEM Option A is approved), `COMMENT ON FUNCTION` documenting the contract. **No policy, grant-table, trigger, or existing-table change** is proposed (except the two additive idempotency columns). The migration depends on M2 Phase A (audit payload columns) and must not precede it.

## 12. Comprehensive testing strategy (proposed)

| Layer | Tests (exact cases) |
|---|---|
| **Unit** (Vitest, no DB) | Cart mapper (`toSaleLines`); error-code → message mapping; result-payload validation (accept valid fixed-key JSON, reject missing keys/wrong types, reject extra-key confusion per M2 parser pattern); change display derivation; pending/double-submit state machine |
| **Database integration** (disposable DB only) | Owner/Manager/Cashier succeed; Inventory Staff → `42501`; anonymous → `42501`; deactivated account → `42501`; valid cash sale (all 7 artifacts present: sale, lines, payment, receipt, movement(s), deduction, audit); valid e-wallet sale (optional fields stored, cash N/A fields NULL); multi-product sale; duplicate product lines handled per POS2-DUPLINE (merged or distinct lines, one movement per product); missing product → `P0002` with full rollback (row counts unchanged); zero/negative/fractional/oversized quantities → `22023` rollback; `selling_price IS NULL` product → rollback; insufficient stock → rollback with **no** partial rows; payment validation per §5 matrix; audit attribution (`user_id = auth.uid()`, `actor_context` both values); AI-assisted attribution (same, `ai_assisted`); receipt 1:1 created; movement row shape under U-1; quantity deducted exactly; audit-write failure (sabotage) ⇒ full rollback; idempotent retry (same `client_reference` ⇒ single sale, single deduction, single audit row; same key different payload ⇒ `40001` with no writes; concurrent same-key ⇒ one winner); unknown `payment_method_id` rejected; stale price ⇒ `40001` with zero writes and cart preserved (POS2-PRICE Option A); client-submitted price treated as a review assertion only; client-supplied datetimes/actor impossible (no such parameters) |
| **Concurrency** (disposable DB, two sessions) | Two sales racing for the last units of one product: exactly one succeeds, quantities never negative, movements sum to the recorded deduction; multi-line vs multi-line in opposite line order: no deadlock; sale vs `update_product` edit on same product serializes correctly (edit gets `40001` or sale re-reads new price — assert one of the two documented outcomes, not both) |
| **Browser / Preview** | Full POS-2 flow on Preview: picker → cart → review → payment → confirm → receipt; failure preserves cart with safe error; success clears cart and refreshes quantities; double-click Confirm sends one transaction; 4-role matrix incl. Staff restriction; POS-1 regression (picker/search/empty/error states); receipt values match RPC payload; no sale control visible before POS-2 deploy |

No test in any layer may run against Production. Existing suites (`npm test` 127 tests) must keep passing after POS-2 lands.

## 13. Recommended implementation order

1. **Owner decision session** on §4 (+ §4.9/§4.10 new items). Record in this register.
2. **M2 cutover** per §11 steps 2–5 (rehearsal → Phase A → verify → Phase B → Phase C). This also unblocks POS-1 live reads.
3. **POS-2 migration design finalization** (write the SQL from §6–§7 with approved decisions) + disposable-DB rehearsal (§11 step 6).
4. **POS-2 app implementation** (§10) against rehearsal; unit + integration + concurrency tests (§12).
5. **Preview verification** (§11 step 8), then **Production only with separate explicit authorization** (§11 step 9).
6. **Deferred, not in POS-2:** split payments (Q-K Option B), payment-detail masking (Q-L follow-up), reversals/corrections (FR-066…072 — need their own authorization design, FR-072 still in Clarification status), offline queue (FR-099…104 — needs the idempotency key from §4.9 to be safe, plus sync design), AI proposal UI (FR-110…113 surface; the RPC already supports its attribution), reports/closing summaries (FR-064/065/079/082…084 — read-side work enabled by §4.7).

## 14. Explicit unresolved decisions and blockers

| # | Item | Status | Blocks |
|---|---|---|---|
| 1 | Q-K split payments | **Approved: Option A (1:1)** | — (implemented) |
| 2 | Q-L/P-4 payment field requiredness | **Approved: Option A** (matrix §5) | — (implemented) |
| 3 | P-2 duplicate method refs | Unresolved; Option A (RPC equality) recommended | None if A approved |
| 4 | P-3 cash-change rule | Display-only approved; any validation rule unresolved | Receipt copy only |
| 5 | M3 U-1 sign convention | Unresolved; signed-delta recommended | **Hard blocker** — movement + deduction steps |
| 6 | Sale audit ref format | Unsourced (G-7); `sale:<id>` proposed | Audit row constant (non-blocking) |
| 7 | Cashier sales visibility | Provisional own-only; unresolved | Receipt/history/reporting surfaces |
| 8 | R-1 / R-4 | Still open (M2.2 §6); verified **not** POS-2 blockers | M2 read surface only |
| 9 | Sale idempotency (§4.9, NEW) | DB-enforced key + fingerprint design in §6.2; register POS2-IDEM | **Blocker** — duplicate-safe sale |
| 10 | Stale-price policy (§4.10, NEW) | Reject-stale (Option A) recommended; mandatory principle: never silently charge an unreviewed total | Confirmation UX + RPC validation |
| 10a | Duplicate product lines (§4.11, NEW — G-22) | Merge recommended; ERD leaves it open; register POS2-DUPLINE | Line insert + fingerprint sections |
| 11 | M2 migrations unapplied + no rehearsal evidence | Verified state (§3) | **Blocker** — rollout order (§11) |
| 12 | Q-B unmodelled Figma fields | Unresolved (no mapping approved) | Receipt detail design (deferred) |
| 13 | FR-072 return-quantity rule | Clarification status in RDR | Reversals (out of POS-2 scope) |

## 15. Facts versus recommendations

**Verified facts (inspected, cited):** sale/payment/receipt/movement/audit schema and constraints (§2–3); SELECT-only RLS + grants on sale tables; no sale-writing function, trigger, or deduction path exists; `can_read_sale` provisional semantics; `payment_method` seed (`cash`, `e-wallet`); M2 D-1…D-14 APPROVED incl. D-6 atomicity, D-5 audit payload, D-8/D-13 no-quantity-write, D-11 concurrency, D-12 `product:<id>` ref; Phase A adds audit columns, `updated_at` (default `now()`), and 4 RPCs with `FOR UPDATE` locking and the monotonic/no-op `updated_at` policy; ERD G-22 duplicate-line question genuinely open ("no source addresses either"); R-1/R-4 still open and Staff-scoped (not POS-2 decisions); no idempotency mechanism anywhere; POS-1 implementation and its 127-test baseline.
**Refinements in this revision:** concurrency-safe idempotency with DB-enforced uniqueness + stored fingerprint and the five-case analysis (§6.2); duplicate-line consequences with per-product aggregation boundaries (§6.3); stale-price Options A/B/C with the mandatory never-silently-charge principle (§6.4); precise sale audit payload (§9); `updated_at` consistency verification against D-11 (§8); owner decision IDs cross-referenced to the new `POS_2_OWNER_APPROVAL_REGISTER.md`. All remain **proposed, not approved**.
**Recommendations (proposals, not approved):** every §4 option recommendation, the §5 matrix, the full §6 `create_sale` contract (including `p_client_reference`, `p_actor_context`, return shape, and error mapping), the §7 grant/security table, the §10 app changes, the §11 rollout order, and the §12 test list. None of these is implemented, and none should be treated as an approved decision until the owner signs §4.

## 16. Project preservation confirmation

- **Branch/HEAD recorded before inspection:** `phase-1.5-final-review` / `c3b0f33` — verified unchanged after writing this document (see verification below).
- **Working tree:** 32 entries before inspection; the only addition is this document (`implementation-planning/phase-2/POS_2_BUSINESS_RULES_AND_IMPLEMENTATION_DESIGN.md`), inside the already-untracked `implementation-planning/phase-2/` directory. No source, test, migration, report, screenshot, or PDF was modified.
- **Not done:** no code, migration, policy, grant, trigger, function, environment, credential, or deployment change; no database record written; no staging, commit, push, reset, or discard. PDF text extraction was written to `/tmp` (outside the repo). `git diff --check` run after writing (result below).

**STOP.** Design complete for owner review. POS-2 implementation was not started.
