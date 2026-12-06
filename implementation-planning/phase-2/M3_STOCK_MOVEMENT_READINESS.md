# M3 — Stock Movement and Adjustment: Implementation Readiness Assessment

**Status:** read-only assessment. No application change in this phase; the smallest safe implementation scope is identified for Stage 3.
**Sources:** RDR V1.0 (`Stockwise_Requirements_Definition_Report.pdf`, FR-031…047, BR-01…13), migrations `20261204130000` (schema), `20261204130200` (guards/triggers), `20261204130400` (RLS), `20261204140000` (product-write grant), M2 migrations `20261206090000/01` (prepared, **not applied**), `src/lib/auth/roles.ts`, M1/M2 reports.
**Label key:** **Verified** (read in this task), **Derived**, **Unresolved** (owner decision), **Blocker**.

No secret values appear here.

---

## 1. Verified findings

### 1.1 Schema (`stock_movement`, migrations)

| Field | Definition |
|---|---|
| `movement_id` | bigint identity PK |
| `product_id` | NOT NULL, FK `product` restrict |
| `sale_id` | nullable FK `sale`; CHECK `(movement_type='sale') = (sale_id IS NOT NULL)` (RA-4) |
| `movement_type` | CHECK in `('received','damaged','missing','adjustment','sale')` |
| `quantity` | `integer NOT NULL` — **no CHECK on sign or zero** |
| `movement_datetime` | NOT NULL |
| `reason` | nullable, but CHECK requires it for `adjustment` (FR-042/BR-11) |
| `supplier`, `purchase_cost`, `reference_number` | nullable, but CHECK requires all three for `received` (FR-039…041) |
| `recorded_by` | NOT NULL FK `user_account` — every movement has a human recorder (FR-043) |

Related entities:
- `inventory_count` (session: date + recorder) → `count_line` (per-product `system_quantity`, **nullable**, `counted_quantity` NOT NULL, `difference` generated `counted - system`).
- `inventory_adjustment`: `reason NOT NULL`, links a `count_line`, has `authorized_by`.
- `correction`: exactly one of `target_sale_id` / `target_movement_id` (XOR check).
- `authorization`: `status` CHECK in `('pending','approved')` **only** (no rejected state — G-10/G-26); `request_type` includes `'inventory adjustment'`; `target_ref` is free text (no FK to a movement).
- `audit_log`: append-only (trigger-verified); M2 payload columns are additive and M2-scoped (product create/update only).

### 1.2 Access (Verified from RLS + `roles.ts`)

- **View movement history** (`stock_movement`, `inventory_count`, `count_line`): `SELECT` policy `…_select_active_account` — **all four roles** while the account is active. Grants: `SELECT` to `authenticated`.
- **Adjustments, corrections, authorizations, audit trail**: **Owner/Manager only** (`is_owner_or_manager()`).
- **Record movements (application permission, `roles.ts`):** `stock.record` = Owner, Manager, Inventory Staff (FR-013/FR-043). Cashier has no `stock.record`.
- **No write path exists:** the RLS header documents the deliberate Phase-1 position — business writes have *no* client INSERT/UPDATE policies and are deferred to atomic SECURITY DEFINER functions. Those functions **do not exist** for movements. No trigger maintains `product.recorded_quantity` from a movement either.

### 1.3 Requirements (Derived from the RDR)

- FR-031/032: current quantity displayed; quantity updates when a movement is recorded.
- FR-035…038: received/damaged/missing/adjustment are all recorded as movements.
- FR-039…041: received entries carry product, quantity, date, supplier, purchase cost, reference number.
- FR-042: adjustments require a reason.
- FR-043: each movement records the user account that recorded it.
- **FR-018: authorization by Owner or Manager is required *before* an inventory adjustment is applied** — the ordering is explicit ("before … is applied"), derived from the requirement wording, and the §3.1.5 preamble confirms adjustments are among the FR-018 controlled actions. FR-019/020/021 follow the same pattern (refunds; corrections/cancellations; product-info changes).
- FR-033/034: counts record quantities; the difference is shown — the count schema leaves `system_quantity` **nullable**, so a count line may exist without a recorded system value; nothing in the RDR text read resolves when `system_quantity` may be NULL.

### 1.4 M2 quantity protection (Verified from the prepared migrations)

The prepared Phase A `update_product` re-asserts `recorded_quantity` from the locked row, and Phase C revokes direct `INSERT, UPDATE`. **Neither is applied to the live database.** Until then, the current direct-update grant still lets Owner/Manager/Staff write `recorded_quantity` with no movement/audit — the M2 write path and any future M3 write path are therefore not yet enforceable in the live DB. A movement RPC must lock the product row and update quantity + insert movement + audit in one transaction; that function **does not exist in any migration**.

---

## 2. Unresolved owner decisions

| ID | Question | Why it blocks the write flow |
|---|---|---|
| **U-1 Sign convention** | Does `quantity` store a signed delta (received +n, damaged/missing/sale −n) or always a magnitude with the type implying direction? | Neither the schema nor the RDR text read defines it; FR-032 says "update the recorded quantity" without a sign rule. A write RPC cannot sum quantity without this. |
| **U-2 Pending-approval representation** | Where does a *pending* adjustment wait before FR-018 authorization? | `authorization` has `pending/approved` but `target_ref` is free text with **no FK** to a movement; `stock_movement` has no authorization/status field. The schema cannot represent "adjustment requested but not yet authorized," so the FR-018 "before applied" ordering cannot be enforced as drawn. |
| **U-3 Adjustment atomicity trigger** | What applies an approved adjustment? | `inventory_adjustment` links only to a `count_line`; nothing connects an approved `authorization` row to a movement + quantity write. The atomic trigger point (count approval? authorization approval?) is not in any source read. |
| **U-4 `system_quantity` nullability** | When may a count line have no system quantity? | `count_line.system_quantity` is nullable with `difference` generated over it; FR-034 assumes a difference exists. Count-write flow implications are unresolved. |
| **U-5 Movement-history field exposure** | May Cashier see `supplier` / `purchase_cost` / `reference_number` in movement history? | RLS grants all fields to all active accounts (verified), so the API boundary cannot distinguish; the sensitivity rule (cf. M2's R-1/R-4 and NFR-033) is undecided for movements. |

## 3. Implementation blockers (for the write workflow)

- **B-M3-1** U-1…U-3 above: sign, pending-approval representation, and the atomic approval trigger are all absent from approved sources — inventing any of them would be a new business rule.
- **B-M3-2** No `record_movement`-style function exists; creating it requires a design cycle (this milestone's Stage-1 task explicitly minimal-scopes reads first).
- **B-M3-3** M2 Phase A/C migrations are **not yet applied**; a movement write RPC's quantity-protection contract depends on them landing first (and their rehearsal).
- **B-M3-4** `authorization`'s no-rejected-state design (G-10/G-26) means a refused adjustment has no representation; operational handling must be decided, not assumed.

---

## 4. Smallest safe scope (recommended for Stage 3)

**Read-only implementation only — fully supported by a verified RLS path today, no migration needed:**

1. **Global movement history** (`/inventory/movements`): movements newest-first for any active account (`product.view`, matching `stock_movement_select_active_account`); columns: product, movement type, quantity, recorded-by attribution, datetime, reason/reference where present.
2. **Per-product movement history** on the existing detail page (`/inventory/[productId]`): same fields, scoped to the product.
3. **Empty state** when no movements exist (table empty; product table is currently empty of movements by construction).
4. **Role gating:** all four roles may open it (RLS-verified); the page server-checks `product.view` like M1. `supplier`/`purchase_cost`/`reference_number` are **hidden in the UI for every role** in this milestone (the safest reading of the unresolved U-5; the underlying RLS grant is documented, not exploited) — flip point noted for the owner.
5. **No count/adjustment/authorization reads** in this milestone: those tables are Owner/Manager-only and belong to the write workflow's design cycle; mixing them in would presuppose U-2/U-3.

**Out of this scope (documented, not implemented):** any movement/adjustment/count write form or RPC, sign conventions, approval queues, count sessions, correction flows, positive/negative conventions, and any change to ERD/UML.

---

## 5. Stop condition

Assessment complete. Stage 3 may proceed with §4 only; the write workflow awaits owner answers to U-1…U-5 plus B-M3-3 (M2 migration landing) and a function-design cycle. No database, migration, credential, or deployment action was taken in this task.
