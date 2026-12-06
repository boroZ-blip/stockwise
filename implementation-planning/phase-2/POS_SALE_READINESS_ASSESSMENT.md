# POS / Sale Transaction — Readiness Assessment

**Status: READ-ONLY ASSESSMENT.** No source code, migration, database record, policy, configuration, or deployment was changed. Verified facts are separated from recommendations in §10–11.

**Recommendation preview:** the complete sale-confirmation workflow is **Blocked** today — there is no atomic write path (no `SECURITY DEFINER` sale RPC, no deduction trigger) and payment rules are unresolved. The recommended next milestone (§10) is a **read-only POS product picker with cart and computed totals** that reuses the M1/M2 read surface and implements no writes.

---

## 1. Executive summary

- **POS UI: Missing.** `src/app/pos/page.tsx` is a placeholder shell (`ModulePlanned`) that explicitly states: "Searching products, building a cart, taking payment and issuing receipts are scheduled for Phase 2. No sale can be recorded from this screen." There is no product search, cart, quantity entry, payment entry, review, or receipt component anywhere under `src/` (only `src/app/pos/page.tsx` exists; `grep -rn "sale|payment|receipt" src/lib src/components` finds only `roles.ts`, `movements.ts`, `figma-icons.tsx` — no POS logic).
- **Sale/payment schema: Schema-supported.** `sale`, `sale_line_item`, `payment`, `payment_method`, `receipt` tables exist with the approved shapes (§5), but have **zero write path**: RLS grants `select` only, no write policies exist, and the migration comment states the intended path is a future `SECURITY DEFINER` RPC ("POS transaction arrives later via RPC" — `20261204130400_rls_policies.sql` §Sale; sequencer intent documented in `20261204130200_functions_and_guards.sql` ~L212).
- **Inventory deduction: Blocked.** No function or trigger deducts sold quantities; no atomic sale+movement+quantity+audit operation exists; oversell prevention (FR-056/057, BR-04) is behavioral only — `product.recorded_quantity` has no non-negative CHECK. The M3 sign-convention decision (U-1) also blocks writing `sale` movements.
- **Roles: Implemented (read/gate layer).** `sale.record` = Owner/Manager/Cashier; Inventory Staff excluded; `/pos` is a protected prefix; `can_read_sale` gives Owner/Manager all sales and Cashier only their own (provisional — unresolved note in `roles.ts`).
- **Payment rules: Unresolved.** 1:1 sale↔payment is provisional (Q-K); provider/account field requiredness per method is undecided (Q-L/P-4); `Sale.payment_method_id` vs `Payment.payment_method_id` redundancy undecided (P-2); cash change is an approved display-only calculation with no approved business rule (P-3).
- **AI-assisted sale: Schema-supported design, no implementation.** `audit_log.actor_context ∈ {human, ai_assisted}` exists; no AI chat route or proposal UI exists in the app; design (UML `activity_sale_flow`) requires a transient proposal + human confirmation; FR-113 forbids AI writes.

## 2. Authoritative sources inspected

| Source | What was used |
|---|---|
| `Stockwise_Requirements_Definition_Report.pdf` (RDR V1.0) — extracted to text in `/tmp`, not written into the repo | Table 1.1 (actors), §3.1.7 FR-048…FR-059 (POS), §3.1.8 FR-060…FR-065 (payment), §3.1.9 FR-066…FR-072 (reversals), §3.1.10 FR-073…FR-076 (receipts), §3.1.13 FR-093…FR-098 (audit), §3.1.15 FR-110…FR-113 (AI), BR-03/BR-04/BR-05/BR-08/BR-10 |
| `ERD_Documentation.pdf` (rev. 2026-12-04) §§4.10–4.17, 4.2 | Payment (RA-1), PaymentMethod, Sale, SaleLineItem, Receipt, AuditLog; open items Q-K, Q-L, P-2, P-3, P-4, G-26 |
| `UML_DocumentationFinal.pdf` §4.3 `activity_sale_flow`, §4.2 class notes, use-case notes | AI proposal → human review → ordinary POS path; Payment 1:1 provisional; "No change calculation rule is drawn (Q-B)"; audit attribution |
| `supabase/migrations/20261204130000_initial_schema.sql` | All table definitions + CHECK constraints (quoted in §5–6) |
| `supabase/migrations/20261204130200_functions_and_guards.sql` | `can_read_sale`, role helpers, price/role/audit triggers; POS sequencing comment |
| `supabase/migrations/20261204130400_rls_policies.sql` | Sale/payment/receipt select-only policies; table grants; "POS transaction arrives later via RPC" |
| `supabase/migrations/20261204130600_reference_data.sql` | `payment_method` seed: `('cash'), ('e-wallet')` |
| `supabase/migrations/20261204140000_grant_product_writes.sql` | Product INSERT/UPDATE grants (note: direct product writes still granted until M2 Phase C) |
| `supabase/migrations/20261206090000_m2_product_management_phase_a.sql` | `list_products`/`get_product`/`create_product`/`update_product` RPCs; quantity hard-coded 0 (D-8) |
| `supabase/migrations/20261206090100_m2_phase_c_revokes.sql` | Revokes direct product SELECT/INSERT/UPDATE (not applied) |
| `src/app/pos/page.tsx`, `src/lib/auth/roles.ts`, `src/lib/auth/routes.ts`, `src/lib/supabase/server.ts` | POS shell, permission matrix + `PERMISSION_NOTES`, protected prefixes, cookie-bound client (publishable key only) |
| `src/lib/inventory/{queries,model,movements,management}.ts` | Existing read/RPC patterns a POS picker would reuse |
| `implementation-planning/phase-2/M2_PRODUCT_MANAGEMENT_WRITE_DESIGN.md`, `M2_2_DESIGN_CORRECTION_REPORT.md`, `M3_STOCK_MOVEMENT_READINESS.md`, `M3_STOCK_MOVEMENT_IMPLEMENTATION_REPORT.md`, `M2_IMPLEMENTATION_REPORT.md` | Approved D-1…D-14 decisions (Owner/Manager-only writes, atomic+audit, no quantity param, `product:<id>` audit ref); M3 unresolved U-1…U-5 |

**Conflicts found (not silently resolved):**
1. `Sale.payment_method_id` (NOT NULL, ERD §4.16) **and** `Payment.payment_method_id` (NOT NULL, ERD §4.10) both exist; ERD/UML state no rule guarantees they match and which is authoritative is undecided (**P-2**). A sale RPC must write both consistently until P-2 is decided.
2. ERD §4.10 (RA-1) puts amount/provider fields on a separate `Payment` entity; an earlier ERD reading (superseded per §4.11) had no `Payment` attributes. The current migration follows RA-1 — no conflict with the migration, but older design text may contradict it.
3. RDR FR-054/055/056 numbering: the extracted RDR text shows these requirement IDs compressed/merged in Table 3.8 (the "compute total / accept payment / deduct / warn" rows share cells). Content is clear; IDs cited as FR-053…FR-057 per the RDR layout and UML cross-references (`u_warn` = FR-056/057, `u_deduct` = FR-055).
4. Cash change: RDR/UML/ERD agree it is a calculated UI display (`amount_received − amount_charged`, P-3) with **no approved business rule** — it must not be persisted or enforced.

## 3. Current implementation inventory

| Area | Classification | Evidence |
|---|---|---|
| POS route + role gate | **Implemented** | `src/app/pos/page.tsx` (server gate `sale.record` → `ModulePlanned` / `AccessRestricted`); `/pos` in `PROTECTED_PREFIXES` (`src/lib/auth/routes.ts`) |
| POS NavTab | **Implemented** | `src/lib/auth/roles.ts` `NAV_TABS` POS → `/pos`, permission `sale.record`; `tests/roles.test.ts` asserts Staff cannot access POS |
| Product search/selection UI | **Missing** | No POS component; M1 inventory list (`src/app/inventory/page.tsx`) is the only product browser and is inventory-scoped |
| Cart / quantity entry / validation | **Missing** | Nothing under `src/` |
| Price display, totals, payment entry, review, receipt UI | **Missing** | Nothing under `src/` |
| Sale/payment/audit write path (RPC or actions) | **Missing (Blocked)** | No `create_sale`-style function in any migration; select-only grants/RLS (§7) |
| Sale/payment/receipt read queries | **Missing (schema-supported)** | No `src/lib` module queries these tables; RLS permits reads via `can_read_sale` |
| Product read surface POS could reuse | **Implemented (M1/M2)** | `listProducts()`/`getProduct()` RPC readers (`src/lib/inventory/queries.ts`); detail model carries `sellingPrice` + `recordedQuantity` |
| Movement history (M3) | **Implemented (read-only)** | `/inventory/movements`, per-product section; `movement_type='sale'` rows would appear here once sales exist |
| AI chat / sale proposal | **Missing** | `chat_session`/`chat_message` tables + owner-only RLS exist; no app route or UI |
| Offline sale recording (FR-099…104) | **Missing** | Referenced only in UML activity note; no queue/sync code |

## 4. POS workflow gap analysis (RDR §3.1.7–3.1.10 vs. implementation)

| Requirement | Status | Note |
|---|---|---|
| FR-048/049 search + select product during sale | Missing | Reuse: `listProducts` RPC result + client-side filter (same pattern as M1) |
| FR-050/051 enter + change quantity | Missing | Client-side cart state; no server contract exists yet |
| FR-052 display selling price + available quantity | Implemented (data) | `ProductSummary`/`ProductDetailRecord` already carry both; no POS surface consumes them |
| FR-053 compute total from recorded prices | Missing | Pure client computation; price source = `selling_price` snapshot per line (matches ERD G-11/G-12 `unit_price` capture) |
| FR-055/BR-03 auto-deduct on confirmation | **Blocked** | No deduction mechanism (§6) |
| FR-056/057 insufficient-stock warning + block completion | Partially implemented (pattern exists) | M3/M1 show warning-style states; no DB guard — must be real in the future RPC, not just UI |
| FR-058 record sale (products, qty, amount, method) | Schema-supported | Tables exist; no write path |
| FR-059 daily sales total on POS | Missing | No sales read query exists |
| FR-060–063 payment method per transaction; cash + e-wallet; open method set | Schema-supported | `payment_method` seeded `cash`, `e-wallet`; method table is an open set (no CHECK) per FR-063 |
| FR-064/065 payment-method summary + closing summary | Missing (reports) | `/reports` is a placeholder; depends on sales reads |
| FR-073/074 digital receipt per sale | Schema-supported | `receipt` 1:1 with `sale` (unique FK); no UI |
| FR-075/076 record + retrieve transaction (products, qty, amount, method, datetime) | Schema-supported | Columns exist; no read UI |
| Reversals FR-066…072 (cancel/return/refund/correct) | Missing | Tables `cancellation`, `return_refund`, `correction` exist; authorization rules (BR-05) need the M3-style design cycle first |
| Offline recording FR-099…104 | Missing | Not started; out of V1 POS scope |

## 5. Sale and payment schema analysis

**`sale`** (`20261204130000_initial_schema.sql` L108): `sale_id` identity PK, `sale_datetime timestamptz NOT NULL`, `recorded_by uuid NOT NULL → user_account`, `payment_method_id bigint NOT NULL → payment_method`, `total_amount numeric(10,2) NOT NULL`. No `status` column (G-26: cancellation is its own record). Supports: completed-sale record, confirming user, datetime, amount, method FK. **Does not support** richer lifecycle states (by design).

**`sale_line_item`** (L124): `line_id`, `sale_id NOT NULL`, `product_id NOT NULL`, `quantity int NOT NULL`, `unit_price numeric(10,2) NOT NULL`, `line_total numeric(10,2) NOT NULL`. Price is captured per line at sale time (G-11/G-12) so history is not repriced. No unique `(sale_id, product_id)` — duplicate same-variant lines are deliberately allowed (G-22) and must be handled by the future RPC (aggregate or allow).

**`payment`** (L150): `payment_id`, `sale_id NOT NULL UNIQUE` (provisional 1:1, REL-26/Q-K), `payment_method_id NOT NULL`, `provider_name`, `reference_number`, `account_name`, `account_number` (all nullable), `amount_charged`, `amount_received` (nullable), `payment_datetime NOT NULL`. Comments: "UNIQUE = provisional 1:1 with Sale. Multiple payments per sale are undecided (Q-K)"; "Stored as approved (RA-1). Cash change is a calculated UI value, not a column (P-3)". Provider/account requiredness per method undecided (Q-L, P-4).

**`payment_method`** (L44 + seed): `payment_method_id`, `method_name text NOT NULL UNIQUE` — deliberately **no CHECK** (open set per FR-063). Seeded: `cash`, `e-wallet` only.

**`receipt`** (L143): `receipt_id`, `sale_id NOT NULL UNIQUE` (1:1, REL-12), `issued_datetime NOT NULL`. Derived document; account details never stored here (ERD §4.13).

**Cardinalities (verified):** Sale 1→1..N SaleLineItem (REL-10); Sale 1→1 Receipt (REL-12); Sale 1→1 Payment provisional (REL-26, UNIQUE); Sale N→1 PaymentMethod (REL-13); Payment N→1 PaymentMethod (REL-27); Sale 1→N StockMovement via `stock_movement.sale_id` (REL-23).

**Unresolved payment decisions (do not assume):**
- **Q-K** — multiple/split payments per sale: schema forbids it today (UNIQUE); changing it needs a migration + owner decision.
- **Q-L/P-4** — which of `provider_name`/`reference_number`/`account_name`/`account_number` are required for cash vs e-wallet: no per-method matrix exists in any source.
- **P-2** — `Sale.payment_method_id` vs `Payment.payment_method_id` authority.
- **P-3** — cash change: display-only `amount_received − amount_charged`; no business rule (e.g. no "must not be negative" rule approved — do not enforce in UI beyond arithmetic).
- **Q-B** — Figma fields not modelled (category, movement notes, transaction-number format, units sold): no approved mapping; do not invent.

## 6. Inventory deduction and insufficient-stock analysis

- **Schema support: yes.** `stock_movement` has nullable `sale_id → sale` FK and the CHECK `stock_movement_sale_link`: `sale_id IS NOT NULL ⟺ movement_type = 'sale'` (RA-4/REL-23). A sale movement can therefore be linked to its sale without schema change.
- **No deduction mechanism: verified.** `20261204130200_functions_and_guards.sql` contains exactly three triggers (price-change guard, role guard, audit append-only) and **no** trigger or function on `stock_movement`/`sale` that touches `product.recorded_quantity`. `grep` for quantity arithmetic in both guard and M2 Phase A migrations finds only the M2 comment "recorded_quantity is hard-coded to 0: no quantity parameter exists (D-8)".
- **Atomicity: does not exist.** The guards file documents the intent ("The POS write path (Sale + SaleLineItem + Payment + Receipt + StockMovement + AuditLog) must be one transaction… Later phases implement it as a SECURITY DEFINER function; Phase 1 intentionally implements NO business write transaction") — that function has not been written. Any client-side multi-insert sequence would violate the approved atomicity (M2 D-6 pattern) and must not be built.
- **Insufficient stock: UI-only today, DB boundary absent.** `product.recorded_quantity` has **no CHECK** ≥ 0 (schema comment: "Negative stock is prevented behaviorally (BR-04), not by a drawn constraint"). FR-057/BR-04 therefore require the future sale RPC to check-and-deduct under row lock (`SELECT … FOR UPDATE`), not merely validate in React.
- **Quantity sign convention: unresolved (M3 U-1).** `stock_movement.quantity` is a naked integer with no sign CHECK; M3 deliberately displays it verbatim. A `sale` movement's sign (expected negative, but **not approved anywhere**) must be decided before any sale RPC is written — the same blocker already recorded for the M3 write workflow.
- **M2 migration impact: beneficial, not blocking.** Phase A RPCs give a clean read surface for a POS picker. Phase C revokes direct `product` SELECT/INSERT/UPDATE — after it lands, POS **must** read via `list_products`/`get_product` (already the app's pattern) and write only via a new `SECURITY DEFINER` sale RPC. Phase A/B must land before POS reads work live (the RPCs do not exist in the deployed database yet). **Dependency, not a code blocker.**

## 7. Role and RLS analysis

**Application layer (`src/lib/auth/roles.ts`):**

| Role | `sale.record` | POS access | Rationale |
|---|---|---|---|
| Owner | ✅ | ✅ | FR-010 |
| Manager | ✅ | ✅ | FR-011/BR-06 |
| Cashier | ✅ | ✅ | FR-012 (POS + sales recording) |
| Inventory Staff | ❌ | ❌ (sees `AccessRestricted`) | FR-013 (inventory only) |

`tests/roles.test.ts` asserts exactly this matrix (Staff denied `/pos`). All five NavTabs render for every role; gating is server-side (`requireAccount` + `can`) plus RLS — the visible tab is not a grant (`src/app/pos/page.tsx` comment).

**Database layer (`20261204130400_rls_policies.sql` + grants):**

- `sale`, `sale_line_item`, `receipt`, `payment`: **SELECT only**, each policy `using (public.can_read_sale(sale_id))`. No INSERT/UPDATE/DELETE policies → PostgREST direct writes are denied for every role; the future RPC is the only write path. Grants likewise `grant select … to authenticated` only.
- `can_read_sale(bigint)` (`20261204130200_functions_and_guards.sql` L61): Owner/Manager → all sales; Cashier → only `sale.recorded_by = auth.uid()` (+ active account). **Provisional narrow reading** — `PERMISSION_NOTES` marks "Sales visibility for Cashier" unresolved (FR-017 names no scope). Treat as verified-but-provisional.
- `payment`/`receipt` inherit the same `can_read_sale` scope: a Cashier can read payment details (incl. provider/account fields) **only for their own sales**; Owner/Manager read all. There is no separate "payment.view" permission — payment visibility rides on sale visibility.
- `payment_method`: SELECT for any active account (needed to render the method picker).
- `audit_log`: Owner/Manager only (`audit_log_select_owner_manager`); append-only enforced by trigger. A sale RPC must write its audit row inside the same transaction (D-6 pattern); `action_ref` format for sales is unsourced (ERD G-7) — propose `sale:<id>` in the design cycle, do not assume.
- `stock_movement` SELECT: any active account (all four roles) — M3 history already consumes this; sale movements will surface there automatically once created.
- Anonymous: no grants/policy access (revoked at table level); `/pos` is in `PROTECTED_PREFIXES` and the proxy redirects anonymous users.

## 8. Audit and AI-assisted sale analysis

- **Designed (not implemented):** UML `activity_sale_flow` — AI (if requested) produces a **transient, non-authoritative** proposal; human reviews; on confirmation the proposal **re-enters the ordinary POS path**; the confirming human is the author of record via `Sale.recorded_by` + `AuditLog.user_id`, with `actor_context = ai_assisted` for AI-assisted confirmations (FR-093, FR-096, BR-13). `audit_log.actor_context` CHECK exists (`human | ai_assisted`, schema L306) and the table is append-only (trigger) and Owner/Manager-readable.
- **Verified absent:** no AI chat route, no proposal UI, no AI write path in `src/`; `chat_session`/`chat_message` tables exist with owner-only RLS (RA-3) but nothing in the app uses them. FR-113 ("AI output must not modify authoritative records") and BR-10 are respected by absence.
- **Consequence for POS design:** the sale RPC should accept an `actor_context` input (`human` default when no AI involvement) so a future AI proposal can flow through the same confirmed-sale path without a second write mechanism. No AI account or role may ever be created (UML note: "has no account and no role").

## 9. Unresolved decisions and blockers

| ID | Item | Blocks | Class |
|---|---|---|---|
| **B-1** | No atomic sale RPC exists (Sale + lines + Payment + Receipt + StockMovement + quantity deduction + audit in one transaction) | Any sale write | **Blocked** |
| **B-2** | `stock_movement.quantity` sign convention for `sale` movements (M3 U-1) | Sale movement rows | **Blocked** |
| **B-3** | Oversell guard at the DB boundary (row-lock check inside the RPC; no CHECK exists) | Safe sale write | **Blocked** |
| Q-K | Multiple/split payments per sale (schema UNIQUE forbids) | Payment design | **Unresolved** (schema imposes 1:1) |
| Q-L / P-4 | Required provider/account fields per method (cash vs e-wallet) | Payment form validation | **Unresolved** |
| P-2 | `Sale.payment_method_id` vs `Payment.payment_method_id` authority | Sale RPC shape | **Unresolved** |
| P-3 | Cash-change business rule (display-only is approved) | Payment validation | **Unresolved** (display math is safe) |
| Q-B | Unmodelled Figma fields (category, notes, txn-number format) | Receipt/sale detail design | **Unresolved** |
| — | Cashier sales visibility beyond own sales (FR-017 scope) | Sales-history UI scope | **Unresolved** (provisional: own only) |
| — | `action_ref` format for sales (G-7: unsourced) | Audit row design | **Unresolved** |
| — | M2 Phase A/B landing (RPCs not in live DB) | Any POS read built on `queries.ts` | **Blocked (deployment dependency)** |
| — | Offline sale recording FR-099…104 | V1 scope decision | **Missing** (defer) |
| — | Reversals FR-066…072 quantity rules (FR-072 clarification) | Returns/corrections | **Unresolved** |

## 10. Recommended next implementation milestone (recommendation — not yet implemented)

**Milestone POS-1: Read-only POS product picker with client-side cart and computed totals.**

Rationale: it is user-visible, builds directly on the approved M1/M2 read surface, exercises FR-048…FR-053 and the FR-056/057 *warning* behavior without writing anything, and invents zero business rules. It must **not** include a "Confirm sale" button or any write call — a fake confirm would imply a write workflow that does not exist.

**Exact work:**
- **Routes:** rework `src/app/pos/page.tsx` (keep the `sale.record` gate; replace `ModulePlanned` with the picker). No new routes.
- **Components (new, `src/components/pos/`):**
  - `product-picker.tsx` — search input + product list (name, variant, selling price, available quantity) reusing `listProducts()` data via the existing `queries.ts` path; client-side substring filter (same pattern as M1).
  - `cart.tsx` — selected lines with quantity steppers (FR-050/051), line totals, grand total (Σ `selling_price × qty`, FR-053), insufficient-stock warning + blocked "review" state when `qty > recorded_quantity` (FR-056/057, client-side only, labeled as such).
  - Read-only badges: "Preview only — sale recording is not yet enabled" on the review area; **no confirm control**.
- **Logic (new, `src/lib/pos/cart.ts`):** pure cart reducer + total computation + stock validation — unit-testable without a database.
- **Reuse (no change):** `src/lib/inventory/queries.ts`, `model.ts` (price/quantity fields), `requireAccount`/`can` gate, `AppShell`, `AccessRestricted`.
- **Tests to add (`tests/pos-cart.test.ts`, `tests/pos-routes.test.ts` additions):** cart add/change/remove; total computation incl. multi-line; price captured at add time (later price edits don't reprice the cart); insufficient-stock warning + review blocked state; qty > 0 / integer validation; role matrix (Owner/Manager/Cashier see picker, Staff sees restriction); empty-cart state; **no write control rendered** (assert absence of confirm/submit buttons); sensitive product fields (`cost`, `supplier`) absent from rendered output per the read-RPC projection.
- **Existing tests:** `tests/roles.test.ts`, `tests/routes.test.ts`, M1/M2 suites must keep passing unchanged (no source change outside `src/app/pos/` and new files).

**Genuinely blocking decisions for POS-1:** only the M2 Phase A/B landing (read RPCs must exist in the target database for the picker to load products live). If POS-1 is built before that, it must verify against the disposable rehearsal database used for the M2 cutover — never against Production.

**Explicitly out of scope for POS-1:** sale/payment/receipt writes; `stock_movement` creation; quantity deduction; payment-method picker and cash-change math beyond the approved display formula (deferred with the payment form); receipts; daily totals; sales history; reversals; offline queue; AI proposal; any migration, policy, grant, or trigger change; any change to `recorded_quantity` semantics.

**After POS-1**, the next milestone (POS-2, full sale confirmation) requires, in order: owner decisions on Q-K, Q-L/P-4, P-2, U-1 (sign), `action_ref` format; a design cycle for `create_sale()` `SECURITY DEFINER` RPC (row-locked oversell check, Sale+lines+Payment+Receipt+Movement+audit in one transaction, dual `payment_method_id` writes for P-2); disposable-DB rehearsal; then implementation. It must not be built as client-side multi-inserts.

## 11. Explicit out-of-scope items (this assessment)

No implementation, migration, policy, grant, trigger, function, environment, or configuration change was made or is proposed here. Not assessed in depth (noted for completeness): reports/closing summaries (FR-077…086), Owner/Manager remote summary (FR-087…092), reversals (FR-066…072), offline sync (FR-099…104), AI summaries/reorder (FR-105…114 beyond the sale-proposal path). Credential rotation and infrastructure cleanup were not treated as prerequisites, per the brief.

## 12. Verification commands and results

All commands were non-destructive inspections (working-tree status, file reads, `grep`, `pdftotext` extraction to `/tmp`, directory listings). **No test suite was run** (assessment-only; per brief §7) and no database, migration, deployment, or staging action was taken. No file other than this report was created or modified; PDF text extraction was written to `/tmp/pos-assess/` (outside the repository) and is not part of the project.

- `git status --short` / `git branch --show-current` / `git log --oneline -3`: branch `phase-1.5-final-review`, HEAD `c3b0f33`; pre-existing modified/untracked set recorded before inspection (3 modified + untracked M1/M2/M3/S-1 files, reports, screenshots, tests, 2 unapplied migrations) — preserved as found; a final `git status --short` after writing this report must show exactly the same entries **plus** this report file.
- Key greps: no quantity-deduction function/trigger in either guard or M2 migration; sale/payment tables select-only in RLS + grants; `payment_method` seed `cash`, `e-wallet`; `actor_context` CHECK `('human','ai_assisted')`; POS route is a single placeholder page; no POS logic in `src/lib`/`src/components`.

## 13. Files and project state preservation confirmation

- **Created:** `implementation-planning/phase-2/POS_SALE_READINESS_ASSESSMENT.md` (this file) — the only file created or modified.
- **Preserved untouched:** all M1/M2/M3 implementation files, tests, reports, screenshots, migrations (applied and unapplied), PDFs, and the 3 pre-modified tracked files (`scripts/verify-phase1.mjs`, `src/app/inventory/page.tsx`, `src/components/figma-icons.tsx`).
- **Not done:** no staging, commit, push, reset, rebase, amend, migration application, database write, deployment, credential change, or ERD/UML modification.
- **Next step:** owner review of this assessment and of the §10 recommendation; POS-1 implementation only after approval (and after the M2 Phase A/B landing for live verification).

**STOP.** Assessment complete; no implementation was performed.
