# M2 Implementation Report — Product Management (Owner/Manager Create/Edit)

**Status:** complete and verified locally. Migrations are **prepared but not applied**; no deployment, commit, or credential action was performed. Design authority: `M2_PRODUCT_MANAGEMENT_WRITE_DESIGN.md` (D-1…D-14 approved) + `M2_1_SECURITY_HARDENING_AND_READINESS_REPORT.md` + `M2_2_DESIGN_CORRECTION_REPORT.md`.
**Baseline:** branch `phase-1.5-final-review`, HEAD `c3b0f33`. All pre-existing M1/Phase 2 working-tree changes preserved (nothing reset, cleaned, stashed, or discarded).

---

## 1. Files changed

### New
- `supabase/migrations/20261206090000_m2_product_management_phase_a.sql` — Phase A migration: `product.updated_at`, audit payload columns, 4 RPCs, EXECUTE grants (see §3).
- `supabase/migrations/20261206090100_m2_phase_c_revokes.sql` — Phase C migration: direct-write revoke + policy drops + direct-SELECT revoke (apply ONLY after the Phase B app deploy is verified).
- `src/lib/inventory/management.ts` — pure form validation, RPC parameter building, mutation-outcome mapping.
- `src/app/inventory/actions.ts` — `createProduct` / `updateProduct` server actions.
- `src/components/inventory/product-form.tsx` — accessible create/edit form (7 fields only; no quantity/stock field).
- `src/app/inventory/new/page.tsx` — Add Product page (Owner/Manager gate).
- `src/app/inventory/[productId]/edit/page.tsx` — Edit Product page (prefill + `updated_at` token).
- `tests/inventory-management.test.ts` — 21 focused tests.

### Modified
- `src/lib/inventory/model.ts` — summary gains `isLowStock`, `updatedAt`, `lowStockLevel: number | null`; strict RPC payload parser + summary/detail mappers; legacy row mapper retained (rows path no longer used by queries).
- `src/lib/inventory/queries.ts` — reads switched to `list_products()` / `get_product()` RPCs; fail-closed on malformed elements; `P0002` → not-found.
- `src/app/inventory/page.tsx` — "Add Product" button + movement-history link (Owner/Manager for the button).
- `src/app/inventory/[productId]/page.tsx` — "Edit Product" link (Owner/Manager) + per-product movement history section (M3).
- `src/components/inventory/product-status.tsx`, `product-list.tsx`, `product-detail.tsx` — pill consumes server-computed `isLowStock`.
- `tests/inventory.test.ts`, `tests/inventory-routes.test.ts` — updated for the M2 surface (summary shape, pill source, Edit link for managers; movements module mocked in route tests).

## 2. Implemented workflows

- **Create product** (Owner/Manager): validated form → `create_product` RPC → new id, redirect to detail. New products start with `recorded_quantity = 0` hard-coded server-side; **no quantity parameter exists** and no initial-quantity field is rendered (D-8).
- **Edit product** (Owner/Manager): detail + `updated_at` token → prefilled form → `update_product` RPC with the token → redirect to detail. No quantity or stock-adjustment field anywhere.
- **Role behavior:** Staff (`product.manage` but not `product.price.change`) and Cashier see the restricted view on `/inventory/new` and edit routes; server actions re-check the same gate; the RPC enforces `is_owner_or_manager()` again.
- **M1 preserved:** list/detail pages, search, pill, cards, not-found/error states, all M1 tests (updated only where the M2 surface legitimately changed).

## 3. Database changes prepared (NOT applied)

**Phase A (`…_phase_a.sql`) — additive only:** `product.updated_at timestamptz NOT NULL DEFAULT now()`; `audit_log.changed_fields/old_values/new_values`; `list_products()` + `get_product(bigint)` (fail-closed guards, 12-key JSON, per-role nulls, deterministic order); `create_product(...)` (quantity hard-coded 0, one `Product Created` audit row); `update_product(...)` (row lock, guarded timestamp cast → `40001` on stale/malformed, server-derived change set, monotonic `updated_at` write `greatest(clock_timestamp(), stored + 1µs)`, no-op policy, `Product Updated` audit row, re-asserts `recorded_quantity` from the locked row); `REVOKE ALL … FROM PUBLIC; GRANT EXECUTE … TO authenticated` on all four. **No grant, policy, or table read/write changes** — the current app keeps working until Phase B.

**Phase C (`…_phase_c_revokes.sql`) — privileges only:** revoke `INSERT, UPDATE` on `product`; drop `product_insert_managers` / `product_update_managers`; revoke `SELECT` on `product` from `authenticated, anon`. Rollback = forward fix only (never restore broad table access).

**Impact:** Phase A adds 1 column + 3 columns + 4 functions + 4 grants; no rows rewritten, no existing grant/policy changed. Phase C changes privileges only, no data. **Rehearsal limitation:** no disposable-database rehearsal was available in this environment (Docker/`supabase start` out of scope) — migration contents were statically reviewed and the app/tests pass, but live rehearsal is outstanding; pushing before rehearsal (or accepting the risk in writing) is an owner decision.

## 4. Authorization behavior

| Role | Read projection | Create/Edit |
|---|---|---|
| Owner | full 12 keys (incl. cost/supplier) | ✅ |
| Manager | full 12 keys (incl. cost/supplier) | ✅ |
| Inventory Staff | cost + supplier **nulled** (R-1 as proposed) | ❌ `42501` before any write |
| Cashier | `low_stock_level` + cost + supplier nulled; `is_low_stock` kept | ❌ `42501` |

Actor comes only from `auth.uid()`; inactive accounts fail closed. Writes + audit rows are one transaction each (D-6). Audit attribution: `user_id = auth.uid()`, `actor_context = 'human'`, `action_ref = 'product:<id>'`.

**R-1/R-4 not silently resolved:** the implementation follows the M2.2 proposal as the application's working projection; the decision lives only in the two read RPCs' `CASE` expressions, so declining either item changes no write path or form. Detail pages propagate the RPC nulls (`—` in place of restricted values).

## 5. Audit behavior

One row per operation; create lists all 7 editable fields with `old_values = {}`; update records only `IS DISTINCT FROM` fields with locked-row before-values; identical-value submissions write **no** audit row, no UPDATE, no timestamp advance (M2.2 §5 no-op). `audit_log` stays append-only (existing trigger); no client write path.

## 6. Test results (Verified, this task)

`npm test`: **95/95 pass** (8 files). New: `tests/inventory-management.test.ts` (21 tests — validation, no-quantity params, error mapping, role gate, payload parsing incl. Cashier nulls and rejection of malformed payloads), `tests/movement-history.test.ts` (8 tests). M1 suites updated and passing. `npm run typecheck`: clean. `npm run lint`: clean. `git diff --check`: clean.

**Not tested (limitations):** the RPC bodies (atomicity, concurrency, no-op, audit payload) require a disposable database and were not executed; server actions were not integration-tested against Supabase. Git state: 27 working-tree entries, same set as before this milestone's new files; no staging, commit, push, or deploy.

## 7. Remaining blockers and unresolved decisions

1. Migration review + disposable rehearsal (see §3), then `supabase db push` (exact commands in §8 below).
2. R-1/R-4 owner approvals (isolated in the read RPCs).
3. Phase C timing: only after the Phase B deploy is live everywhere (M2.2 §4).
4. Credential/infra items remain as previously reported (legacy service-role blocked on the combined Dashboard action; DB password; Preview `TEAM_ACCESS_REQUIRED`; OIDC) — none blocked or affected this implementation.

## 8. Exact commands to apply the reviewed migration

Prerequisite: rehearsal complete (or written risk acceptance). Target project `tvrvduanettzwuqgttoo`:

```bash
npx supabase db push --project-ref tvrvduanettzwuqgttoo --dry-run   # review only
npx supabase db push --project-ref tvrvduanettzwuqgttoo              # Phase A
# Deploy RPC-based app (Phase B): Preview verify 4-role read matrix + M1 regression, then Production.
npx supabase db push --project-ref tvrvduanettzwuqgttoo              # Phase C
```

Rollback: Phase A → drop the 4 functions + 3 audit columns + `updated_at` (app never used them). Phase B → redeploy the previous app build (SELECT still granted). Phase C → forward fix only; never restore broad table access.

**STOP.** Implementation complete and verified locally. Awaiting owner review and explicit authorization before any migration push, deployment, or commit.
