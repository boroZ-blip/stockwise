# M2 — Product Management Write-Path Design & Readiness (with M2.1 approved revision)

**Status:** design only — no application code, migration, policy, grant or database record was changed. M2.1-approved decisions D-1…D-14 are marked **APPROVED** below; the security-hardened architecture, sensitive-field read design, exact migration plan and credential checklist are in `M2_1_SECURITY_HARDENING_AND_READINESS_REPORT.md`. Implementation remains blocked until that report is approved and credential rotation (S-1) is complete.
**Baseline:** branch `phase-1.5-final-review`, HEAD `c3b0f33e371ab1ffd8a1c196a8b9ff80796fcb07`, working tree contains only the untracked M1 files/reports and this document.
**Scope:** create product, edit product information, role/field permissions, price-change protection, audit trail, plus the exact database/priviledge changes needed so the application cannot bypass the rules.

Label key: **Verified** (read or executed in this task), **Derived** (reasoned from verified sources), **Assumption** (documented choice), **Unresolved** (needs an owner decision), **Blocker** (cannot proceed safely without a decision or a schema change).

---

## 1. Authoritative sources inspected

| Source | What was read | Result |
| --- | --- | --- |
| `Stockwise_Requirements_Definition_Report.pdf` (V1.0 Final, 36 pp) | FR-010…FR-030 (§3.1.2–§3.1.3), FR-031…FR-046 (§3.1.4–§3.1.6), FR-093…FR-098 (§3.1.13), NFR-032/033, NFR-044, Table C.1 (BR-01…BR-12), Appendix D | Text extracted directly from the PDF for this report (**Verified**) |
| `ERD_Documentation.pdf` (V1.1) | §4.1 Authorization, §4.2 AuditLog, §4.12 Product, G-7, G-24, G-25, G-26 | **Verified** |
| `UML_DocumentationFinal.pdf` (revised 2026-12-04) | §4.4 `activity_stock_flow`, §4.6 `sequence_authorization`, §6.2 open questions | **Verified** |
| `supabase/migrations/20261204130000_initial_schema.sql` | `product`, `audit_log`, `authorization`, `stock_movement`, indexes | **Verified** |
| `supabase/migrations/20261204130200_functions_and_guards.sql` | `current_app_role`, `is_active_account`, `is_owner_or_manager`, `can_manage_products`, `enforce_price_change_authorization`, `enforce_audit_log_append_only` | **Verified** |
| `supabase/migrations/20261204130400_rls_policies.sql` | all product policies, audit/authorization read policies, table grants | **Verified** |
| `supabase/migrations/20261204140000_grant_product_writes.sql` | `grant insert, update on public.product`, sequence grants | **Verified** |
| `src/lib/auth/roles.ts` | `PERMISSIONS`, role map, `PERMISSION_NOTES` | **Verified** |
| `src/app/inventory/page.tsx`, `src/app/inventory/[productId]/page.tsx`, `src/lib/inventory/queries.ts`, `src/components/inventory/*` | M1 read surface, component and query conventions | **Verified** |
| `src/lib/supabase/server.ts`, `src/app/login/actions.ts`, `src/app/access-recovery/*`, `src/components/ui/*` | server-action + `useActionState` + `Input`/`SubmitButton` patterns | **Verified** |
| `implementation-planning/phase-2/INVENTORY_READINESS_ASSESSMENT.md` | blockers B-1…B-5, B-9, discrepancies A-1…A-5, U-2…U-4, proposal P-4 | **Verified** (cross-checked against the migrations above; all still accurate) |
| `implementation-planning/phase-2/M1_INVENTORY_READ_SURFACE_REPORT.md` | M1 scope, omissions, permission decisions | **Verified** |
| `design-reference/figma/screenshots/i03-add-product.png`, `i04-edit-product.png`, `m03-authorization.png`, `m06-audit-trail.png` | field order, buttons, audit labels, approval card content | **Verified** (viewed) |

**Derived:** the remote database matches these migrations — the five local versions were confirmed present in remote migration history in the earlier Phase 1 verification, and M1 reads work against the live project.

---

## 2. Existing schema and authorization findings

### 2.1 Table facts

**`product`** (**Verified**, initial schema):

| Column | Type | Constraint |
| --- | --- | --- |
| `product_id` | `bigint generated always as identity` | PK |
| `product_name` | `text` | NOT NULL (no length limit, no uniqueness) |
| `brand_name` | `text` | nullable |
| `variant` | `text` | NOT NULL |
| `selling_price` | `numeric(10,2)` | nullable, no `CHECK (>= 0)` |
| `cost` | `numeric(10,2)` | nullable, no `CHECK (>= 0)` |
| `recorded_quantity` | `integer` | NOT NULL, no `CHECK (>= 0)` |
| `low_stock_level` | `integer` | NOT NULL, no `CHECK (>= 0)` |
| `supplier` | `text` | nullable |

There is **no** `updated_at`, `updated_by`, `created_at`, `status`, `deleted_at` or version column, and **no unique constraint** on `(product_name, brand_name, variant)` (**Verified**). Index `product_name_idx` on `lower(product_name)` exists.

**`audit_log`** (**Verified**): `log_id`, `user_id uuid NOT NULL → user_account`, `action_type text NOT NULL` (free text, no CHECK), `action_ref text` nullable, `actor_context text NOT NULL CHECK (human | ai_assisted)`, `action_datetime timestamptz NOT NULL`. Append-only trigger `audit_log_append_only` rejects UPDATE/DELETE for any JWT-bearing session; RLS read policy `audit_log_select_owner_manager`; grant is **`select` only** — no client INSERT path exists.

**`authorization`** (**Verified**): `authorization_id`, `authorizing_account uuid NOT NULL → user_account`, `request_type text NOT NULL CHECK (inventory adjustment | refund | correction | price change | product change)`, `target_ref text`, `request_datetime NOT NULL`, `decision_datetime nullable`, `status text NOT NULL default 'pending' CHECK (pending | approved)`.

Notable consequences (**Verified** from the DDL):
- There is **no requester/initiator column**. The ERD/UML sequence says "record requester and target (FR-094)", but the schema cannot store who asked.
- `authorizing_account` is **NOT NULL**, so a *pending* request must already name its approver.
- There are **no proposed-change values** and **no product FK**; `target_ref` is free text (ERD G-25).
- There is **no rejected/denied/withdrawn** state (ERD G-10/G-26), so a declined request can only remain pending forever.
- No client INSERT grant and no write policy exist, so an approval queue cannot be written today.

### 2.2 Write path as it exists today

**Verified** in `20261204130400_rls_policies.sql` and `20261204140000_grant_product_writes.sql`:

| Privilege | State |
| --- | --- |
| `grant select on product to authenticated` | present |
| `grant insert, update on product to authenticated` | **present** |
| `grant usage, select on all sequences to authenticated` | present |
| `product_select_active_account` | SELECT for any active account |
| `product_insert_managers` | INSERT when `can_manage_products()` (Owner, Manager, Inventory Staff) |
| `product_update_managers` | UPDATE when `can_manage_products()` |
| DELETE policy on product | none |
| `enforce_price_change_authorization` | `BEFORE UPDATE` trigger; blocks `selling_price`/`cost` changes unless `is_owner_or_manager()`; allows everything when `auth.uid()` is NULL |

Consequences (**Verified**):
- Any Owner, Manager or Inventory Staff member can PATCH `product` through PostgREST and set **`recorded_quantity`** to any integer — no movement, no audit, no attribution (readiness blocker **B-1**).
- The same roles can change `product_name`, `brand_name`, `variant`, `low_stock_level`, `supplier` with **no Owner/Manager authorization record**, which FR-021 and BR-05 require (blocker **B-2**).
- The price trigger is UPDATE-only, so the **same staff role can INSERT a product with any `selling_price`/`cost`** (blocker **B-2**, asymmetry).
- No audit row is ever written for a product change; the application cannot write one even if it wanted to (no INSERT grant/policy).

### 2.3 What the approved requirements actually say

Quoted from the RDR text extracted for this report (**Verified**):

- **FR-013** — Inventory Staff accounts "maintain product and stock records, with access to the **product management** and stock movement functions required by their responsibilities."
- **FR-015** — "prevent a staff account from changing the recorded selling price or cost of a product **unless the change is authorized by an Owner or Manager account**."
- **FR-016** — staff may not delete important business records.
- **FR-021** — "require authorization by an Owner or Manager account **before a change is applied to recorded product information**."
- **FR-023/024** — product stores name, brand, variant, selling price, cost, quantity, supplier; each variant is its own record.
- **FR-025…FR-028** — an authorized user may add a product by entering the required information and saving it, and may select an existing product and edit its recorded information; saved changes are reflected in later transactions and reports.
- **FR-094** — record the user account that **authorized** each sensitive action, including stock adjustments, refunds, **price changes**, and corrected records.
- **FR-096** — audit trail lets an authorized user review which account **recorded or authorized** a sales, stock, or **pricing** action, and when.
- **FR-097/098** — protect records from unauthorized deletion; preserve original values of a corrected entry with the authorizing account.
- **NFR-033** — prices, costs, sales and inventory information are sensitive.
- **NFR-044** — follow the business's approval rules for refunds, stock adjustments and **product changes**.
- **BR-05/BR-06** — stock adjustments, refunds, corrected records, price changes and product changes require Owner **or** Manager authorization; Owner and Manager both have full access to controlled functions.
- **BR-01/BR-02** — variants are tracked separately; low-stock levels are per product.

**Derived:** there are two genuine conflicts between the approved text and the implementation, not merely omissions:
1. FR-015 says a staff price/cost change is allowed **when authorized**, but the trigger has no authorization path and denies unconditionally. The implementation is *stricter* than the requirement and cannot represent the approved case.
2. FR-021 requires approval **before** a product-information change is applied, but the policies let staff apply it immediately. The implementation is *weaker* than the requirement.

**Unresolved (at M2 time):** which side to follow. §10 makes this decision D-2/D-7 explicit rather than guessing. **M2.1: D-2/D-7 APPROVED** — staff changes deferred; see the M2.1 report §1.

### 2.4 Role/permission implementation

**Verified** in `src/lib/auth/roles.ts`:

| Permission | Owner | Manager | Cashier | Inventory Staff |
| --- | --- | --- | --- | --- |
| `product.view` | ✓ | ✓ | ✓ | ✓ |
| `product.manage` | ✓ | ✓ | — | ✓ |
| `product.price.change` | ✓ | ✓ | — | — |
| `audit.view` | ✓ | ✓ | — | — |

**Verified:** the database helpers mirror this — `can_manage_products()` = Owner/Manager/Inventory Staff; `is_owner_or_manager()` = Owner/Manager. `product.price.change` is **not used by any database object today**; only the trigger's Owner/Manager check exists.

**Derived:** an RPC is the only place where the three concepts can be reconciled: `can_manage_products()` for descriptive fields, `is_owner_or_manager()` for price/cost, and a future authorization record for staff-initiated price changes.

---

## 3. Product creation workflow (proposed)

### 3.1 Who may create

| Option | Roles | Requirement fit | Recommendation |
| --- | --- | --- | --- |
| A | Owner, Manager, Inventory Staff | FR-013 ("product management") + FR-025 ("authorized user") | **Not in M2** — FR-021/BR-05 require approval the schema cannot record |
| B | Owner, Manager only | FR-021, BR-05, FR-015/BR-06 | **Recommended for M2** |

**Recommended (Option B):** the M2 `create_product` RPC requires `is_owner_or_manager()`. Inventory Staff remain **read-only** on product records until the approval model exists (§5.3 gaps G-2…G-5). This is narrower than FR-013 in the short term and must be recorded as a deliberate, owner-approved narrowing, not a silent one.

### 3.2 Fields each role may provide

| Field | Owner/Manager (M2) | Inventory Staff (M2) | Rule source |
| --- | --- | --- | --- |
| `product_name` | required | — (read-only) | FR-023, NOT NULL |
| `brand_name` | optional | — | FR-023, nullable |
| `variant` | required | — | FR-023/024, NOT NULL |
| `selling_price` | optional (nullable) | — | FR-023, NFR-033; setting it is a price decision (BR-05) |
| `cost` | optional (nullable) | — | same |
| `low_stock_level` | required | — | FR-044, NOT NULL, BR-02 |
| `supplier` | optional | — | FR-023, nullable, free text |
| `recorded_quantity` | **not accepted** — always `0` | — | FR-032/043, blocker B-9 (see §3.6) |

The RPC **must not have a quantity parameter**, so no client payload can create a product with stock. The application cannot "submit a different payload" to get one, because no such parameter exists and the direct table INSERT grant is removed.

### 3.3 Price and cost protection on creation

**Verified:** the price trigger fires on UPDATE only, so creation currently has **no price protection**. The RPC closes this by requiring `is_owner_or_manager()` for the whole create call — acceptable because only approvers create in M2. If staff creation is later approved (D-1), the RPC must reject a payload whose `selling_price`/`cost` is non-null unless the actor is Owner/Manager, and staff-created products would need price left empty (nullable in schema) until an approver sets it.

### 3.4 Validation (server-side, inside the RPC and mirrored in the form)

**Derived from the DDL + RDR; nothing here is a new business rule:**

| Input | Rule |
| --- | --- |
| `product_name` | trimmed, non-empty, ≤ 120 chars (UI limit; DB is unbounded text) |
| `variant` | trimmed, non-empty, ≤ 120 chars |
| `brand_name`, `supplier` | trimmed; empty string stored as NULL; ≤ 120 chars |
| `selling_price`, `cost` | nullable; if present, `numeric(10,2)`, `>= 0`, `<= 99,999,999.99` (numeric(10,2) capacity), max two decimals |
| `low_stock_level` | integer, `>= 0`, `<= 2,147,483,647` |
| unknown fields | ignored/rejected by the RPC signature |
| `recorded_quantity` | not accepted |

**Assumption:** `>= 0` for prices and the threshold is not drawn as a CHECK in the ERD; it is a validation choice, flagged here as A-1 rather than added as a new database constraint. If the owner wants it enforced in the database, that is a migration decision (no source mandates it).

**Duplicate/similar products:** the RDR defines **no** duplicate-detection, uniqueness or similarity rule; ERD §4.12 has no unique constraint; BR-01 only requires variants to be separate records (**Verified**). Therefore:
- **No blocking rule** is designed, and no merge/duplicate concept is invented.
- **Optional (Unresolved D-10):** a non-blocking "a product with this name and variant already exists" warning can be computed with `lower(product_name) = lower($1)` using the existing index. It never blocks a save. Without owner approval it is omitted.

### 3.5 Actor identification

`auth.uid()` from the caller's Supabase JWT (cookie session) is the only actor source. The RPC takes **no** user id parameter. It additionally requires `is_active_account()` so a deactivated account with a still-valid JWT cannot write (FR-008/FR-009). `user_account` is joined only to confirm existence and active status; the FK on `audit_log.user_id` then guarantees attribution.

### 3.6 Initial quantity (I03's "Initial Quantity") — D-8 APPROVED (blocker B-9 closed by decision)

I03 draws an "Initial Quantity" field, and `recorded_quantity` is NOT NULL. There is no safe representation for a non-zero initial quantity today:
- A `received` movement **must** carry supplier, purchase cost and reference number (`stock_movement_received_details` CHECK), and the create form has no reference/receipt number.
- An `adjustment` movement **must** carry a reason and, per FR-018/BR-05, Owner/Manager authorization.
- Writing `recorded_quantity` directly is exactly the unsafe path blocker B-1 describes.

**Recommended:** create the product with `recorded_quantity = 0` and stock it through the received-stock movement workflow when that exists. Consequence: I03 deviates from Figma (no initial quantity field); FR-026 is still satisfied (the product and its recorded quantity, 0, appear in inventory). If the owner wants an initial quantity in M2, the create RPC must accept a quantity **and** write a movement with the required received-details, which needs fields the screen does not draw — a separate decision.

### 3.7 Audit on creation (D-9/D-12 APPROVED)

One `audit_log` row in the same transaction (**proposed event label** `Product Created`, `action_ref = 'product:<id>'`, `actor_context = 'human'`, `user_id = auth.uid()`, `action_datetime = now()`). `Product Created` is **not** among the labels drawn in ERD §4.2 / Figma M06 (which shows "Product Updated") — `action_type` has no CHECK, so this needs **design sign-off, not a migration** (Unresolved D-9).

### 3.8 If the audit write fails

The audit INSERT is inside the same function, so any failure raises and the whole transaction rolls back: **no product row is created** and the caller receives an error. There is no partial-success path and no "product exists but is unaudited" state. The UI must say "The product could not be saved. Nothing was created." (never a success message).

---

## 4. Product editing field-permission matrix

Legend: **Read** = who may select the column through RLS today; **Change** = who may change it under the M2 recommendation; **Price perm** = `product.price.change` / `is_owner_or_manager()` required; **Domain** = Product Management (product record) or Inventory Movement (stock); **Audit** = audit record required.

| Field | Read (current RLS) | Change in M2 | Price perm | Domain | Audit record |
| --- | --- | --- | --- | --- | --- |
| `product_name` | all active accounts | Owner, Manager | no | Product Management | yes |
| `brand_name` | all active accounts | Owner, Manager | no | Product Management | yes |
| `variant` | all active accounts | Owner, Manager | no | Product Management | yes |
| `selling_price` | all active accounts (API); UI hides from Cashier | Owner, Manager | **yes** | Product Management | yes (price change, FR-094) |
| `cost` | all active accounts (API); UI hides from Cashier | Owner, Manager | **yes** | Product Management | yes (price change, FR-094) |
| `recorded_quantity` | all active accounts | **nobody, through this workflow** | n/a | **Inventory Movement only** | movement row + audit (M3) |
| `low_stock_level` | all active accounts | Owner, Manager | no | Product Management (per-product threshold, FR-044) | yes |
| `supplier` | all active accounts | Owner, Manager | no | Product Management | yes |

### 4.1 `recorded_quantity` — explicit separation

- It is **not** an editable product field. The edit form has no quantity input (I04 draws one — deviation, D-13), the RPC has no quantity parameter, and the table UPDATE/INSERT privilege is revoked (§5.4).
- Quantity changes belong to the **stock movement** workflow: `stock_movement` row (type `received` / `damaged` / `missing` / `adjustment` / `sale`), `recorded_by`, `movement_datetime`, and `product.recorded_quantity` updated in the same transaction. Adjustments additionally need a reason (FR-042/BR-11) and Owner/Manager authorization (FR-018/BR-05).
- The product edit and the stock movement must never be one form. The edit audit describes *information* changes; a movement audit describes *quantity* changes with a reason/type.

**Derived:** with this split, blocker B-1 is structurally closed for the product-edit path. It reopens only when a movement RPC is added, which must then carry its own authorization and audit.

### 4.2 Why staff are read-only in M2

FR-021/BR-05 require approval before a product-information change is applied, and the schema (§5.3) cannot record a requester, proposed values, a rejection, or let the requester see status. Until those exist, letting staff write product information would either (a) violate FR-021, or (b) pretend an approval happened. Restricting writes to the two approver roles keeps every applied change FR-021-compliant by construction. **Unresolved D-1/D-2** ask the owner to confirm.

---

## 5. Secure database write architecture

### 5.1 Recommended shape: two `SECURITY DEFINER` RPCs, no client table writes

```
authenticated (JWT cookie)
   │  POST /rest/v1/rpc/create_product | /rpc/update_product   (anon key only)
   ▼
public.create_product(...) / public.update_product(...)      SECURITY DEFINER
   │  1. actor  := auth.uid()          (no parameter)
   │  2. active account + role checks
   │  3. field-level checks on the values that actually changed
   │  4. row lock / read current values
   │  5. write product (never recorded_quantity)
   │  6. write audit_log (same transaction)
   ▼
one PostgreSQL transaction: both rows or neither
```

**Verified:** SECURITY DEFINER functions owned by the migration role bypass RLS, so the function must perform its own authorization; this matches the architecture already prescribed in Phase 0/Phase 1 and the readiness report (P-4).

### 5.2 Proposed function signatures (sketch, not applied)

```sql
-- Creation: no quantity parameter, no actor parameter.
-- M2.2 hardening consistency: pinned search_path is pg_catalog with fully
-- qualified references (not public, pg_temp), and the edit function takes the
-- expected timestamp. See M2.1 §3 and M2.2 §3.
create function public.create_product(
  p_product_name    text,
  p_brand_name      text,
  p_variant         text,
  p_selling_price   numeric,
  p_cost            numeric,
  p_low_stock_level integer,
  p_supplier        text
) returns bigint
language plpgsql security definer set search_path = pg_catalog;

-- Editing: the full editable set; the function derives which values changed.
create function public.update_product(
  p_product_id      bigint,
  p_product_name    text,
  p_brand_name      text,
  p_variant         text,
  p_selling_price   numeric,
  p_cost            numeric,
  p_low_stock_level integer,
  p_supplier        text,
  p_expected_updated_at timestamptz
) returns void
language plpgsql security definer set search_path = pg_catalog;
```

Why a full replacement rather than a patch object:
- The edit form submits every editable field, so the server can compare against the stored row and **recompute** the changed set. A client-supplied "changed fields" list is never trusted, which is the "different payload" bypass the brief asks about.
- It keeps the SQL signature explicit and typed; no `jsonb` blob can smuggle `recorded_quantity`.
- A jsonb patch is a reasonable alternative if field-level partial updates become necessary; it would require an allow-list inside the function.

Rules inside `update_product` (**proposed**):

1. `v_actor := (select auth.uid())`; raise `42501` if NULL or `not is_active_account()`.
2. `select … from product where product_id = p_product_id for update`; raise `P0002` if not found (the app maps it to the 404 state). The row lock serialises concurrent edits.
3. Role check: `is_owner_or_manager()` required in M2 (see D-1/D-2 for later staff edits).
4. Compare `new is distinct from old` per field to build `changed_fields`.
5. If `selling_price` or `cost` is in `changed_fields` and `not is_owner_or_manager()` → `42501` (redundant with the trigger, intentional defence in depth).
6. `recorded_quantity` is not in the UPDATE statement at all.
7. `update product set …` only the fields supplied.
8. Insert the audit row (§6).
9. Any exception rolls back both statements.

`create_product` follows the same shape, with `is_owner_or_manager()`, the §3.4 validation, `recorded_quantity = 0` hard-coded, and a `Product Created` audit row.

### 5.3 Return and error contract

**Recommended:** raise exceptions with stable SQLSTATEs and user-safe messages; PostgREST returns them as a JSON error the server action maps to field errors.

| Condition | SQLSTATE | UI mapping |
| --- | --- | --- |
| not signed in / inactive | `42501` | redirect to `/login` or generic failure |
| role not permitted | `42501` | "Only an Owner or Manager can change product information." |
| price/cost without authorization | `42501` | "Changing the selling price or cost requires Owner or Manager authorization." |
| validation failure | `22023` | field-level message under the input |
| product not found | `P0002` | not-found state |
| concurrent modification (if adopted) | `40001` | "This product changed while you were editing; reload and try again." |

Alternative considered and rejected: returning `{ok:false, code}` from a `jsonb` result makes errors silent to the client's HTTP layer and is easier to ignore by accident; exceptions also guarantee rollback of the product write.

### 5.4 Closing the bypass — exact privilege/policy changes

**Required (Blocker B-1/B-2):** without these, a browser can still PATCH `product` directly and bypass every RPC rule.

```sql
-- 1. Remove the direct write privileges (the real gate: RLS cannot run without them).
revoke insert, update on public.product from authenticated;

-- 2. Remove the now-inert write policies so a future re-grant cannot silently reopen them.
drop policy product_insert_managers on public.product;
drop policy product_update_managers on public.product;

-- 3. Keep the read policy unchanged.
--    product_select_active_account remains as-is.
```

Notes (**Derived**):
- `revoke … on public.product` does not affect `select`; M1 keeps working unchanged.
- `grant usage, select on all sequences` can stay: `chat_session` inserts still need sequences, and the product sequence is only used by the definer function.
- The price trigger stays as a third layer; it is not sufficient alone (INSERT and staff descriptive edits).
- `anon` already has no grants.
- No RLS policy is weakened; no table/column is added by this step.

Then:

```sql
revoke all on function public.create_product(text,text,text,numeric,numeric,integer,text) from public;
revoke all on function public.update_product(bigint,text,text,text,numeric,numeric,integer,text) from public;
grant execute on function public.create_product(...) to authenticated;
grant execute on function public.update_product(...) to authenticated;
```

`audit_log` needs **no** new grant: the definer function writes it, and `audit_log_select_owner_manager` continues to gate reading.

### 5.5 Optional structural hardening for quantity (M3, not M2)

When the movement RPC arrives, an additional guard can make direct quantity writes impossible even for a future mistaken grant:

```sql
-- sketch only: movement RPC sets a transaction-local flag, the guard requires it
create function public.reject_product_quantity_write() returns trigger …
  if new.recorded_quantity is distinct from old.recorded_quantity
     and coalesce(current_setting('stockwise.quantity_write', true), '') <> 'movement' then
    raise exception 'recorded_quantity changes only through a stock movement' using errcode = '42501';
  end if;
```

A PostgREST client cannot issue `set local`, so only the definer movement function can satisfy it. **Not proposed for M2**, because M2 does not write quantity at all; recorded as the M3 follow-up so the design is not lost.

### 5.6 What the application cannot bypass

| Attack | Result under this design |
| --- | --- |
| PATCH `/rest/v1/product` as Inventory Staff | `permission denied` (grant revoked) |
| INSERT product with a price as Inventory Staff | `permission denied` |
| Call `create_product` with an extra `recorded_quantity` field | parameter does not exist; PostgREST rejects unknown argument |
| Call `update_product` with someone else's `user_id` | no such parameter; actor is `auth.uid()` |
| Call the RPC while deactivated | `42501` (`is_active_account()`) |
| Change price as staff via RPC | `42501` (function check + existing trigger) |
| Write audit with a forged actor | no INSERT grant; only the definer function writes |
| Update/delete audit rows | `audit_log_append_only` trigger (`42501`) |
| Send a "patch" that omits a field to avoid a price check | the function compares stored vs submitted; price fields are always supplied by the edit form, and the trigger fires on any actual change |

**Assumption A-2:** the RPC is invoked with the anon/publishable key and the user's cookie session, never a service-role key; the service-role key remains unused by the application.

---

## 6. Audit design

### 6.1 What exists

`audit_log` (**Verified**) can record exactly: **who** (`user_id`), **what kind** (free-text `action_type`), **a reference** (`action_ref`), **context** (`human`/`ai_assisted`) and **when**. It has no field-level or value-level payload.

Figma M06 draws entries `Sale Recorded`, `Stock Movement Recorded`, `Inventory Adjustment Recorded`, **`Product Updated`**, with role, reference label, date and a "Recorded" chip. **No "Product Created" label is drawn** (**Verified** by viewing M06 and ERD §4.2).

### 6.2 Proposed rows

| Action | `action_type` | `action_ref` | `user_id` | `actor_context` | `action_datetime` |
| --- | --- | --- | --- | --- | --- |
| Create | `Product Created` (**new label, D-9**) | `product:<product_id>` | actor | `human` | `now()` |
| Edit | `Product Updated` (**drawn in M06**) | `product:<product_id>` | actor | `human` | `now()` |

- One row per successful save (not one per field). **Derived:** FR-096 asks who recorded/authorized an action and when; one row per action satisfies it.
- **Actor:** `auth.uid()`; the authorizing account is the same person in M2 because only Owner/Manager can write. When staff-initiated changes arrive (M3), the requester and approver differ and the approval record — not the audit row — carries the approver (FR-094); the audit row keeps the actor.
- **`action_ref` format is not sourced** (ERD G-7: "no number format is sourced"). `product:<id>` is a proposal (D-12) so the feed can link and the human label can be rendered from the current product name; the alternative (store the product name) freezes stale text and loses the link.
- **Sensitive values:** selling price and cost are sensitive (NFR-033), but `audit_log` is readable only by Owner/Manager (`audit_log_select_owner_manager`), so storing them in a diff payload is acceptable; they must never be shown to Cashier/Inventory Staff (UI already hides them, and the audit table is not readable by them at all). No passwords, tokens or PII are involved in product records.

### 6.3 Schema gap — field-level before/after capture (M2.1: D-5 APPROVED, Option B)

The existing schema **cannot** record which fields changed or their previous values. FR-098 ("preserve the original recorded values of an entry that is corrected") has a dedicated `correction` table for sales/movements, but product edits have no equivalent and `audit_log` has no payload columns.

**Exact gap:** `audit_log` lacks `changed_fields`, `old_values`, `new_values` (or an equivalent immutable product-history table). Options:

| Option | Description | Cost | Recommendation |
| --- | --- | --- | --- |
| A | Single audit row, no diff (`Product Updated`, ref only) | no migration | Minimum FR-096 compliance; cannot answer "what changed" or recover a prior price |
| B | Add three nullable columns to `audit_log`: `changed_fields text[]`, `old_values jsonb`, `new_values jsonb` | additive migration; no policy change (same read rule) | **Recommended** |
| C | New `product_history` table | new table + policy + FK | Heavier; duplicates the audit concept; not recommended without an owner decision |

**Recommended B**, because price history is the evidence an owner needs after a mistaken price change, and `audit_log` is already Owner/Manager-only and append-only. **M2.1: Option B APPROVED as D-5**.

**Assumption A-3:** if B is rejected, M2 writes Option A rows and the report must state that before/after values are not retained.

### 6.4 Atomicity

Both the product write and the audit insert happen inside the single definer function call, which PostgREST runs as one transaction. The audit write cannot be deferred or backgrounded, and a failure aborts the product change (§3.8). Nothing in the design writes the product from the application and the audit separately.

**Verified:** `audit_log_append_only` does not block INSERT, so the definer path is not obstructed; the real constraint is the missing INSERT grant, which the definer bypasses by owning the table.

---

## 7. Proposed UI workflows

### 7.1 Create Product (I03 reference)

- **Entry point:** the I01 "+" action in the `AppShell` header `action` slot (M1 omitted it because there was no destination). Permission: `product.manage`; the button is not rendered otherwise, and the route itself re-checks the permission and the RPC re-checks again.
  **Cashier never sees it** (no `product.manage`); a direct URL returns the existing `AccessRestricted` card.
- **Route:** `/inventory/new` (server page + `"use client"` form). Not `/inventory/[productId]/new`, which would collide with the id route.
- **Fields (I03 order, quantity removed):** Product Name (required), Brand, Variant (required), Selling Price, Cost, Low-Stock Threshold (required), Supplier. `Input` from `src/components/ui/input.tsx`; currency fields use `inputMode="decimal"` with a `₱` prefix rendered outside the input (the component does not support a prefix), numeric quantity-style field for the threshold.
- **No "Initial Quantity" field** (D-8): replaced by a hint — "Stock is added through received stock movements, not here."
- **Permission-aware behaviour:** for an Inventory Staff visitor (if D-1 ever allows creation) price/cost are disabled with explanatory text, not silently dropped; in M2 staff cannot open the form at all.
- **Validation:** inline per-field messages after submit (server returns field errors), `aria-invalid`, `role="alert"` summary at the top; the form keeps entered values on failure.
- **Submission:** server action `createProduct` (zod) → `supabase.rpc("create_product", …)` → on success `redirect("/inventory/<id>?created=1")`; on error map SQLSTATE/message to the form. `SubmitButton` pending label "Saving…".
- **Success:** the detail page renders a one-time `role="status"` success card ("Product saved.") driven by the search param, in the existing success tint. No toast infrastructure is added.
- **Buttons:** "Cancel" (returns to `/inventory`) and "Add Product" (primary), matching I03; placed inline after the last field so the 80 px bottom navigation is never covered. This is a documented deviation from I03's fixed bottom bar.

### 7.2 Edit Product (I04 reference)

- **Entry point:** an "Edit Product" secondary button on `/inventory/[productId]`, visible only when `product.manage` **and** the role may write (M2: Owner/Manager). Placed under the Product Information card, before any future destructive area. The M1 page currently has no actions, so this adds exactly one.
- **Route:** `/inventory/[productId]/edit` (server page loads the product and 404s like M1; form is a client component).
- **Fields:** I04 order — Product Name, Brand, Variant, Selling Price, Cost, Low-Stock Threshold, Supplier. **No Initial Quantity** (D-13 deviation from I04, required by the brief and B-1). A read-only "Current Stock" summary with a link to the future movement screen replaces it, so quantity is visible but not editable.
- **Editable vs read-only by role:** Owner/Manager edit everything above; when staff editing is approved later, descriptive fields become editable and price/cost render read-only with a note. The server enforces the same split regardless of what the browser submits.
- **Validation:** identical rules to creation.
- **Submission:** server action `updateProduct` → `update_product` RPC → `redirect("/inventory/<id>?updated=1")`; validation and authorization errors render inline; not-found renders the M1 not-found state.
- **Buttons:** "Cancel" and "Save Changes" (I04), same placement convention as create.
- **Concurrent edit:** D-11 **APPROVED** — the form submits the `updated_at` it loaded (opaque string) and the RPC raises `40001` on mismatch. The write uses the monotonic `greatest(clock_timestamp(), stored + interval '1 microsecond')` expression (M2.2 §3); identical-value submissions are no-ops with no audit row (M2.2 §5).

### 7.3 Consistency

Both screens reuse `AppShell`, `Input`, `SubmitButton`, `ProductStatus` and the existing tokens; the header uses the M1 back-link pattern (chevron + "Inventory"/product name) rather than a new shell header variant. No new design tokens, no new navigation entries.

---

## 8. Required migration and policy changes

**Nothing below has been applied.** Proposed order and exact effects:

| # | Change | Type | Why |
| --- | --- | --- | --- |
| M-1 | `revoke insert, update on public.product from authenticated` | privilege | closes the direct PostgREST write path (B-1/B-2) |
| M-2 | `drop policy product_insert_managers` / `product_update_managers` | policy (removal) | removes dormant write policies so a future grant cannot reopen the hole; read policy untouched |
| M-3 | `create function public.create_product(...)` | function | atomic creation + audit, role/field checks |
| M-4 | `create function public.update_product(...)` | function | atomic edit + audit, price check, no quantity |
| M-5 | `revoke all on function … from public; grant execute … to authenticated` | privilege | least privilege on both RPCs |
| M-6 | *(D-5, APPROVED)* `alter table audit_log add column changed_fields text[], add column old_values jsonb, add column new_values jsonb` | schema, additive, nullable | before/after audit evidence |
| M-7 | *(D-11, APPROVED)* `alter table product add column updated_at timestamptz not null default now()` + set in RPC, compare-and-reject on mismatch | schema, additive | optimistic concurrency and cheap "last changed" |
| M-8 | *(only if approval workflow chosen)* `authorization` gains requester/proposed-values/decision states; requester read policy | schema + policy | FR-021 for staff edits (gaps G-2…G-5) |
| M-9 | *(M2.1, APPROVED)* `revoke select on public.product from authenticated, anon`; create role-filtered `list_products`/`get_product` read RPCs; grant execute to authenticated | privilege + function | close direct PostgREST read of `cost`, `low_stock_level`, `supplier`, `selling_price` |

Reversibility (**Derived**): M-1/M-2/M-5 are reversible by re-granting/recreating the policies; M-3/M-4 are droppable; M-6/M-7 are additive nullable/defaulted columns. No existing row is rewritten and no data migration is needed (the product table is empty).

**Explicitly not proposed:** `CHECK (>= 0)` constraints, a unique product constraint, a `DELETE` policy, new audit tables, service-role usage, or any weakening of `product_select_active_account` (the read policy is retained for the definer path / future movement RPCs; the exported read path moves to the role-filtered RPCs).

---

## 8.1 M2.1 read-security note (approved direction)

M2.1 adds a prerequisite the original §5.4 did not include: the direct `SELECT` on `product` currently exposes `selling_price`, `cost`, `low_stock_level` and `supplier` to every active account (including Cashier) through PostgREST. UI hiding in M1 is not a security boundary. The approved direction (see the M2.1 report §2 for the full design) is to revoke the table-level `SELECT` from `authenticated`/`anon` and serve product reads through role-filtered `SECURITY DEFINER` read RPCs (`list_products` / `get_product`) that return only the columns the caller's role is authorized for, with low-stock status computed server-side as a boolean so Cashier never receives the raw threshold. M1's UI remains unchanged; only `src/lib/inventory/queries.ts` changes its transport. Migration sequence in §8 below is superseded by the M2.1 report §6 sequence, which inserts read protection first (step 1) and adds `updated_at` (step 4) and the audit payload columns (step 5) as approved.

---

## 9. Test strategy

No database-writing test may run against the cloud project without a separate approval; the plan below separates what can run now from what needs a disposable database.

### 9.1 Unit (Vitest, existing setup)

| Case | Assertion |
| --- | --- |
| zod create/edit schemas | required name/variant/threshold; nullable brand/price/cost/supplier; reject negative, > 2 decimals, > 99,999,999.99, non-integer threshold |
| change-set computation | only actually changed fields are reported; whitespace-only edits are normalised to "unchanged" |
| permission matrix helper | Cashier/Staff cannot create; Staff cannot write price/cost; Owner/Manager can |
| error mapping | each SQLSTATE maps to the right message/field; unknown errors fall back to a generic message with no SQL text |
| form rendering | price/cost disabled for staff; **no quantity input anywhere**; no Edit entry for Cashier; required fields marked |
| M1 regression | list/detail still render and link correctly; M1 tests stay green |

### 9.2 Integration against a disposable database (needs approval + a test project or `supabase start`, both out of scope here)

| # | Scenario | Expected |
| --- | --- | --- |
| I-1 | Owner creates a product | row exists, `recorded_quantity = 0`, exactly one `Product Created` audit row, same actor/time |
| I-2 | Inventory Staff POSTs `/rest/v1/product` | 403 / permission denied (grant revoked) |
| I-3 | Inventory Staff PATCHes any product field | 403 |
| I-4 | Inventory Staff calls `update_product` | `42501`, row unchanged, no audit row |
| I-5 | Owner changes price | success + audit row containing the old and new price (if M-6) |
| I-6 | Staff price change with an approved authorization (future) | still `42501` until the trigger/approval integration is designed — documents the FR-015 conflict |
| I-7 | Any role tries to pass `recorded_quantity` | argument error; quantity unchanged |
| I-8 | Audit insert forced to fail (e.g. actor FK removed inside a test transaction) | product write rolled back, no partial row |
| I-9 | Two concurrent Owner edits | serialised; last writer wins, or `40001` if M-7 |
| I-10 | Deactivated account with a live JWT | `42501` |
| I-11 | Update nonexistent id | `P0002` → 404 state |
| I-12 | Audit UPDATE/DELETE attempt | `42501` from the append-only trigger |

### 9.3 Manual acceptance (four seeded roles, preview only, no production data)

Owner and Manager each complete create → view → edit → view; Inventory Staff and Cashier confirm read-only UI and a denied direct write; the audit trail (Owner/Manager) shows one row per change with the right actor; nothing appears for failed attempts.

### 9.4 Gallery/visual check

Create and Edit at 360×800, 390×844, 1280×800, 1440×900: no field or button hidden behind the 80 px navigation, 48 px field geometry, 54 px action buttons, focus ring intact, error text readable.

### 9.5 Gates

`npm test`, `npm run typecheck`, `npm run lint`, `git diff --check`, plus a read-only browser pass. `next build` only when the dev server is not holding `.next`.

---

## 10. Unresolved decisions requiring owner approval

Each had a recommendation. Per the M2.1 authorization note, all fourteen below are now **APPROVED** (the approved wording in column 1 is authoritative; column 3 records the consequence). Implementation details remain **Proposed** in the M2.1 report.

| ID | Decision (APPROVED wording) | Recommendation (now approved) | Consequence |
| --- | --- | --- | --- |
| **D-1 APPROVED** | May Inventory Staff **create** products? | **No in M2**; Owner/Manager only | FR-013's product-management access is temporarily narrower; staff creation waits for the approval model. Alternative: allow creation with no price/cost, which makes unsellable products until an approver sets a price |
| **D-2 APPROVED** | May Inventory Staff **edit descriptive fields**? | **No in M2**; Owner/Manager only, until approval exists | FR-021 is satisfied by construction, but FR-013 staff maintenance is deferred. Alternative: allow immediate staff edits, which violates FR-021/BR-05 as written |
| **D-3 APPROVED** | May Managers change selling price and cost? | **Yes** | BR-06 treats Owner and Manager as equivalent approvers; `is_owner_or_manager()` already allows it, so no code change. Alternative (Owner-only pricing) is stricter than any source |
| **D-4 APPROVED** | Does creation require a price-change permission? | **Yes** — only Owner/Manager may create with a price/cost | closes the "price can be set on INSERT" asymmetry; staff can never set a price through creation |
| **D-5 APPROVED** | Must each product edit record which fields changed, with before/after values? | **Yes — add the three nullable audit columns (M-6)** | satisfies reviewability and price-history needs; additive migration. If declined, only "Product Updated" is recorded and prior values are unrecoverable |
| **D-6 APPROVED** | Must creation/audit be one atomic transaction? | **Yes** | no unaudited product can exist; audit failure means no product. A separate "write then audit" design must be rejected |
| **D-7 APPROVED** | Are product changes effective immediately or approval-gated? | **Immediate for Owner/Manager in M2; staff changes deferred** | FR-021's approver *is* the writer, so no queue is needed yet. A general approval queue requires the `authorization` gaps (G-2…G-5) to be fixed first; M03 stays a placeholder |
| **D-8 APPROVED** | Does creation accept an "Initial Quantity"? | **No — create at 0, stock through received movements** | deviates from I03; avoids a direct quantity write. Allowing it requires a movement with supplier/purchase cost/reference or an approved adjustment |
| **D-9 APPROVED** | May the audit event label `Product Created` be used? | **Yes** | not drawn in ERD/Figma; `action_type` is free text so no migration is needed, but ERD/FigJam should be updated for consistency |
| **D-10 APPROVED** | Should duplicates/similar products be detected? | **No blocking rule**; optional non-blocking warning only | no source defines duplicates; blocking risks inventing a rule and preventing legitimate variant names |
| **D-11 APPROVED** | Add `product.updated_at` for conflict detection? | **Optional, recommended** | prevents silent overwrite of a concurrent edit; otherwise last-write-wins must be documented |
| **D-12 APPROVED** | `audit_log.action_ref` format | **`product:<product_id>`** | stable, linkable, render name at read time. Alternative (store the name) loses the link and goes stale |
| **D-13 APPROVED** | Remove "Initial Quantity" from the Edit screen (I04) | **Yes, remove** | I04 contradicts FR-032/B-1; the read-only Current Stock summary keeps quantity visible |
| **D-14 APPROVED** | Staff-initiated price change "when authorized" (FR-015) | **Defer**; keep the stricter rule in M2 | current trigger is stricter than FR-015; enabling it needs an approval record the schema lacks. Document the interim narrowing |

**Blockers to implementation (not to this design):**
- **B-1/B-2** are closed only by migration M-1/M-2; without them the RPC is bypassable.
- **B-9/D-8** must be answered before the create form is built.
- **D-5** must be answered before the audit write is finalised (different columns).
- **D-1/D-2/D-7** must be answered before any staff-facing edit control is built.
- **Approval-queue work (M03)** is blocked by `authorization` schema gaps G-2…G-5 (no requester, no proposed values, no rejection, requester cannot read rows).

---

## 11. Recommended implementation sequence

1. **Owner decisions** D-1…D-14 recorded in a short approval note. Nothing is built before this.
2. **Migration A (after approval, applied to preview first):** M-1, M-2, M-3, M-4, M-5, plus M-6/M-7 if approved. Rehearse on a disposable database; verify the four-role matrix (I-1…I-12) before touching the deployed project.
3. **Application validation layer:** zod schemas + error mapping + change-set helper, unit-tested without UI (keeps the risky logic testable before any form exists).
4. **Create flow:** `/inventory/new`, server action, header "+" entry, success/error states. Verify I-1, I-7, I-8.
5. **Edit flow:** `/inventory/[productId]/edit`, "Edit Product" entry on the detail page, price/cost behaviour, no quantity field. Verify I-4, I-5, I-11.
6. **Security verification:** direct-write denial (I-2/I-3), audit read rules, deactivated account (I-10), append-only (I-12).
7. **Regression:** full test suite, M1 browser checks, four-width visual pass.
8. **Report + approval**, then commit/deploy only with explicit authorization.

Each step is independently reviewable; steps 3–5 must not start before step 2 is proven on a disposable database, because the UI would otherwise depend on an unverified security boundary.

---

## Appendix A — Findings ledger

| ID | Finding | Label |
| --- | --- | --- |
| F-1 | `product` has no `updated_at`, `updated_by`, status or version column; no unique constraint | Verified |
| F-2 | `authenticated` holds `insert, update` on `product`, and staff-manage policies allow direct PostgREST writes | Verified |
| F-3 | The price guard is a BEFORE UPDATE trigger only; creation is unprotected | Verified |
| F-4 | `audit_log` has no INSERT grant or policy, so the client cannot write audit rows | Verified |
| F-5 | `audit_log` has no field/value payload → "what changed / previous value" cannot be stored | Verified — Blocker for D-5 |
| F-6 | `authorization` has no requester column, no proposed values, no product link, no rejected state, and is unreadable to the requester | Verified — Blocker for an approval queue |
| F-7 | FR-015 permits staff price changes *when authorized*; the trigger denies unconditionally | Verified — implementation stricter than source |
| F-8 | FR-021 requires Owner/Manager authorization before product-information changes; the implementation applies staff edits immediately | Verified — implementation weaker than source |
| F-9 | Figma I04 makes "Initial Quantity" editable in the edit form | Verified — must not be implemented as drawn |
| F-10 | Figma M06 shows "Product Updated" but no "Product Created" | Verified |
| F-11 | The RDR defines no duplicate/similarity rule | Verified |
| F-12 | `state` "pending/approved only" means a declined request cannot be represented | Verified |
| F-13 | Restricting product writes to Owner/Manager satisfies FR-021 without a queue | Derived |
| F-14 | A `SECURITY DEFINER` RPC bypasses RLS and must re-implement every check | Derived |
| F-15 | Revoking table grants does not affect SELECT, so M1 keeps working | Derived |
| F-16 | UI price prefixes (`₱`) are not supported by the existing `Input`; render outside the field | Verified |
| F-17 | Live database currently holds no product rows, so no data migration is needed | Verified |
