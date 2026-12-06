# M2.1 — Security Hardening and Readiness Report

**Status:** design revision and security-readiness assessment only. No migration was created or applied, no privilege or policy was changed, no credential was rotated, no database write was performed, and no application source was changed.
**Baseline:** branch `phase-1.5-final-review`, HEAD `c3b0f33e371ab1ffd8a1c196a8b9ff80796fcb07`; M1 working-tree changes preserved unchanged (see §8).
**Companion:** `M2_PRODUCT_MANAGEMENT_WRITE_DESIGN.md` (updated in this task to mark D-1…D-14 APPROVED).

Label key: **Verified** (read or executed in this task), **Derived** (reasoned from verified sources), **Approved** (owner-approved decision), **Proposed** (recommended implementation detail awaiting implementation approval), **Blocker** (must be resolved before the affected work can proceed).

---

## 1. Approved decision record D-1 … D-14

All fourteen decisions were approved by the project owner in the M2.1 authorization note. The wording below is the approved direction; implementation detail is labeled **Proposed** elsewhere in this report and does not change the decision.

| ID | Approved decision | Status |
|---|---|---|
| **D-1** | Inventory Staff cannot create products in M2. Creation requires Owner or Manager authorization. | **Approved** |
| **D-2** | Inventory Staff cannot edit product information in M2. Edit requires Owner or Manager authorization. | **Approved** |
| **D-3** | Managers may change selling price and cost, as may Owners. | **Approved** |
| **D-4** | Product creation requires Owner/Manager authorization (including any price/cost supplied at creation). | **Approved** |
| **D-5** | Audit records must retain changed fields and before/after values (`changed_fields`, `old_values`, `new_values`). | **Approved** |
| **D-6** | Product changes and their audit records must be atomic — one transaction, both or neither. | **Approved** |
| **D-7** | Owner/Manager product changes take effect immediately; staff-initiated changes are deferred until a proper approval workflow exists. | **Approved** |
| **D-8** | New products start with `recorded_quantity = 0`. Initial quantity is not accepted by the create-product workflow. | **Approved** |
| **D-9** | Use the audit event label `Product Created` for creations (and `Product Updated` for edits). | **Approved** |
| **D-10** | No blocking duplicate-product rule. No duplicate warning unless separately approved. | **Approved** |
| **D-11** | Add `product.updated_at` and optimistic concurrency protection for product edits. | **Approved** |
| **D-12** | Use `product:<product_id>` as the audit `action_ref`. | **Approved** |
| **D-13** | Do not expose an editable Initial Quantity field in the edit workflow (nor in create). | **Approved** |
| **D-14** | Defer staff-initiated price/cost changes until the authorization workflow is designed and implemented. | **Approved** |

**Derived consequences:**

- B-9 (initial quantity) is closed by D-8/D-13 without any schema change: the create/edit RPCs simply have no quantity parameter.
- B-2 is closed for M2 by D-1/D-2/D-7/D-14: staff write access is removed rather than approved, so no approval queue is required before implementation.
- The approval-queue work (M03) remains **Blocker**-ed by the `authorization` schema gaps recorded in the M2 design (no requester column, no proposed values, no rejected state, requester cannot read rows). It is not part of M2 implementation.
- D-5, D-6, D-11, D-12 are the schema changes in §6 (steps 4–6).

---

## 2. Sensitive-field read-security design

### 2.1 Verified current state

**Verified** (from the committed migrations and M1 source read in this task):

- Table grant: `grant select on public.product to authenticated` (`20261204130400_rls_policies.sql`), plus `grant insert, update on public.product to authenticated` (`20261204140000_grant_product_writes.sql`). `anon` has no grants (`revoke all … from anon`).
- RLS policy: `product_select_active_account` permits SELECT for **any active account** when `is_active_account()` is true. RLS is row-level; it does not distinguish columns.
- M1 queries (`src/lib/inventory/queries.ts`): `listProducts()` and `getProduct()` select the full column list `product_id, product_name, brand_name, variant, selling_price, cost, recorded_quantity, low_stock_level, supplier` through the cookie-bound Supabase client (`src/lib/supabase/server.ts`), i.e. as `authenticated`.
- M1 UI (`src/components/inventory/product-detail.tsx`): `cost`, `low_stock_level` and `supplier` are rendered only when `showSensitiveFields` (i.e. `can(role, "product.manage")`) is true. The list component (`product-list.tsx`) renders `selling_price` and the low-stock badge (derived from `low_stock_level`) for every role that can open Inventory.
- The API, however, already returns every column to every active account. A Cashier can `GET /rest/v1/product?select=cost` and receive `cost` values. **Verified** by the grant + policy above; this is finding A-4/B-6 in the readiness assessment.

**Derived:** UI hiding changes only what React renders. PostgREST answers the columns named in the query when the grant and RLS policy both allow them. Column-level restriction therefore requires a database-layer mechanism, not a newer UI condition.

### 2.2 Why RLS alone cannot do this

RLS policies decide **which rows** a statement may see. They cannot decide **which columns** of a visible row may be returned. PostgreSQL evaluates RLS before column-privilege checks, and every policy on `product` today concerns rows (`USING (is_active_account())`), not columns. Any solution that keeps a table-level `SELECT` grant for `authenticated` will expose all columns of every visible row to every active account, regardless of the UI. (**Derived** from PostgreSQL semantics and the verified DDL.)

### 2.3 Options evaluated

| Option | Mechanism | Verdict |
|---|---|---|
| **A. Column-level privileges only** (`GRANT SELECT (col…) ON product TO authenticated`) | PostgreSQL column grants deny a `SELECT` naming an ungranted column. | **Insufficient alone.** `authenticated` is a single database role: every signed-in user shares it. PostgreSQL cannot grant different columns to Owner vs Staff vs Cashier through one role. It can only produce one static column set for all of them. It also cannot express Staff-may-see-threshold-but-Cashier-may-see-only-a-boolean. |
| **B. Role-filtered views** | Create views that project only authorized columns, revoke table SELECT, grant SELECT on the views. | Workable but fragile: a single static view still needs per-role projection (e.g. `CASE WHEN current_app_role() = 'Owner' THEN cost END`), which returns NULLs rather than omitting columns, and PostgREST would still expose the view's columns to anyone who can query it. A `security_invoker` view respects the caller's RLS (good); a default definer view would bypass row visibility unless separately gated. More moving parts than the RPC for the same guarantee. |
| **C. Secure role-filtered read RPCs (recommended)** | Two `SECURITY DEFINER` functions, `list_products()` and `get_product(p_product_id)`, returning a JSON array / JSON object projected per role. Table-level SELECT is revoked. | **Recommended.** One mechanism enforces role, active-account and column projection at the database layer; direct PostgREST on `product` is denied entirely; low-stock is returned as a server-computed boolean so no raw threshold leaks; the existing helper functions (`current_app_role`, `is_active_account`, `is_owner_or_manager`) are reused; the M1 transport change is confined to `src/lib/inventory/queries.ts`. |

**Column privileges as defense-in-depth (Proposed, optional with C):** after the table-level `SELECT` is revoked, no column grant to `authenticated` is needed at all, because the definer RPCs read the table as the owner. Granting the non-sensitive columns (`product_id, product_name, brand_name, variant, recorded_quantity`) back to `authenticated` would re-open a direct read path for those columns and is **not** proposed. The RPC-only design is the smaller, auditable surface.

### 2.4 Recommended read interface

Four `SECURITY DEFINER` read functions are proposed (two are required for M1 compatibility; the write functions are in §3):

1. `public.list_products()` → `json` array (or `setof record` with a fixed shape) ordered by `product_name`.
2. `public.get_product(p_product_id bigint)` → `json` object for one product, or SQLSTATE `P0002` when the row does not exist.

**Column projection per role (Proposed; matches the M1 UI contract):**

| Field | Owner | Manager | Inventory Staff | Cashier | M1 consumer |
|---|---|---|---|---|---|
| `product_id, product_name, brand_name, variant, recorded_quantity` | ✓ | ✓ | ✓ | ✓ | list + detail, all roles |
| `selling_price` | ✓ | ✓ | ✓ | ✓ | list price + detail price, all roles (POS needs it) |
| `cost, supplier` | ✓ | ✓ | — | — | detail, `showSensitiveFields` only (Owner/Manager/Staff today — see §2.5 note) |
| `low_stock_level` (raw) | ✓ | ✓ | ✓ | — | detail threshold row |
| `is_low_stock` (server-computed boolean) | ✓ | ✓ | ✓ | ✓ | list badge + detail pill, all roles |

**Proposed note on Staff and `cost`/`supplier`:**

- **Verified:** M1 currently shows `cost`/`supplier` to Inventory Staff because Staff holds `product.manage` (`src/lib/auth/roles.ts`) and `product-detail.tsx` gates on that permission.
- **Proposed:** the read RPCs return `cost`/`supplier` only to Owner/Manager. This narrows Staff's read set below the current UI and is the point of "Staff may read only fields authorized for their role": Staff's operational need is the low-stock threshold and the low-stock badge, not purchase cost or supplier terms (NFR-033). This is a **documented adjustment** (§2.5): Staff detail rows for Cost/Supplier become absent. No other M1 behavior changes.

### 2.5 Why this prevents direct column selection

1. **Verified prerequisites:** after migration step 1 (§6), `authenticated` and `anon` hold **no** `SELECT` privilege on `public.product` (table-level or column-level). PostgreSQL checks privileges before plan execution; a `SELECT cost FROM product` issued through PostgREST as `authenticated` fails with `permission denied for table product` (SQLSTATE `42501`), never returning rows.
2. **RLS becomes inert for the client path, not removed.** `product_select_active_account` remains in the database (for the definer path and any future movement RPC), but with no grant it cannot be reached by PostgREST.
3. **Projection is enforced inside the definer function,** which derives the caller from `auth.uid()` and `current_app_role()`, and returns only the columns that role may see. The application cannot ask the function for a column the function does not project; there is no column-name parameter.
4. **The low-stock badge no longer requires the raw threshold on the client.** The list RPC computes `is_low_stock = (recorded_quantity <= low_stock_level)` server-side and returns the boolean only. `ProductStatus` continues to render from the same two numbers, now supplied as `(recorded_quantity, is_low_stock)` rather than `(recorded_quantity, low_stock_level)` (application change in the implementation task, not this one).
5. **Deactivated accounts get nothing:** every read RPC first requires `is_active_account()`; a still-valid JWT for a deactivated account receives `42501` and no data.

### 2.6 Exact objects and M1 queries affected

| Object | Current state (**Verified**) | Proposed state |
|---|---|---|
| Grant `select on public.product to authenticated` | present | **Revoked** (step 1) |
| Policy `product_select_active_account` | present | **Retained unchanged** (not dropped; needed by definer path and future RPCs) |
| Policies `product_insert_managers`, `product_update_managers` | present | **Dropped** (step 3, write side) |
| `src/lib/inventory/queries.ts` — `listProducts()` | `supabase.from("product").select(PRODUCT_COLUMNS)` | `supabase.rpc("list_products")`; maps the returned JSON to existing `ProductSummary` via `toProductSummary` |
| `src/lib/inventory/queries.ts` — `getProduct()` | `supabase.from("product").select(PRODUCT_COLUMNS).eq("product_id", …).maybeSingle()` | `supabase.rpc("get_product", { p_product_id })`; `P0002` maps to `not-found`, `42501` to `error` |
| `src/lib/inventory/model.ts` — `ProductRow`, `ProductSummary.lowStockLevel` | expects raw `low_stock_level` from the table | `ProductRow` gains `is_low_stock`; `isLowStock()` keeps its signature but is fed the server boolean; raw `low_stock_level` present only when the RPC returns it (Owner/Manager/Staff) |
| `src/app/inventory/page.tsx`, `src/app/inventory/[productId]/page.tsx` | call the query functions | **Unchanged** |
| `src/components/inventory/*` | render the mapped records | **Unchanged**, except `ProductStatus` props take `isLowStock` (implementation task) |

M1's list and detail experiences remain functional with no visual change for Owner/Manager/Cashier, and the single documented change that Staff no longer see Cost/Supplier rows.

---

## 3. Hardened SECURITY DEFINER architecture

### 3.1 Functions proposed

Four functions, all `SECURITY DEFINER`, all in `public`, all with an empty/pinned search path, all deriving the actor from `auth.uid()` only:

| Function | Purpose | Returns |
|---|---|---|
| `public.list_products()` | Role-filtered list read | `json` array |
| `public.get_product(p_product_id bigint)` | Role-filtered detail read | `json` object |
| `public.create_product(p_product_name, p_brand_name, p_variant, p_selling_price, p_cost, p_low_stock_level, p_supplier)` | Atomic create + audit | `bigint` (new `product_id`) |
| `public.update_product(p_product_id, p_product_name, p_brand_name, p_variant, p_selling_price, p_cost, p_low_stock_level, p_supplier, p_expected_updated_at timestamptz)` | Atomic edit + audit with optimistic concurrency | `void` (or the new `updated_at`) |

No parameter accepts an actor id, a changed-field list, an audit payload, or `recorded_quantity`. The full editable set is submitted (full replacement), and the function derives the change set by comparing the submitted values to the locked stored row (§5).

### 3.2 Hardening requirements (applied to all four)

| Requirement | Design |
|---|---|
| Empty search path where practical | `set search_path = pg_catalog` (existing helpers use `public, pg_temp`; new functions pin to `pg_catalog` only and fully qualify every table, function, sequence and type as `public.*` / `pg_catalog.*`). This prevents a caller-controlled schema from shadowing unqualified objects. |
| Fully qualified references | `public.product`, `public.audit_log`, `public.user_account`, `public.role`, and every helper as `public.current_app_role()`, etc. `auth.uid()` is schema-qualified as `auth.uid()` (there is no `auth` entry in the pinned path, so qualification is mandatory). |
| Explicit `auth.uid()` validation | First statement: `v_actor := auth.uid(); IF v_actor IS NULL THEN RAISE 'Not signed in' USING ERRCODE '42501'; END IF;` |
| Active-account requirement | `IF NOT public.is_active_account() THEN RAISE … '42501'; END IF;` (covers deactivated accounts with live JWTs, FR-008/FR-009). |
| Owner/Manager restriction (write functions) | `IF NOT public.is_owner_or_manager() THEN RAISE … '42501'; END IF;` — Staff and Cashier are rejected before any row is touched. Read functions require only `is_active_account()` and project per role. |
| In-function field validation | Length/emptiness/numeric-range checks identical to the M2 design §3.4, enforced in PL/pgSQL with SQLSTATE `22023` and a user-safe message per field. The application also validates (defense in depth); the database is authoritative. |
| Derived changed fields / before-after | §5: computed from `SELECT … FOR UPDATE` row vs submitted values. Never from the client. |
| No actor / changed-field / quantity parameters | §3.1. |
| Row lock on edit | `SELECT … FROM public.product WHERE product_id = p_product_id FOR UPDATE;` — serializes concurrent edits and makes the read-modify-write atomic. |
| One transaction | The function body is a single transaction: product write + audit insert commit together or roll back together. No autonomous transactions, no deferred writes, no background job. |
| Revoke from PUBLIC, grant to `authenticated` only | `REVOKE ALL ON FUNCTION … FROM PUBLIC; GRANT EXECUTE ON FUNCTION … TO authenticated;` `anon` receives nothing. (Existing helpers already follow this pattern — **Verified** in `20261204130200_functions_and_guards.sql`.) |
| No service-role key | The application calls the RPCs with the anon/publishable key and the cookie session, exactly as M1 reads do today. The service-role key is never imported by application code (**Verified**: only `scripts/seed-test-users.mjs` and `scripts/verify-phase1.mjs` reference it, and only for local seeding/verification). |
| Error hygiene | `RAISE EXCEPTION` messages are user-safe constants (e.g. `Invalid product data.`, `Product not found.`, `This product was changed. Reload and try again.`). No SQL text, table internals, constraint names, or secret values appear in messages. Unknown exceptions surface to the application as a generic failure; the application never renders raw PostgREST error text. |

### 3.3 Existing helpers and triggers — inspected before use

**Verified** (from `20261204130200_functions_and_guards.sql`, read in this task):

- `current_app_role()` — `SECURITY DEFINER`, `search_path = public, pg_temp`, returns the active account's role or NULL. Used by the new functions via `public.current_app_role()`. Because it is `SECURITY DEFINER` itself and reads `user_account`/`role` without RLS recursion, it works correctly inside another definer function.
- `is_active_account()`, `is_owner_or_manager()`, `can_manage_products()` — same pattern, already revoked from PUBLIC and granted to `authenticated`. The new functions call `is_active_account()` and `is_owner_or_manager()`; `can_manage_products()` is **not** used for writes (D-1/D-2 restrict writes to Owner/Manager).
- `enforce_price_change_authorization` — `BEFORE UPDATE` trigger. **Verified behavior:** allows everything when `auth.uid()` is NULL (trusted server context), otherwise blocks `selling_price`/`cost` changes unless `is_owner_or_manager()`. Inside the definer `update_product`, `auth.uid()` still resolves to the caller's JWT (SECURITY DEFINER changes the *role*, not the JWT claims), so the trigger remains an effective third layer for price/cost. The function also checks `is_owner_or_manager()` itself (defense in depth) because the trigger does not cover INSERT.
- `audit_log_append_only` — rejects UPDATE/DELETE for any JWT-bearing session; allows when `auth.uid()` is NULL. The definer functions INSERT, which the trigger does not block. The client has no INSERT grant on `audit_log`, so only the definer path can write audit rows.
- **Derived:** a `SECURITY DEFINER` function does **not** automatically preserve RLS in the sense of respecting it — it bypasses RLS for the tables it touches, because it executes with the owner's privileges. The new functions therefore re-implement every check (actor, active, role, row existence, field validity) rather than relying on policies. This is the correct and intended pattern for this codebase (the existing helpers already work this way), provided the function body is complete and reviewed.

### 3.4 Function ownership and privilege model — risk analysis

**Derived** from how Supabase applies migrations and the verified DDL:

- Migrations are applied by the `postgres` role (the project owner role Supabase uses for `supabase/migrations`). Functions created by those migrations are therefore **owned by `postgres`**, which in Supabase has superuser-equivalent capabilities and bypasses all RLS.
- Risk: every `SECURITY DEFINER` function is a privilege-escalation boundary. A bug in a definer function — a missing role check, an unqualified search path, a dynamic SQL string built from a parameter — executes with owner privileges and can read or write **any** table, including `user_account`, `audit_log`, and future tables.
- Mitigations in this design: (a) no dynamic SQL anywhere; (b) pinned `search_path = pg_catalog` with full qualification; (c) every input validated inside the function; (d) `REVOKE … FROM PUBLIC` and grant EXECUTE only to `authenticated`; (e) no function takes an identity parameter; (f) the function is narrow — one product operation plus one audit row, nothing else.
- Residual risk recorded: the function owner remains a superuser-equivalent role. The design does not create a dedicated least-privilege owner role (e.g. a non-login `stockwise_rpc` role owning only the RPCs), because Supabase's migration workflow owns objects as `postgres` and a separate owner would require Supabase-specific role provisioning outside the migration files. **Proposed follow-up (not in M2):** if the project later adds more definer functions (movements, counts, POS), revisit a dedicated owner role. For M2's four functions, mitigations (a)–(f) are the control.
- Second risk recorded: the price trigger's `auth.uid() IS NULL → allow` branch means any future context that calls the table without a JWT (a migration, a script, a future definer caller that clears claims) bypasses price protection. The new functions never clear claims and always require a non-NULL `auth.uid()`. No new such context is introduced.

---

## 4. Optimistic concurrency (D-11)

### 4.1 Migration behavior (Proposed)

```sql
alter table public.product
  add column updated_at timestamptz not null default now();
```

Existing rows (none in practice — **Verified**: the cloud database holds no product rows) receive `now()` at migration time; the product table is empty, so no backfill uncertainty exists. The column carries a `COMMENT` noting it is the optimistic-concurrency version, not a general audit timestamp (the audit trail is `audit_log`).

### 4.2 Edit flow

1. The detail/edit screen loads the product through `get_product`, which returns `updated_at` as an ISO-8601 string alongside the other fields.
2. The form stores that string **verbatim** (an opaque value). It is never parsed into a JavaScript `Date` for comparison purposes.
3. On submit, the server action passes the string as `p_expected_updated_at` to `update_product`.
4. Inside the function, after locking the row:
   `IF public.product.updated_at IS DISTINCT FROM p_expected_updated_at THEN RAISE 'This product was changed. Reload and try again.' USING ERRCODE '40001'; END IF;`
5. The product UPDATE sets `updated_at = greatest(clock_timestamp(), <stored value> + interval '1 microsecond')` (M2.2 correction: `now()` alone is transaction-start time and does not guarantee strict advancement), and the audit row is written in the same transaction (§5). On `40001` nothing is written — the newer change is never overwritten. An identical-value submission is a defined no-op (no audit row, no timestamp advance) — see M2.2 §5.

### 4.3 Timestamp precision and serialization

**Derived** from PostgreSQL and Supabase behavior:

- `timestamptz` stores microsecond precision (6 fractional digits). PostgREST serializes it as ISO-8601 with the configured offset, preserving microseconds.
- A JavaScript `Date` has millisecond precision. If application code parsed `updated_at` into a `Date` and re-serialized it, microseconds would be truncated and an unchanged row would compare unequal, producing false `40001` rejects. The design forbids that: the timestamp travels as an opaque string from `get_product` → form state → `update_product`, and the comparison happens **inside PostgreSQL** after casting the parameter to `timestamptz`. No JavaScript `Date` conversion occurs on this path.
- Comparing as `timestamptz` (not text) makes offset representation irrelevant: `2026-12-06T10:00:00.123456+08:00` and its UTC equivalent cast to the same instant.
- If no edit occurs, `updated_at` is untouched, so the comparison is stable across re-renders, server actions and retries. Retrying a rejected edit with the freshly loaded timestamp succeeds.
- **Alternative considered and held in reserve:** a monotonic `version bigint` counter would avoid timestamp concerns entirely, but D-11 approves `updated_at`, and the opacity rule above makes it reliable. A version column may be added later if timestamp comparison ever proves flaky in testing.

---

## 5. Atomic audit payload (D-5, D-6)

### 5.1 Additive columns (Proposed)

```sql
alter table public.audit_log
  add column changed_fields text[],
  add column old_values     jsonb,
  add column new_values     jsonb;
```

All three are nullable (existing rows keep NULL; the columns are additive and require no data migration). No policy change is needed: `audit_log_select_owner_manager` already restricts reads to Owner/Manager, and there is no client INSERT grant.

### 5.2 Payload construction

Inside `update_product`, after `SELECT … FOR UPDATE`:

- For each editable field, compare `submitted IS DISTINCT FROM stored`. Only fields that differ are collected.
- `changed_fields` = the array of differing column names (e.g. `['selling_price']`).
- `old_values` = a JSON object mapping each changed field to its stored value (`{"selling_price": 100.00}`).
- `new_values` = the same fields mapped to the accepted submitted values.
- `create_product` writes one audit row with `changed_fields = ['product_name', …]` listing every field supplied, `old_values = {}` (or NULL), and `new_values` = all accepted values. One row per operation, never one per field.
- Values come exclusively from the locked database row and the accepted function parameters. The client supplies no audit values and there is no parameter for them.
- No secrets or unrelated data: the payload contains only the seven editable product columns. `selling_price` and `cost` changes are included (Owner/Manager review, FR-094/FR-096; `audit_log` is Owner/Manager-only, so NFR-033 is preserved). Passwords, tokens and PII never appear because product rows contain none.
- The audit row is INSERTed inside the same function transaction as the product write. Any failure — validation, constraint, FK on `user_id`, or the insert itself — rolls back the product change. An audit failure therefore means no product write (D-6).
- `action_type` is `Product Created` (D-9) or `Product Updated`; `action_ref` is `product:<product_id>` (D-12); `user_id` is `auth.uid()`; `actor_context` is `human`; `action_datetime` is `now()`.
- Append-only is preserved: the existing `audit_log_append_only` trigger already rejects UPDATE/DELETE for JWT-bearing sessions, and no new write path to existing audit rows is introduced.

---

## 6. Exact migration plan

**Nothing in this section has been applied.** Steps are ordered so each step is independently verifiable and the application is never left able to bypass a rule. All steps are additive or privilege-level; no row is rewritten and no data migration is required (the product table is empty — **Verified** in the readiness assessment). Migrations must be rehearsed on a disposable database first (M2 design §9.2), never directly on the cloud project, and only after credential rotation (§8) is complete.

### Step 1 — Protect sensitive product columns from unauthorized direct SELECT

| Item | Detail |
|---|---|
| Object | Table grant on `public.product` |
| Current | `GRANT SELECT ON public.product TO authenticated` |
| Proposed | `REVOKE SELECT ON public.product FROM authenticated, anon;` (no replacement column grants) |
| Grants/policies | Policy `product_select_active_account` **retained unchanged**; no new policy |
| Effect per role | Owner/Manager/Staff/Cashier: direct `SELECT` on `product` returns `42501` until step 8 lands with the read RPCs (steps 1 and 8 must deploy together — see rollback) |
| Rollback | Re-grant `SELECT` to `authenticated` (restores current exposure; not a target state) |
| Tests before deployment | As each role (four test accounts): `SELECT *`, `SELECT cost`, `SELECT low_stock_level`, `SELECT supplier`, `SELECT selling_price` via PostgREST all return `42501`; RPC reads (step 8) still work |

### Step 2 — Revoke direct authenticated INSERT/UPDATE on product

| Item | Detail |
|---|---|
| Object | Table grant on `public.product` (from `20261204140000_grant_product_writes.sql`) |
| Current | `GRANT INSERT, UPDATE ON public.product TO authenticated` |
| Proposed | `REVOKE INSERT, UPDATE ON public.product FROM authenticated;` |
| Grants/policies | No policy change in this step |
| Effect per role | All roles: direct INSERT/UPDATE denied. Closes B-1 (quantity) and B-2 (staff edits, price asymmetry) for the direct path |
| Rollback | Re-grant (restores the bypass; not a target state) |
| Tests | INSERT/PATCH as each role → `42501`; confirm no product row created; confirm sequence grants do not allow bypass |

### Step 3 — Remove obsolete product write policies

| Item | Detail |
|---|---|
| Object | Policies `product_insert_managers`, `product_update_managers` |
| Current | Present, gated on `can_manage_products()` |
| Proposed | `DROP POLICY product_insert_managers ON public.product; DROP POLICY product_update_managers ON public.product;` |
| Grants/policies | Read policy untouched |
| Effect per role | No client write path depends on them; a future accidental re-grant cannot silently reopen the hole |
| Rollback | Recreate the policies from `20261204130400_rls_policies.sql` verbatim |
| Tests | Even with a temporary re-grant in the disposable database, INSERT/UPDATE still denied; document as defense-in-depth |

### Step 4 — Add `updated_at` and concurrency behavior

| Item | Detail |
|---|---|
| Object | `public.product.updated_at` (new column) |
| Current | No such column |
| Proposed | `ALTER TABLE public.product ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();` + COMMENT |
| Grants/policies | None |
| Effect per role | None directly; enforced by `update_product` (§4). `recorded_quantity` untouched |
| Rollback | `ALTER TABLE public.product DROP COLUMN updated_at;` (only before any client depends on it) |
| Tests | Default applies on create; every successful `update_product` advances it; stale timestamp → `40001`; unchanged timestamp retry succeeds; timestamp round-trips byte-identical through PostgREST (microsecond precision test) |

### Step 5 — Add audit payload columns

| Item | Detail |
|---|---|
| Object | `public.audit_log.changed_fields`, `old_values`, `new_values` |
| Current | No payload columns |
| Proposed | Three nullable additive columns (§5.1) |
| Grants/policies | None |
| Effect per role | None directly; `audit_log` remains Owner/Manager-readable and append-only |
| Rollback | `ALTER TABLE public.audit_log DROP COLUMN …` for each (drops evidence columns) |
| Tests | Create writes `Product Created` with populated `new_values`; edit writes only changed fields with correct old/new; price change includes `selling_price`/`cost`; audit UPDATE/DELETE still `42501` |

### Step 6 — Create hardened `create_product` and `update_product` functions

| Item | Detail |
|---|---|
| Object | `public.create_product(...)`, `public.update_product(...)` |
| Current | Do not exist |
| Proposed | §3 shape: `SECURITY DEFINER`, `search_path = pg_catalog`, fully qualified, actor/active/Owner-Manager checks, in-function validation, row lock, no `recorded_quantity`, atomic audit write |
| Grants/policies | None in this step (step 7 restricts execution) |
| Effect per role | Owner/Manager: create/edit available. Staff/Cashier: `42501` before any write |
| Rollback | `DROP FUNCTION public.create_product(...); DROP FUNCTION public.update_product(...);` |
| Tests | M2 design §9.2 I-1…I-12 (create/edit/audit/rollback/actor/concurrency) on the disposable database |

### Step 7 — Restrict function execution privileges

| Item | Detail |
|---|---|
| Object | EXECUTE on all four functions |
| Current | n/a |
| Proposed | `REVOKE ALL ON FUNCTION … FROM PUBLIC; GRANT EXECUTE ON FUNCTION … TO authenticated;` for each. `anon` gets nothing |
| Grants/policies | Mirrors the existing helper pattern (**Verified**) |
| Effect per role | Signed-in users can call; anonymous callers cannot; deactivated accounts still rejected inside the function |
| Rollback | Re-grant EXECUTE to PUBLIC (not a target state) |
| Tests | Anonymous RPC call → `42501`/denied; authenticated call works; deactivated JWT → `42501` |

### Step 8 — Preserve the product read experience through the approved read interface

| Item | Detail |
|---|---|
| Object | `public.list_products()`, `public.get_product(p_product_id)` + `src/lib/inventory/queries.ts` |
| Current | M1 table-select queries |
| Proposed | Role-filtered RPCs (§2.4); `queries.ts` transport change; `model.ts` gains `is_low_stock`; `ProductStatus` takes the boolean |
| Grants/policies | EXECUTE to `authenticated` (step 7); table SELECT stays revoked |
| Effect per role | Owner/Manager: full detail. Staff: operational fields, no cost/supplier (§2.4). Cashier: operational fields + price, no cost/supplier/raw threshold. List/detail visuals unchanged for all |
| Rollback | Point `queries.ts` back to the table select **and** re-grant table SELECT (restores M1 read path and the exposure — not a target state; must be a deliberate decision, not a silent rollback) |
| Tests | M1 regression suite green; four-role read matrix (every field × every role, including direct PostgREST denial); empty state, not-found (P0002), and error states preserved |

**Cross-step note (Derived, M2.2 corrected):** steps 1 and 8 are a pair, but they must not deploy in one step. The coordinated cutover is: (A) create the RPCs and grants while table SELECT remains, (B) deploy the RPC-based application, (C) revoke table SELECT. No phase leaves the deployed app unable to read. Rollback never restores broad table SELECT. See `M2_2_DESIGN_CORRECTION_REPORT.md` §4 for the rehearsed sequence.

---

## 7. Role-by-role read and write matrix (target state)

Read: fields returned by `list_products` / `get_product`. Write: fields changeable through the RPCs. `—` = not returned / not changeable.

| Field | Owner | Manager | Inventory Staff | Cashier |
|---|---|---|---|---|
| **Read** `product_id, product_name, brand_name, variant, recorded_quantity` | ✓ | ✓ | ✓ | ✓ |
| **Read** `selling_price` | ✓ | ✓ | ✓ | ✓ |
| **Read** `cost, supplier` | ✓ | ✓ | — | — |
| **Read** `low_stock_level` (raw) | ✓ | ✓ | ✓ | — |
| **Read** `is_low_stock` (boolean) | ✓ | ✓ | ✓ | ✓ |
| **Read** `updated_at` | ✓ | ✓ | ✓ | ✓ |
| **Write** create product (all seven editable fields) | ✓ | ✓ | — | — |
| **Write** edit descriptive fields (`product_name, brand_name, variant, low_stock_level, supplier`) | ✓ | ✓ | — | — |
| **Write** edit `selling_price, cost` | ✓ | ✓ | — | — |
| **Write** `recorded_quantity` (any path) | — | — | — | — (movement RPC only, M3) |
| **Write** audit rows | via RPC only | via RPC only | — | — |
| **Read** `audit_log` (incl. payload) | ✓ | ✓ | — | — |
| **Direct** PostgREST on `product` / `audit_log` writes | denied | denied | denied | denied |

The matrix is enforced twice: the application gates controls by `product.manage` / `product.price.change`, and the database enforces the same boundary (D-1…D-4, D-14). The database is authoritative.

---

## 8. Credential rotation readiness (S-1)

### 8.1 Confirmed exposed (Verified — readiness assessment §8, finding S-1)

While inspecting local configuration, the contents of `.env.local` were unintentionally printed into tool output. The **categories** printed were (values are **never** reproduced in this or any report):

| # | Category | Severity | Why |
|---|---|---|---|
| C-1 | Supabase **service-role key** | **Critical** | Bypasses RLS entirely. Anyone holding it can read and write every table, including `user_account` and `audit_log`, regardless of the design in this report. |
| C-2 | Supabase **database password** (`SUPABASE_DB_PASSWORD`) | **Critical** | Direct PostgreSQL access via the pooler; can alter grants, policies, functions and data. |
| C-3 | **Test-user password** (`SEED_TEST_USER_PASSWORD`) | **High** | Grants sign-in as a test account (one of which may hold a privileged role). |
| C-4 | **Vercel OIDC token** (`VERCEL_OIDC_TOKEN`) | **High** | Vercel deployment/API access until expiry/revocation. |
| C-5 | Supabase **anon/publishable key** (`NEXT_PUBLIC_SUPABASE_ANON_KEY`) | **Low on its own** | Public by design (RLS is the gate) and shipped to every browser. Exposure alone is not a compromise — but it traveled with C-1/C-2, and rotating C-1 through the Supabase API-key regeneration flow rotates these together. |

The owner acknowledged the exposure and authorized the assessment to continue; rotation was not performed then (it was out of scope) and has **not** been performed in this task. **Blocker:** no database-writing migration, seeding script, or deployment work should run until C-1…C-4 are rotated, because the security boundary this report designs is meaningless while a bypass key is known to have been printed.

### 8.2 Merely existing (not confirmed exposed)

These exist in the project but are not part of the confirmed exposure. They are listed so rotation scope is not confused with them:

- `NEXT_PUBLIC_SUPABASE_URL` — public project URL, not a secret.
- Database **pooler URL** stored under `supabase/.temp/` (gitignored) — contains the DB password; it must be regenerated by the Supabase CLI after C-2 rotates, and is not itself a printed credential.
- Local-only values never in Vercel: `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_PASSWORD`, `SEED_TEST_USER_PASSWORD` (**Verified** in the supabase-account-transition inventory: service-role and DB password exist only locally).
- Vercel Preview/Production hold only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (**Verified** in the same inventory).

Anon-key rotation is **not** equivalent to service-role or DB-password rotation: the anon key is designed to be public and guarded by RLS; the service-role key bypasses RLS; the DB password bypasses the API entirely. All four confirmed categories (C-1…C-4) require rotation; C-5 rides with C-1 through Supabase's key regeneration.

### 8.3 Consumers of each credential

| Credential | Consumed by |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | App runtime: `src/lib/env.ts` (zod validation), `src/lib/supabase/{server,client,proxy}.ts`; Vercel Preview + Production env; `.env.local` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Same as above (browser + server clients) |
| `SUPABASE_SERVICE_ROLE_KEY` | **Tooling only:** `scripts/seed-test-users.mjs`, `scripts/verify-phase1.mjs`; `.env.local` only — never Vercel, never app code, never `NEXT_PUBLIC_*` |
| `SUPABASE_DB_PASSWORD` | Supabase CLI / pooler access: `supabase/.temp/` connection state, `.env.local`; local tooling only |
| `SEED_TEST_USER_PASSWORD` | `scripts/seed-test-users.mjs` (test-account provisioning); `.env.local` only |
| `VERCEL_OIDC_TOKEN` | Local Vercel CLI deployments; `.env.local` only |

### 8.4 Safe rotation order and expected interruption

**Proposed order** (each step assumes the next has been prepared; all value handling is done by the operator in the relevant dashboard/terminal — values are never pasted into chat, reports, or logs):

1. **Regenerate Supabase API keys** (Dashboard → Settings → API): rotates the anon key and the service-role key together (C-1, C-5). Update `.env.local` and **both** Vercel Preview and Production env vars; redeploy both. Old keys stop working immediately — expect a brief window where the preview/production app fails to load data until env updates and redeploy complete. Plan this as the sanctioned downtime window.
2. **Rotate the database password** (Dashboard → Settings → Database). Immediately update `.env.local` and re-link the CLI (`supabase link` / `supabase db remote commit` state) so `supabase/.temp/` pooler state is regenerated. Poolers and any open direct connections drop at rotation.
3. **Rotate the test-user password**: regenerate the test accounts with the new `SEED_TEST_USER_PASSWORD` (`scripts/seed-test-users.mjs`) and update `.env.local`. Existing test sessions (if any) should be signed out.
4. **Resolve the Vercel OIDC token type, then revoke/refresh or delete it** (M2.2 correction: it is recorded in project reports as a stale CLI/OIDC artifact unused by the app, not assumed to be a dashboard-managed token; the rotation task must confirm its issue source and revocation mechanism rather than assuming a dashboard step).
5. **Verify:** `npm run typecheck`, `npm test`, `npm run lint`; load `/inventory` in Preview and Production as each of the four roles; confirm `git status` shows `.env.local` untouched by git (it is gitignored — **Verified**, `.gitignore: .env*`); confirm no new value appears in any committed file, screenshot, or log.
6. **Disclose:** record the rotation date and the categories rotated (never values) in the Phase 2 report trail, closing S-1.

**Expected downtime/reconnection:** a short, planned outage of the Preview (and Production, if rotated in the same window) between key regeneration and redeploy. Session/JWT behavior is unaffected by API-key rotation (existing sessions continue until the auth secret itself is touched — which this plan does **not** do; rotating the JWT secret would sign every user out and is explicitly excluded). CLI reconnect is required after the DB-password step.

### 8.5 Rotation checklist for the next task

- [ ] Confirm this task is separately authorized (credential/account change).
- [ ] Regenerate Supabase API keys (C-1 + C-5) in the Dashboard.
- [ ] Update `.env.local` (`NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) — values typed, never pasted into chat or logs.
- [ ] Update Vercel **Preview** env (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`); redeploy Preview; smoke-test `/inventory` as all four roles.
- [ ] Update Vercel **Production** env identically; redeploy Production; smoke-test.
- [ ] Rotate the database password (C-2); update `.env.local` (`SUPABASE_DB_PASSWORD`); re-link the Supabase CLI; confirm `supabase migration list --remote` works.
- [ ] Rotate the test-user password (C-3); re-seed test accounts; update `.env.local` (`SEED_TEST_USER_PASSWORD`).
- [ ] Confirm the OIDC token's issue source, then revoke/refresh or delete it (C-4, M2.2 §8); update `.env.local` (`VERCEL_OIDC_TOKEN`).
- [ ] Verify: `npm test`, `npm run typecheck`, `npm run lint` green; no secret value in any git-tracked file (`git status`, `git diff` review); `.env.local` still gitignored.
- [ ] Record rotation completion (date, categories, environments) in the Phase 2 report trail. No values.

---

## 9. Test strategy

No database-writing test runs against the cloud project without separate approval. The plan separates what can run now from what requires the disposable database (M2 design §9.2); S-1 rotation (§8) is a prerequisite for everything in the second group.

### 9.1 Now (local, no database writes)

- Existing Vitest suite stays green, including the M1 suites (`tests/inventory.test.ts`, `tests/inventory-routes.test.ts`).
- New unit tests (implementation task): zod create/edit schemas; change-set computation (only actually changed fields; whitespace-only edits normalized to unchanged); read-projection mapping (each role's RPC payload maps to the right `ProductSummary`/`ProductDetailRecord`, raw threshold absent for Cashier); error mapping for `42501`/`22023`/`P0002`/`40001`; timestamp opacity (the `updated_at` string passes through form state byte-identical and is never parsed as a `Date`).
- `npm test`, `npm run typecheck`, `npm run lint`, `git diff --check`.

### 9.2 Disposable database (after S-1 rotation, before any cloud migration)

- Full M2 design §9.2 list I-1…I-12, plus: read-projection matrix (every role × every field through the RPCs, and direct PostgREST denial for `SELECT cost`, `SELECT low_stock_level`, `SELECT supplier`, `SELECT selling_price`); anonymous RPC denial; deactivated-account denial; `updated_at` microsecond round-trip; stale-timestamp `40001`; audit atomicity (forced audit failure rolls back the product write); append-only still enforced.
- Rehearse the exact §6 migration sequence (steps 1–8 in order) on the disposable database; verify the four-role matrix after each step.

### 9.3 Manual acceptance (preview only, no production data)

Owner and Manager complete create → view → edit → view; Inventory Staff and Cashier confirm read-only UI, reduced Staff detail (§2.4), denied direct writes, and no cost/supplier in any network response; audit trail (Owner/Manager) shows one row per change with correct actor, changed fields and before/after values; failed attempts produce no audit row and no product change.

### 9.4 Gallery/visual check

Create and Edit at 360×800, 390×844, 1280×800, 1440×900: no field or button hidden behind the 80 px navigation, 48 px field geometry, 54 px action buttons, focus ring intact, error text readable. (Same as M2 design §9.4; unchanged.)

---

## 10. Remaining blockers and unresolved technical details

| ID | Item | Status |
|---|---|---|
| **S-1** | Credential rotation (C-1…C-4) before any database-writing work | **Blocker** — checklist in §8.5 |
| **B-1/B-2** | Direct product write path (grant + policies) | Closed by §6 steps 2–3; **Blocker** until deployed and rehearsed |
| **Read exposure** | Direct SELECT of `cost`/`low_stock_level`/`supplier`/`selling_price` by any active account | Closed by §6 steps 1 + 8 (paired deployment); **Blocker** for any sensitive-data work until deployed |
| **B-5/M03** | Approval queue (`authorization` schema: no requester, no proposed values, no rejected state, requester cannot read rows) | **Blocker** for M03 only; not needed for M2 (D-7 defers staff changes) |
| **R-1** | Staff no longer see `cost`/`supplier` in detail (§2.4) — documented M1 adjustment | **Proposed**; needs the M2.1 report approved as part of the implementation authorization |
| **R-2** | Definer-function owner remains `postgres` (superuser-equivalent) | Accepted residual risk with mitigations (§3.4); dedicated owner role deferred to a later phase |
| **R-3** | `updated_at` vs `version` counter | D-11 approved `updated_at`; opacity rule (§4.3) makes it reliable. No further decision needed unless testing disproves it |
| **R-4** | `selling_price` for Inventory Staff | **Proposed** readable (M1 list shows it; Staff operational need). No owner re-decision recorded; flagged here so the implementation authorization covers it |

No other owner decisions are outstanding for M2. The remaining items are implementation-approval items, not design ambiguities.

---

## 11. Recommended implementation order

1. **Approve this report** (covers R-1 and R-4 above).
2. **Credential rotation (§8.5)** — closes S-1. Separate authorized task; nothing database-writing happens before it.
3. **Disposable-database rehearsal** of the §6 sequence in order; run the §9.2 test list; fix failures in the migration files only (never patch the cloud database directly).
4. **Apply the §6 sequence** to the cloud project via the normal `supabase db push` / migration flow, Preview verification first; steps 1 and 8 deploy together (paired window).
5. **Application validation layer:** zod schemas, error mapping, change-set helper, read-projection mappers — unit-tested without UI.
6. **Read-path switch (step 8):** `queries.ts` → `list_products`/`get_product` RPCs; `model.ts` `is_low_stock`; `ProductStatus` boolean prop. Verify the four-role read matrix and M1 regression.
7. **Create flow:** `/inventory/new` + server action → `create_product`. Verify I-1, I-7, I-8.
8. **Edit flow:** `/inventory/[productId]/edit` + server action → `update_product` with `p_expected_updated_at`. Verify I-4, I-5, I-11, `40001` path.
9. **Security verification:** direct-write denial (I-2/I-3), direct-read denial, audit read rules, deactivated account (I-10), append-only (I-12).
10. **Regression + visual pass:** full test suite, M1 browser checks at four widths, create/edit gallery check (§9.4).
11. **Report + approval**, then commit/deploy only with explicit authorization.

Each step is independently reviewable. Steps 5–8 must not start before step 3 is proven on the disposable database, because the UI would otherwise depend on an unverified security boundary.

---

## Appendix — Sources inspected for this report

| Source | Result |
|---|---|
| `M2_PRODUCT_MANAGEMENT_WRITE_DESIGN.md` (M2 design) | **Verified** — decisions, schema gaps, migration sketch, test plan; updated in this task (§1 above) |
| `INVENTORY_READINESS_ASSESSMENT.md` §8 / S-1, §4.5, §5.3–5.4 | **Verified** — confirmed credential exposure (categories only), write surface, A-4 read exposure |
| `supabase/migrations/20261204130000_initial_schema.sql` | **Verified** — `product` (no `updated_at`), `audit_log` (no payload), `authorization` gaps |
| `supabase/migrations/20261204130200_functions_and_guards.sql` | **Verified** — helper functions, price trigger (`auth.uid()` NULL branch), append-only trigger, EXECUTE grants |
| `supabase/migrations/20261204130400_rls_policies.sql` | **Verified** — `product_select_active_account`, write policies, all table grants |
| `supabase/migrations/20261204140000_grant_product_writes.sql` | **Verified** — `grant insert, update on public.product to authenticated` |
| `src/lib/inventory/{queries,model}.ts`, `src/components/inventory/{product-list,product-detail}.tsx`, `src/app/inventory/{page,[productId]/page}.tsx` | **Verified** — M1 transport, projection and UI gating |
| `src/lib/auth/roles.ts` | **Verified** — permission matrix (`product.manage` for Staff; `product.price.change` Owner/Manager) |
| `src/lib/supabase/{server,client,proxy}.ts`, `src/lib/env.ts` | **Verified** — anon/publishable key only at runtime; no service-role import in app code |
| `docs/DEVELOPMENT.md`, `implementation-planning/supabase-account-transition/*`, `implementation-planning/phase-1/DEPLOYMENT_REPORT.md` (names/consumer facts only) | **Verified** — credential consumers, Vercel env scope, local-only keys |
| `scripts/{seed-test-users,verify-phase1}.mjs` | **Verified** — only consumers of the service-role key |
| Git status (before/after) | **Verified** — M1 modifications and untracked files preserved; no staging, commit, push or deploy |

No secret value was read, printed, copied, or written in this task. No `.env*` file was opened.

---

## M2.2 revision history

The M2.2 correction pass (`M2_2_DESIGN_CORRECTION_REPORT.md`) made six targeted changes and is the authoritative version of the items it covers:

1. Fixed read-RPC JSON contracts (`list_products` / `get_product`): fixed 12-key shape, per-role nulling, fail-closed errors, and application validation (§2 of the M2.2 report).
2. Corrected `updated_at` writes to a monotonic `greatest(clock_timestamp(), stored + interval '1 microsecond')` expression (§3).
3. Replaced the §6 steps 1/8 pairing with a phased cutover (A: additive migrations → B: app deployment → C: revoke), with rollback gates and no maintenance window required (§4).
4. Defined the identical-value update as a no-op (no audit row, no timestamp advance) and stated rollback prohibitions (§5).
5. Named R-1 (Staff lose Cost/Supplier) and R-4 (Staff keep selling price) as the only two narrow outstanding owner approvals (§6).
6. Corrected the Vercel OIDC token handling (issue source must be confirmed; not assumed dashboard-managed) above.

Sections above remain in force except where superseded by the M2.2 report.
