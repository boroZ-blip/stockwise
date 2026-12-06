# POS-2 Implementation Report — Atomic Sale Transaction (Local)

**Status: IMPLEMENTED LOCALLY. No migration applied, no database write executed, no deployment.** The complete sale-confirmation workflow exists as local code + a prepared migration. Live rollout (M2 cutover → POS-2 migration → Preview → Production) is **not** performed and requires separate owner authorization at each step (§8).
**Approved decisions:** all ten POSIX register IDs approved **Option A** (`POS_2_OWNER_APPROVAL_REGISTER.md` — updated to Approved by Owner; design doc updated to match).

---

## 1. Files created and modified

### Created
| File | Purpose |
|---|---|
| `supabase/migrations/20261206120000_pos2_create_sale.sql` | POS-2 migration: `sale.client_reference` + `sale.request_fingerprint` columns, partial unique index, `build_sale_result()` + `create_sale()` `SECURITY DEFINER` RPCs, EXECUTE grants. **NOT applied.** |
| `src/lib/pos/sale.ts` | Client contract: `buildSaleParams` (merge duplicates, sorted lines), `parseSaleResult` (fail-closed), `mapSaleError` (safe outcomes), `cashChange` (display-only) |
| `src/app/pos/actions.ts` | `completeSale` server action: re-gates `sale.record`, invokes the RPC, maps errors, revalidates inventory paths |
| `src/components/pos/receipt-view.tsx` | Receipt display from the validated RPC result (FR-073/074) |
| `tests/pos-sale.test.ts` | 11 unit tests for the sale contract |
| `implementation-planning/phase-2/POS_2_IMPLEMENTATION_REPORT.md` | This report |

### Modified
| File | Change |
|---|---|
| `implementation-planning/phase-2/POS_2_OWNER_APPROVAL_REGISTER.md` | All ten decisions marked **Approved by Owner (Option A)**; approval record table added |
| `implementation-planning/phase-2/POS_2_BUSINESS_RULES_AND_IMPLEMENTATION_DESIGN.md` | Status + decision sections updated to approved; refinements (§6.2–6.4, §8–§9) retained as the implemented spec |
| `src/app/pos/page.tsx` | POS-2 screen: fetches `payment_method` via the existing RLS SELECT grant, passes products + methods to the client; honest error state when products or methods are unavailable |
| `src/components/pos/pos-client.tsx` | Cart → review/payment → confirm → receipt flow; idempotency key lifecycle (generated per attempt, reused on retries, regenerated on success/new attempt); pending-state double-submit protection |
| `src/components/pos/cart-panel.tsx` | Copy updated from preview to confirmation language (stock check still advisory; RPC is authoritative) |
| `tests/pos-routes.test.ts` | Updated for POS-2: payment-method mock, no-preview-notice assertion, initial-screen-no-submit assertion |

No other source, migration, policy, grant, trigger, function, environment, or configuration file was changed. M1/M2/M3/S-1 modules were reused unchanged.

## 2. Implemented transaction behavior

The `create_sale` RPC performs, in one database transaction:
1. Auth + active-account + fail-closed 4-role allow-list + `sale.record` allow-list (Owner/Manager/Cashier); Staff/anonymous/inactive → `42501`.
2. Scalar validation (key, actor context, method exists, amount range, non-empty lines, strict per-line regex validation → `22023`, never raw Postgres text).
3. **Duplicate merge** (POS2-DUPLINE): lines aggregated per product; inconsistent reviewed prices across duplicates rejected.
4. **Fingerprint + idempotency** (POS2-IDEM): canonical JSON from client-derived fields only; existing key + equal fingerprint → original result returned with no writes; different fingerprint → `40001`; insert inside a savepoint catching `unique_violation` (concurrent winner re-read and returned); rollback leaves no row so the key is never reserved.
5. **Lock + revalidate**: rows locked ascending by `product_id`; existence (`P0002`), **stale-price rejection** (`40001`, POS2-PRICE — zero writes), and stock recheck (`22023`) all happen under lock before any insert.
6. Server-side totals from locked prices (FR-053); sale, merged lines with captured `unit_price`, **exactly one payment** (server-derived `amount_charged`, P-2 equality on both method refs, cash fields forced NULL), receipt, **signed `-qty` movements** linked to the sale, deduction with the M2 monotonic `updated_at` advance, and the audit row (`Sale Recorded`, `sale:<id>`, D-5 payload with per-product before/after; account name/number excluded).
7. Fixed-key JSON result (sale, lines, payment, receipt, movement ids). Any exception anywhere rolls back everything (D-6).

**Application flow:** picker → cart → Review sale → payment entry (cash/e-wallet fields per POS2-QL; cash change displayed as `received − charged`, never stored) → Confirm → receipt view. Cart clears **only** on confirmed success; every failure (stale price, insufficient stock, key conflict, network) preserves the cart with a safe message and stays in review. A second confirmation is required after any stale-price rejection. `actor_context` is `'human'` (the AI-confirmed path uses the same RPC with `'ai_assisted'` when that UI exists; no AI identity is accepted in any parameter).

## 3. Data-access behavior

- All reads go through existing paths: `listProducts()` RPC for products; `payment_method` via the pre-existing RLS SELECT grant. No product-table read or write was added (M2 architecture preserved).
- All writes go through `create_sale` only. No service-role client exists anywhere in the new code.
- Audit visibility is unchanged (Owner/Manager `audit_log_select_owner_manager`); Cashier receipt readability rides on the existing `can_read_sale` (POS2-VIS Option A — no broadening, no new policy).

## 4. Tests and exact results

| Test | Result |
|---|---|
| `npm test` | **138/138 pass** (11 files): 127 pre-existing (M1/M2/M3/auth/verify + POS-1 cart logic) + 11 new sale-contract tests (param building, duplicate merge, price-consistency, validation rejects, e-wallet trimming, key parsing, cash-change math incl. negative, result parse accept/reject, error mapping incl. no-raw-SQL leak) |
| `npm run typecheck` | Clean |
| `npm run lint` | Clean (one unused-var warning fixed during implementation) |
| `npm run build` | **Succeeds** — all routes build; `/pos` is dynamic (no build-time RPC call) |
| `git diff --check` | Clean |

**Database behavior was NOT executed.** The `create_sale` SQL body has never run against any database: no local Supabase/Docker was used (per task boundary), no disposable database was provisioned, and the live project was not touched. Every SQL claim in §2 is therefore **unverified at runtime** — see §7. The app's unit-tested contract (params, result shape, error mapping) is verified against the migration's documented shapes, not against executed Postgres behavior.

## 5. Authorization/title verification (manual)

- `src/lib/auth/roles.ts` matrix: `sale.record` = Owner/Manager/Cashier; `tests/roles.test.ts` still passes (Staff denied `/pos`).
- Route tests assert Staff gets `AccessRestricted` and `listProducts` is never called for them.

## 6. Role access summary

| Role | POS access | Record sale |
|---|---|---|
| Owner | ✅ | ✅ (RPC + app gate) |
| Manager | ✅ | ✅ |
| Cashier | ✅ | ✅ (own sales readable post-sale; others' sales denied by `can_read_sale`) |
| Inventory Staff | ❌ restored message | ❌ (`42501` in RPC + app gate) |

## 7. Known limitations and blockers

1. **BLOCKER — SQL never executed.** §2's transaction must be rehearsed on a disposable database (atomicity, concurrency, idempotent retry, rollback injection, 4-role matrix) before any `supabase db push`. The migration was written to the M2 patterns but Postgres semantics (e.g. jsonb numeric equality in fingerprint `IS DISTINCT FROM`, savepoint flow) are **untested**.
2. **BLOCKER — M2 cutover incomplete.** Phase A/B/C are unapplied; POS-2's migration depends on Phase A (audit columns, `updated_at`). POS-1/POS-2 reads still show the honest "unavailable" state live.
3. **Payment-method read path:** direct RLS table read (allowed by existing grant/policy; `payment_method` is not a product table). If the owner prefers RPC-only read consistency with Phase C-era hardening, a future `list_payment_methods()` RPC can replace it — noted as a follow-up, not a blocker.
4. **Receipt view** renders from the RPC return payload only (no separate receipt-fetch path); if the page reloads after success before "New sale", the receipt is not re-fetchable from the UI (data exists and is readable via the `sale` RLS policies + `build_sale_result` for authorized roles).
5. **No responsive visual verification** was performed (no browser/screenshot). The review/payment/receipt layouts reuse the existing shell and classes but are unverified on-device.
6. **POS2-VIS Option A consequences:** Cashier daily totals/reporting (when built) will scope to own sales only.

## 8. Rollout status and exact next steps for live work

**Completed locally:** approved decisions recorded; design finalized; migration file created; app implementation complete; unit tests + typecheck + lint + build green; no migration applied; nothing deployed; nothing committed.

**Next steps (each needs its own owner authorization):**
1. **M2 rehearsal** on a disposable database (A→B→C + rollback rehearsal per §11 of the design).
2. **Apply M2 Phase A** to the target project (`--dry-run` first, per `M2_IMPLEMENTATION_REPORT.md` §8) and verify the 4-role RPC matrix.
3. **Deploy Phase B (app)** and verify POS-1/POS-2 reads render live + full regression.
4. **Apply M2 Phase C** after confirming no deployed app needs direct product access; verify the denial matrix.
5. **Rehearse the POS-2 migration** on the disposable database: atomicity (inject failure at each insert point), oversell under concurrency, idempotent retry (same key, different payload, raced keys), stale-price rejection, audit-write rollback, Staff/anonymous/inactive denial, fingerprint behavior.
6. **Apply the POS-2 migration** to the cloud project (only after step 5 passes).
7. **Deploy POS-2 app** to Preview; verify the full flow end-to-end (sale → receipt → deduction → audit → movement history), plus the 4-role matrix and failure-preserves-cart behavior.
8. **Production migration + deploy** only after separate explicit owner authorization.

## 9. Confirmation statements

- **Approved documentation:** RDR, ERD, UML untouched. The POS-2 design and approval register were updated to record the owner's approvals (authorized by this task); no approved *rule* was changed.
- **No secrets** were printed or altered; no environment variable was changed.
- **No live database changes:** no migration applied, no record inserted/updated/deleted anywhere.
- **No deployment, no commit, no push.** `git status` shows only the local POS-2 additions (migration, `src/lib/pos/sale.ts`, `src/app/pos/actions.ts`, `src/components/pos/receipt-view.tsx`, updated POS files, `tests/pos-sale.test.ts`) on top of the preserved pre-existing work (branch `phase-1.5-final-review`, HEAD `c3b0f33`).

**STOP after local implementation. Live rollout steps above were not performed.**
