# M3 Stock Movement — Implementation Report (Stage 3: Read-Only History)

**Status:** complete and verified locally. Global + per-product movement history is implemented as a read-only application feature using the existing schema and active-account RLS policies. The write workflow (adjustments, counts, approvals) was **not** implemented: its decisive business rules are absent from approved sources (readiness assessment U-1…U-5, blockers B-M3-1…4).
**Readiness companion:** `M3_STOCK_MOVEMENT_READINESS.md` (same folder).

---

## 1. Files changed

### New
- `src/lib/inventory/movements.ts` — movement read model: `toStockMovement` fail-closed row mapper; `listMovements(limit=100)` global read; `listProductMovements(productId)`; batched recorder-label lookup; deterministic ordering `movement_datetime DESC, movement_id DESC`. Sensitive `supplier`/`purchase_cost`/`reference_number` are **never selected** (U-5 unresolved — safest reading).
- `src/components/inventory/movement-history.tsx` — history list + honest empty state; `quantity` and datetime shown exactly as stored (no sign convention applied — U-1).
- `src/components/inventory/product-movements.tsx` — presentational per-product section (result passed in by the page).
- `src/app/inventory/movements/page.tsx` — global history page (`product.view`-gated; error card with retry).
- `tests/movement-history.test.ts` — expanded: mapper, empty state, rendered-field audit, query ordering/scope/malformation via a captured mock builder.

### Modified
- `src/app/inventory/page.tsx` — "View stock movement history" link to `/inventory/movements`.
- `src/app/inventory/[productId]/page.tsx` — per-product history section below the detail cards.
- `tests/inventory-routes.test.ts` — added `listMovements` mock and a movement-history route describe block (four-role access, empty state, error state, sensitive-field absence).

No migration, schema, grant, policy, trigger, or function was created or changed. No M2 migration was applied.

## 2. Implemented behavior

| Feature | Behavior |
|---|---|
| Global history (`/inventory/movements`) | Server-rendered; movements newest-first (`movement_datetime DESC, movement_id DESC`, deterministic); product name + variant; movement type; stored quantity exactly as stored; reason when present; date; recorder label; empty state when empty; error card when the query fails |
| Per-product history (`/inventory/[productId]`) | Same fields scoped by `.eq("product_id", …)`; existing detail behavior, not-found, and error handling preserved; no write/adjustment button anywhere |
| Recorder attribution | "Recorded by: <username>" where RLS permits resolving the recorder (`user_account_select_self` / `_managed`), otherwise the generic "Recorded user" — graceful degradation, never a failed list |
| Role access | All four roles via `product.view`, matching `stock_movement_select_active_account`; anonymous/inactive accounts cannot reach the server component because `requireAccount()` gates it (existing pattern; grant-level enforcement is RLS) |
| **Fields shown** | product_name, variant, movement_type, quantity, movement_datetime, recorded_by (label), reason |
| **Fields withheld (every role)** | `supplier`, `purchase_cost`, `reference_number` — never selected, never rendered, per unresolved U-5 |
| Quantity protection | No code path touches `recorded_quantity`; no balance is computed from movement rows; M2 quantity protection untouched |
| Counts/adjustments/corrections/authorizations | Not read in this milestone (Owner/Manager-only tables belong to the write workflow's design cycle; mixing them in would presuppose U-2/U-3) |

## 3. NOT implemented — unresolved write-workflow decisions

Adjustment/count write form or RPC (needs U-1 sign convention, U-2 pending-approval representation, U-3 atomic approval trigger); atomic movement+quantity+audit function (function design cycle + B-M3-3: M2 Phase A/C landing + rehearsal); count sessions/write (U-4); correction flow; movement approval queue; `supplier`/`purchase_cost`/`reference_number` surfacing (U-5). No new product rule, reason, movement type, approval behavior, sign convention, role, or AI write capability was introduced. ERD/UML unchanged.

## 4. Tests and results (Verified, this task)

`npm test`: **103/103 pass** (8 files): 87 pre-existing (M1 + M2 management + route suites) + 16 movement tests — mapper (type check, array/object join, rejects unknown types and malformed rows, reason trim, quantity preserved verbatim), surface (empty state, rendered-field audit incl. no purchase/reference text, no write controls), query layer (global ordering `movement_datetime DESC, movement_id DESC`; per-product `.eq("product_id", …)` scoping; error status on a malformed row instead of a partial list), and route (all four roles render; empty/error states; sensitive fields absent). `npm run typecheck`: clean. `npm run lint`: clean. `git diff --check`: clean.

**Live-database statement:** no live query was executed in this milestone. The query path (RLS table read via the cookie-bound server client) is the identical pattern as the M1 product reads, and its RLS-policy basis is verified from the migration files; it was not exercised against the deployed database here and that is **not claimed**.

## 5. Limitations and boundaries

- Recorder labels resolve only where the caller's RLS permits reading the recorder's `user_account` row (Owner/Manager see all; Staff/Cashier see their own + the generic label otherwise). Attribution is best-effort by design and never blocks or errors the list.
- Global list is capped at 100 rows (no pagination in this milestone; the approved inventory is ~30–50 products with no movements yet).
- No migration, INSERT/UPDATE/DELETE, RPC write, service-role read, quantity mutation, credential change, or deployment occurred. All pre-existing M1/M2/S-1 changes, reports, screenshots, and tests preserved (27 working-tree entries, same set plus this milestone's files). No staging, commit, or push.

**STOP.** Read-only movement history is implemented and verified for review. The write workflow awaits owner decisions U-1…U-5 and the M2 migration landing + rehearsal.
