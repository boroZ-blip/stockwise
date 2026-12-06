# M2.2 — Design Correction Report

**Status:** design and documentation only. No migration was created or applied, no grant, policy, function or trigger was changed, no credential was rotated, no database write or seed ran, and no application source or test was modified. Approved decisions D-1…D-14 are unchanged.
**Companions:** `M2_PRODUCT_MANAGEMENT_WRITE_DESIGN.md` and `M2_1_SECURITY_HARDENING_AND_READINESS_REPORT.md` (each updated in this task only for consistency with the corrections below).
**Baseline preserved:** M1 working-tree changes, untracked files, screenshots and reports were not reset, cleaned, stashed, staged, or overwritten. Verified via Git status before and after.

Label key: **Verified** (read in this task), **Derived** (reasoned from verified sources), **Approved** (owner decision), **Proposed** (correction detail for implementation), **Blocker** (must clear before implementation).

---

## 1. Corrections made

| # | M2.1 issue | Correction |
|---|---|---|
| C-1 | Read RPCs were specified only as "JSON array / object (or `setof record`)" — ambiguous return type, no fixed field list, no missing/inactive/unknown-role behavior | Fixed JSON contracts with one fixed key set per function, per-role nulling rules, deterministic ordering, and fail-closed errors (§2) |
| C-2 | `update_product` set `updated_at = now()` — transaction-start time, not guaranteed strictly later than the stored value, so rapid edits could compare equal or stale | Monotonic write expression using `clock_timestamp()` vs stored value + interval (§3) |
| C-3 | Migration steps 1 (revoke SELECT) and 8 (read RPCs) only "deploy together" — order left a window where the live app could not read | Coordinated cutover: migrations and app deployment are separate sequences with verification gates, no window where the app cannot read (§4) |
| C-4 | Identical-value update behavior undefined (audit row? timestamp bump?) and rollback text permitted dropping audit columns | No-op policy defined: no audit row, no timestamp change. Rollback prohibitions made explicit (§5) |
| C-5 | R-1 (Staff lose Cost/Supplier) and R-4 (Staff keep selling price) listed as "Proposed" without a clear approval boundary | Named as the only two narrow outstanding owner approvals (§6) |
| C-6 | Vercel OIDC token described as a dashboard-managed token | Corrected to: repo-identified as a CLI/OIDC artifact, recorded as stale/unused by the app; revocation source must be confirmed from where it was issued (§8) |

No new product rule, role, or architecture was introduced. The `postgres` function-owner risk remains a documented residual risk with the existing mitigations; no dedicated owner role is proposed for M2.

---

## 2. Final read-RPC contracts

Both functions are `SECURITY DEFINER`, `search_path = pg_catalog`, fully qualified, and return **JSON** (not `setof record`, which PostgREST would expose as table columns with driver-dependent names). JSON guarantees the same fixed key set for every caller while the database controls which values are non-null per role.

### 2.1 `public.list_products()` → `json`

- Shape: JSON **array** of product objects, ordered by `product_name ASC, product_id ASC` (deterministic; no pagination in M2 — the approved set is ~30–50 products).
- Empty inventory returns `[]` (never NULL, never an error).

### 2.2 `public.get_product(p_product_id bigint)` → `json`

- Shape: one JSON **object** with the same key set as a list element.
- Missing row (including a malformed/excluded id that resolves to no row after the app-side id pattern check): raises SQLSTATE `P0002`, message `Product not found.` — the application renders the M1 not-found state.
- List vs detail differ only in cardinality (array vs single object). No additional detail-only keys are added, so validation and mapping share one code path.

### 2.3 Fixed key set, types, and per-role projection

All twelve keys are present in **every** response. A key the caller's role may not see is returned as JSON `null` (not omitted, not an error), so the client shape never varies. `null` therefore means "not authorized or genuinely unset"; the UI already distinguishes these by hiding rows the role cannot see, and the only columns whose stored value is legitimately nullable (`brand_name`, `selling_price`, `cost`, `supplier`) are exactly the ones the UI renders as `—`.

| Key | JSON type | Owner | Manager | Inventory Staff | Cashier |
|---|---|---|---|---|---|
| `product_id` | number (integer) | value | value | value | value |
| `product_name` | string, non-null | value | value | value | value |
| `brand_name` | string \| null | value | value | value | value |
| `variant` | string, non-null | value | value | value | value |
| `selling_price` | number \| null | value | value | value | value |
| `recorded_quantity` | number (integer), non-null | value | value | value | value |
| `low_stock_level` | number (integer) \| null | value | value | value | null |
| `is_low_stock` | boolean, non-null | value | value | value | value |
| `cost` | number \| null | value | value | null | null |
| `supplier` | string \| null | value | value | null | null |
| `updated_at` | string (ISO-8601 `timestamptz`), non-null | value | value | value | value |
| *(no other keys — ever)* | — | — | — | — | — |

Rules behind the table:

- `is_low_stock = (recorded_quantity <= low_stock_level)` is computed **in the database** and returned to every role, so Cashier renders the In Stock / Low Stock pill without ever receiving the raw threshold (FR-046/BR-02).
- Cashier receives `selling_price` because the existing POS shell is gated on `sale.record` and its approved copy is "Search products and take a payment" (**Verified** in `src/app/pos/page.tsx`); no new POS requirement is introduced by this design — price is simply not withheld from a role that must transact. Cashier receives nothing else restricted.
- Staff receive `selling_price` and the raw `low_stock_level` (operational need: stock monitoring) but not `cost`/`supplier` (NFR-033). Both Staff facts are the narrow approvals in §6.

### 2.4 Fail-closed errors (checked in this order, before any row is read)

| Condition | SQLSTATE | Message (constant, no internals) |
|---|---|---|
| `auth.uid()` is NULL | `42501` | `Not signed in.` |
| Account deactivated / `is_active_account()` false | `42501` | `Not signed in.` |
| `current_app_role()` is NULL, empty, or anything other than the four approved roles | `42501` | `Access denied.` |
| `get_product` row does not exist | `P0002` | `Product not found.` |
| Any other failure | (PostgreSQL default) | Application maps to generic error; raw text never rendered |

An unknown role never receives a broader projection: role membership is allow-listed by string equality against `'Owner' | 'Manager' | 'Inventory Staff' | 'Cashier'`, and any other value — including a future role added to `public.role` without a projection rule — fails at the third check. The write functions keep their stricter Owner/Manager gate (D-1…D-4); this section changes reads only.

### 2.5 Application validation and mapping

`src/lib/inventory/queries.ts` (implementation task) must treat every RPC payload as untrusted and fail closed (return `{ status: "error" }`, never a partial product):

1. `list_products` result must be an array; each element must contain all twelve keys with the types in §2.3 (`product_id`, `recorded_quantity`, `is_low_stock`, `updated_at`, `product_name`, `variant` present and correctly typed; prices accept `number | string | null`, as M1's mapper already does — **Verified** in `model.ts`).
2. `get_product` result must be a single object satisfying the same checks; `P0002` maps to `not-found` and `42501` to `error` (existing M1 mapping preserved).
3. `ProductSummary.lowStockLevel` becomes `number | null` (Cashier has no raw value); `ProductStatus` is fed `isLowStock` (the boolean) instead of recomputing from the raw threshold. Existing M1 component contracts otherwise unchanged.
4. `updated_at` is carried as an opaque string; it is never parsed into a JavaScript `Date` (see §3).
5. Unknown extra keys are ignored (forward compatibility) but never rendered; missing or mistyped required keys are an error.

---

## 3. Corrected concurrency behavior (D-11 retained)

D-11 is unchanged: `product.updated_at` + optimistic concurrency. The **update rule** is corrected.

### 3.1 Why `now()` alone is insufficient

`now()` (transaction timestamp) is constant within a transaction and reflects the transaction start. It does not guarantee a value later than the stored `updated_at` — two rapid edits can receive equal timestamps, and a long-running transaction can stamp a value older than a concurrent commit. A later edit compared against the stored value could then appear "unchanged" and silently accept stale data.

### 3.2 Corrected expression

Inside `update_product`, after locking the row and validating `p_expected_updated_at`, the write sets:

```sql
updated_at = greatest(clock_timestamp(), v_old.updated_at + interval '1 microsecond')
```

- `clock_timestamp()` returns the actual wall-clock time at evaluation, not the transaction start.
- `+ interval '1 microsecond'` guarantees strict advancement even when the clock has not moved since the previous write (PostgreSQL `timestamptz` resolution is microseconds).
- The `DEFAULT now()` on the column remains for the create path and migration backfill (empty table, so immaterial), but the edit path never relies on it.

Comparison stays as before: `p_expected_updated_at` is an opaque string converted to `timestamptz` **in PostgreSQL** (`p_expected_updated_at::timestamptz` after a guarded cast with error mapping to `40001`), compared with `IS DISTINCT FROM`. Mismatch → `40001`, no write, no audit row.

### 3.3 Disposable-database tests (added to the M2.1 test plan)

1. **Normal edit:** load → submit with the returned timestamp → success; stored `updated_at` is strictly later than the loaded value.
2. **Two rapid consecutive edits:** both succeed in sequence; each stored value is strictly later than the previous (no equality).
3. **Two concurrent edits, same expected timestamp:** both submit; exactly one succeeds, the other raises `40001`. The row lock (`SELECT … FOR UPDATE`) serializes them so the second comparison sees the winner's new timestamp.
4. **Stale edit:** submit with a pre-first-edit timestamp after a successful edit → `40001`; stored values and audit row count unchanged.
5. **Identical-value submission:** submit values equal to stored values (after the §5 normalization) with the current timestamp → no-op success: no audit row, no `updated_at` advance, no `40001`.
6. **Round trip:** `updated_at` read through `get_product`, held in form state, and submitted back unchanged compares equal (microsecond precision survives database → RPC → application → RPC).

---

## 4. Coordinated read-path cutover and recovery

The M2.1 §6 ordering (revoke first, RPCs later) is replaced by the sequence below. **Migration ordering and application deployment ordering are separate sequences**; each gate is verified before the next step begins. No gate leaves the deployed application unable to read inventory.

### 4.1 Sequence

| Phase | What happens | Gate before proceeding |
|---|---|---|
| **A. Migration** | Create `list_products()` / `get_product()` (+ all four functions per M2.1 §6 steps 4–7, audit columns, `updated_at`); grant EXECUTE to `authenticated`. **Table SELECT is NOT revoked.** The app still reads the table; the RPCs are additive and unused. | RPC smoke test as all four roles + `42501` checks on the disposable database and (after push) via scripts against the deployed project |
| **B. Application deployment** | `queries.ts` switches to the RPC read path; `model.ts`/`ProductStatus` consume `is_low_stock`. Deploy to Preview, verify, then Production. Table SELECT is still present, so the previous app build remains a valid fallback. | Four-role read matrix + M1 regression pass on the RPC path |
| **C. Migration** | Revoke `SELECT` (+ INSERT/UPDATE and write-policy drops per M2.1 §6 steps 2–3). The app no longer uses the table path, so nothing the app needs is affected. | Direct PostgREST denial verified for `SELECT *` / `cost` / `low_stock_level` / `supplier` / `selling_price` as every role; M1 regression re-run |

With this ordering **no maintenance window is required**: at every point the deployed application has a working read path (table before B, RPC after B; revoke only after B is proven). A window is needed only if the operator chooses to pause inventory traffic during phase C out of caution — it is optional, not structural.

### 4.2 Rollback and recovery (disposable-database rehearsal must cover each)

- **After A, before B:** rollback is "drop the new functions" (migration revert). The app never used them. No data or privilege change need be undone.
- **After B, before C:** rollback is "redeploy the previous app build." The table path still works because SELECT was never revoked. No database rollback is needed.
- **After C:** rollback is **never** "restore broad table SELECT." Recovery is a forward fix: redeploy the RPC-based app build, correct and re-push the RPC migrations, or — if inventory must be served immediately during an incident — apply a temporary, explicitly time-boxed grant of the non-sensitive columns only (`product_id, product_name, brand_name, variant, recorded_quantity`) to `authenticated`, with a recorded expiry and an owner incident note. Re-granting the full table (including `cost`, `low_stock_level`, `supplier`) as a rollback is prohibited in every phase (see §5).
- The disposable-database rehearsal executes A→B→C **and** rehearses rollback at each boundary, including confirming that the post-C denial matrix still holds after any forward-fix migration.

---

## 5. Audit no-op and rollback behavior (D-5, D-6, D-9, D-12 retained)

- **No-op policy (new, explicit):** if, after normalization (trim of text fields, empty-string → NULL for `brand_name`/`supplier`), every submitted value equals the locked stored value, `update_product` succeeds **without writing anything**: no product UPDATE (so `updated_at` does not advance), no audit row, no `40001`. Rationale: an audit row claiming a change that did not occur would falsify the trail, and advancing `updated_at` on a no-op would invalidate other editors' loaded forms for no reason. The application treats a no-op as a normal save (redirect with the same success state).
- **Change derivation (unchanged):** only fields passing `IS DISTINCT FROM` enter `changed_fields` / `old_values` / `new_values`, built from the locked row and accepted parameters. Create writes one row with all supplied fields and `old_values = {}`.
- **Audit failure:** any error during the audit INSERT (constraint, FK, trigger) aborts the single function transaction and rolls back the product write (D-6). There is no partial-success path.
- **Payload protection (unchanged, explicit):** `audit_log` keeps `SELECT`-only grants to `authenticated`, the `audit_log_select_owner_manager` read policy, no client INSERT/UPDATE path, and the `audit_log_append_only` trigger. The three payload columns inherit the table-level protection — there is no separate column grant to misconfigure, and the definer functions are the only write path.
- **Rollback prohibitions (new, explicit):** rolling back any step must **not** (a) restore broad product `SELECT`, (b) restore direct product `INSERT`/`UPDATE`, (c) drop the audit payload columns once they contain evidence (dropping them destroys the D-5 trail; keep the columns and stop writing them only in a deliberate forward fix), or (d) re-enable the insecure M1 table-read path as a "quick fix." Each prohibition is a constraint on the operator, not just a recommendation.

---

## 6. Role matrix and outstanding owner approvals

The M2 write matrix is unchanged: Owner/Manager only for create/edit including price/cost; Staff, Cashier and `recorded_quantity` have no write path (D-1…D-4, D-13, D-14). The read matrix is §2.3. Two items remain **narrow outstanding owner approvals** — they are information-access changes, not already-approved decisions, and must not be silently treated as approved:

| ID | Question | Proposed (this design) | If declined |
|---|---|---|---|
| **R-1** | May Inventory Staff stop receiving `cost`/`supplier` in product detail (an M1 behavior change — M1 currently shows both to Staff via `product.manage`)? | **Yes, remove** (NFR-033; Staff operational need is threshold + badge only) | Staff keeps receiving `cost`/`supplier` in `get_product`; Cashier restriction is unaffected |
| **R-4** | May Inventory Staff retain `selling_price` visibility (as in M1's list, and as Cashier needs it for POS)? | **Yes, retain** (no M1 change; operational need) | Staff receives `selling_price = null`; the M1 list price must then be hidden for Staff (bigger UI change) |

Cashier's read set (`product_id, product_name, brand_name, variant, selling_price, recorded_quantity, is_low_stock, updated_at`) is confirmed sufficient for the **existing** POS workflow, which today is only a permission-gated shell with no implemented sale screen (**Verified**, `src/app/pos/page.tsx`). No future POS requirement is assumed or invented here.

---

## 7. SECURITY DEFINER hardening (unchanged, plus fail-closed roles)

All M2.1 §3.2 requirements stand: pinned `search_path = pg_catalog`, full qualification, `auth.uid()` identity, active-account validation, explicit role checks, no caller-supplied actor/audit payload, no quantity parameter, server-derived change set, atomic writes, `EXECUTE` only for `authenticated`, safe stable errors. M2.2 adds the fail-closed rule from §2.4 (allow-list of the four approved roles; anything else → `42501`) to **all four** functions, including the read RPCs. No new database owner role and no broader security framework is introduced for M2; the `postgres` function-owner residual risk from M2.1 §3.4 stands with its documented mitigations (a)–(f).

---

## 8. Credential rotation boundary (S-1) — technical correction only

No credential was rotated, read, printed or copied in this task, and `.env.local` was not opened. The existing checklist (M2.1 §8) is otherwise retained, with one correction:

- **Corrected (C-6):** `VERCEL_OIDC_TOKEN` was described as a "Dashboard → Tokens / OIDC settings" token. Project records describe it as a CLI/OIDC artifact preserved in `.env.local`, stale and **unused by the app** (supabase-account-transition rebuild report; names only). It is therefore **not** assumed to be a manually managed dashboard token. The rotation task must first determine where the token was issued (Vercel OIDC federation vs. a CLI-issued token) and how it is revoked/refreshed at that source; if it proves stale/unused, the safe action may be deletion from `.env.local` rather than rotation. Its confirmed-exposed status (finding S-1) is unchanged in kind — it traveled with the other printed values — but only the rotation task, with evidence of its origin, can state the exact revocation step.
- S-1 remains a **prerequisite** for all database-writing implementation. The exact revocation mechanics for C-1…C-3 (Supabase key regeneration, DB password, test-user password) are unchanged from M2.1 §8.4–8.5.

---

## 9. Remaining implementation blockers

| ID | Item | Status |
|---|---|---|
| **S-1** | Credential rotation C-1…C-4 before any database-writing work (incl. C-6 token-origin confirmation) | **Blocker** |
| **R-1, R-4** | Owner approval of the two Staff read-projection changes (§6) | **Blocker** only for the read-RPC projection; the write path does not depend on them |
| **B-1/B-2 + read exposure** | Direct product write/read grants | Closed by the §4 phase-C migration; **Blocker** until rehearsed and deployed |
| **B-5/M03** | Approval queue schema gaps | **Blocker** for M03 only; out of M2 scope (D-7) |
| Disposal rehearsal | §4 sequence A→B→C with rollback at each gate + §3.3 concurrency tests | **Blocker** for cloud migration |

No other owner decision is outstanding for M2. No new design milestone is proposed.

---

## 10. Recommended next-step sequence

1. **Owner confirms R-1 and R-4** (narrow; the rest of the design proceeds regardless).
2. **S-1 credential rotation** as its own authorized task (M2.1 §8.5, with the §8 correction above). Never expose values.
3. **Disposable-database rehearsal:** full §4 (A→B→C, rollback at each boundary) plus §3.3 tests; fix only in migration files.
4. **Implementation** in M2.1 §11 order, now with the §4 cutover phasing: (A) migrations additive-only → (B) read-path app switch → (C) revoke + write-path app flows, with the §2.5 validators and §5 no-op policy.
5. **Verification and report**, then commit/deploy only with explicit authorization.

STOP after this report, awaiting the §10 step 1 authorization.
