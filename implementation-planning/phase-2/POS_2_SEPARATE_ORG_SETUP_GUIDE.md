# POS-2 Rehearsal — Separate Supabase Organization Setup Guide

**Status: PREPARED, NOT EXECUTED. Revised after review (see the "Revisions" note at the end).** This guide describes what to do once a separate Supabase account/organization with a free project slot is available. **Do not run any step until the owner explicitly authorizes.** It covers the disposable project for `implementation-planning/phase-2/POS_2_DATABASE_REHEARSAL_REPORT.md` (the blocked rehearsal) and references `POS_2_REHEARSAL_ENVIRONMENT_DISCOVERY.md` (why the current org cannot host it).

**Hard boundaries (apply to every step):** never touch the active project `stockwise` (`tvrvduanettzwuqgttoo`); never pause/resume/delete/reset/transfer any existing project; no plan upgrades; no deploys; no commits/pushes; no printing or persisting credentials; synthetic data only. The word "reset" below refers **only** to `supabase db reset` on the **disposable rehearsal project** — never to any existing project.

---

## 1. Prerequisites

- [ ] Owner provides a **separate Supabase account/organization** with an available Free-tier project slot, and explicitly authorizes CLI login to it (see §3).
- [ ] Supabase CLI **3.5.0** installed and authenticated (`supabase whoami` shows the new account).
- [ ] Repository baseline verified (§6) — branch, HEAD, working tree, and all 8 migration files present.
- [ ] No Docker / no local Supabase (rehearsal is Supabase Cloud only).

## 2. Owner actions (before any agent step)

1. Confirm — in writing in the chat — the separate account to use, e.g. "Authorize login to account X and rehearsal in organization Y."
2. If the CLI currently holds the stockwise account's token, agree on how the switch happens (owner runs `supabase login` themselves, or authorizes the agent to run it with a token the owner supplies out-of-band — never paste tokens into chat). Record which account is active before and after.
3. Confirm the rehearsal project name: `stockwise-pos2-rehearsal` (unmistakable, disposable).
4. Confirm region: `ap-southeast-1` (Singapore). Plan: Free tier only — never upgrade.

## 3. Safe CLI sequence (after owner authorization)

Run in the repository root. **Each step is a stop point until the owner says continue.**

| # | Command | Purpose | Stop point? |
|---|---|---|---|
| 1 | `supabase whoami` | Verify the active account is the separate one, **not** the stockwise account | ⛔ STOP — verify identity |
| 2 | `supabase orgs list` | Confirm the target org ID is listed and is **not** `alqjvzjoijoivswzlllm` | ⛔ STOP — verify org |
| 3 | `supabase projects list` | Confirm the org has a free slot; record existing projects (none should be Stockwise) | ⛔ STOP — verify headroom |
| 4 | `supabase projects create stockwise-pos2-rehearsal --org-id <org> --region ap-southeast-1 --db-password "$PW"` | Create the disposable project. Generate `$PW` with `node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"` in the same shell invocation; never echo it; unset after. No `--high-availability`, no paid add-ons. | ⛔ STOP — record new ref + URL |
| 5 | Confirm the returned reference **≠ `tvrvduanettzwuqgttoo`** (and ≠ `jeqjkmeqailzmqngqqln`), then `supabase link --project-ref <new-ref>` | Switch the CLI link to the disposable project only | ⛔ STOP — verify `supabase projects list` shows the rehearsal project as linked and `tvrvduanettzwuqgttoo` as **not** linked |
| 6 | `supabase db push --dry-run --remote` | Preview what would be applied — expect exactly the 8 migrations in §4, in order | ⛔ STOP — diff the list |
| 7 | Apply migrations in batches via `db reset` (§4) | Each batch is followed by its test gate (§5) | ⛔ STOP after each batch + gate |

**Environment variables for the rehearsal:**
- **None for the app** — the rehearsal does not run the app and must **not** change `.env.local` / Vercel variables. The app's `SUPABASE_URL` / anon / service keys continue to point at the active project and are never used against the rehearsal project.
- **CLI only:** the account's existing Supabase CLI authentication (steps 1–2). Remote database commands accept `--remote` (linked project) and `--password` for the project DB password (needed only if the link lacks it; the password is passed via env var, never printed, never stored).
- **For §5 tests:** synthetic identifiers only (documented in the test SQL, kept in `/tmp` rehearsal scripts, never committed): user UUIDs, product SKUs `TST-…`, client references `rehearse-…`. For authenticated-API tests, `SEED_TEST_USER_PASSWORD` and the **rehearsal project's** service-role key are passed as real environment variables (never written into `.env.local`, which points at the active project — see §5.4).

**What not to do:** never run `supabase link` back to the active project during rehearsal; never point any app env var at the rehearsal project; never `db push`/`db reset` while linked to anything other than the rehearsal ref.

## 4. Migration application — verified batching method

**CLI fact (verified from the installed CLI 3.5.0 `--help`):** `supabase db push` applies **all** pending migrations at once and has no per-migration flag. There is no supported flag to push a subset, and this guide does **not** use any unsupported workaround: no migration files are edited, moved, renamed, or removed; no migration-history entries are inserted, deleted, or falsified; raw SQL (`db execute`) is **never** used to apply migrations (test fixtures and queries only, §5).

**Batched method (migration-history-safe):** `supabase db reset --remote --version <version>` (also `--last <n>`) rebuilds the disposable database from migrations up to the given version, with history maintained by the CLI itself. Because the project is disposable, rebuilding from scratch per batch is acceptable — but it **wipes data**, so test fixtures must be re-seeded after each reset (fixture SQL is idempotent and lives in `/tmp`, not the repo). The exact reset semantics will be confirmed at step 7a on the empty disposable project before any data exists.

| Batch | Command | Migrations applied (cumulative) | Gate |
|---|---|---|---|
| 1 | `supabase db reset --remote --version 20261204140000` | 1–5 (base schema, helpers/guards, RLS, reference data, product grants) | ⛔ STOP — §5.1 schema validation |
| 2 | `supabase db reset --remote --version 20261206090000` | 1–6 (+ M2 Phase A: `product.updated_at`, audit payload columns, 4 RPCs) | ⛔ STOP — §5.2 M2 Phase A tests |
| 3 | Phase B static review (§5.3) must pass **first**, then `supabase db reset --remote --version 20261206090100` | 1–7 (+ M2 Phase C revokes) | ⛔ STOP — §5.3 denial matrix |
| 4 | `supabase db reset --remote --version 20261206120000` | 1–8 (+ POS-2 columns, index, `create_sale()`/`build_sale_result()`) | ⛔ STOP — §5.4 POS-2 matrix |

**Fallback (only if `db reset --remote` behaves unexpectedly on the empty project):** one explicitly authorized `supabase db push --remote` applying all 8 migrations in timestamp order, stopping immediately on any failure. This fallback is documented because it is the CLI's canonical path — note that it cannot enforce the Phase A→tests→Phase C gate mid-run, so the §5.3 static Phase B review (which already passes, §5.3) must be fully passed beforehand and §5.2/§5.3 tests run afterwards in order. **No other migration method is permitted.**

Full order (from repository history; POS-2 depends on Phase A columns and must come last):

| # | Migration | What it provides |
|---|---|---|
| 1 | `20261204130000_initial_schema.sql` | Core tables |
| 2 | `20261204130200_functions_and_guards.sql` | Helpers (`can_read_sale`, role derivation from `auth.uid()`), triggers |
| 3 | `20261204130400_rls_policies.sql` | RLS policies + SELECT-only sale grants |
| 4 | `20261204130600_reference_data.sql` | 4 roles; payment methods `cash`, `e-wallet` |
| 5 | `20261204140000_grant_product_writes.sql` | Product INSERT/UPDATE grants + sequence usage |
| 6 | `20261206090000_m2_product_management_phase_a.sql` | **M2 Phase A:** `product.updated_at`, audit payload columns, 4 RPCs (`list_products`, `get_product`, `create_product`, `update_product`) |
| 7 | `20261206090100_m2_phase_c_revokes.sql` | **M2 Phase C:** direct product-table revokes (only after §5.3 passes) |
| 8 | `20261206120000_pos2_create_sale.sql` | **POS-2:** `sale.client_reference`, `sale.request_fingerprint`, partial unique index, `build_sale_result()` + `create_sale()` RPCs |

If any migration fails: **stop the sequence, diagnose, and rerun from a clean disposable database** (re-`reset` to the last good version). Never mark a failed migration as applied.

## 5. Test checklist (synthetic data only)

### 5.0 What SQL-level tests can and cannot prove (test-validity rule)

The M2/POS-2 RPCs are `SECURITY DEFINER` with `set search_path = pg_catalog` (verified in both migration files), and identity/role checks inside them derive from `auth.uid()`. Two distinct levels of testing exist:

- **SQL-level simulation** (`supabase db execute` + `set_config('request.jwt.claims', …)`): executes as the `postgres` role. Inside a definer function this can faithfully test the function's own logic (authorization branches, validation, transaction behavior) — but a **pass here does NOT prove authenticated-user RLS behavior**, because the definer's table access bypasses RLS and the simulated claims are not a signed GoTrue JWT.
- **Authenticated API tests**: real signed JWTs for synthetic users, exercised through PostgREST (same path the app uses: GoTrue JWT → `request.jwt.claims` → RLS policies + RPC execute grants). Only these prove RLS and role behavior end-to-end.

The JWT claim format is the standard Supabase one: `auth.uid()` reads the `sub` claim (user UUID) from `request.jwt.claims`. For simulation, set claims as `json_build_object('sub', '<uuid>', 'role', 'authenticated')` via `set_config(..., true)` in the same transaction as the call. **Every test result must be labeled with which level it used.**

### 5.1 Migration application & schema validation (SQL-level)

- [ ] `supabase migration list --remote` shows exactly the migrations applied per batch.
- [ ] Expected objects exist: `product.updated_at` (monotonic `greatest(clock_timestamp(), stored + interval '1 microsecond')`), audit payload columns, `sale.client_reference`, partial unique index on `(client_reference)` where not null, `create_sale()` / `build_sale_result()` functions.
- [ ] Reference data present: 4 roles, `cash` + `e-wallet` payment methods.

### 5.2 M2 Phase A verification (SQL-level for RPC logic; API-level for RLS — see §5.4)

- [ ] `list_products()` / `get_product()` return role-correct projections (sensitive fields only for `product.manage` roles).
- [ ] `create_product()` / `update_product()` work for authorized roles; **rejected** (`42501`) for Cashier/Inventory Staff writes.
- [ ] Optimistic concurrency rejects stale `updated_at` (`40001`); identical edits are no-ops (no audit row).
- [ ] Product update + audit insertion are atomic (forced audit failure rolls back the update).

### 5.3 Phase B access-pattern review (static, read-only — must pass before Phase C)

Verified from the current tree (this revision):

- **App runtime (`src/`) uses RPCs for all product operations:**
  - `src/lib/inventory/queries.ts` — `rpc("list_products")`, `rpc("get_product", …)`
  - `src/app/inventory/actions.ts` — `rpc("create_product", …)`, `rpc("update_product", …)`
  - `src/lib/inventory/management.ts` / `model.ts` — RPC parameter types only.
- **No direct `product`-table access exists anywhere in `src/`** (no `from("product")` in app code).
- Direct table reads that **do** exist in `src/` are unrelated to product: `stock_movement` (`src/lib/inventory/movements.ts` — M3 read path) and `payment_method` (`src/app/pos/page.tsx` — reference-data lookup).
- **Not app runtime:** `scripts/verify-phase1.mjs` uses `admin.from("product")` — a Phase-1 verification script run with the service-role key against the live project; it is not deployed app code and is not part of the rehearsal path (and must never be pointed at the rehearsal project).
- Unit tests (`tests/`) mock the RPCs; no direct product-table access.

**Conclusion: Phase B passes statically** — the app does not rely on direct product-table reads. Re-confirm at execution time (the tree must match §6 baseline; any direct product access found then blocks Phase C).

After Phase C is applied (Batch 3):

- [ ] Unauthorized direct product-table access fails; RPC access continues to work for all four roles (Owner, Manager, Cashier, Inventory Staff) — **tested at API level** (§5.4), not just SQL level.

### 5.4 POS-2 verification — error-identity assertions

`create_sale()` raises **both** stale-price and idempotency-conflict errors with SQLSTATE `40001`, distinguished only by message text (verified in the migration SQL), and the client (`src/lib/pos/sale.ts` `mapSaleError`) maps them by message regex. Tests must therefore assert the **exact (code, message) pair**, never the code alone:

| Case | SQLSTATE | Exact message | Client kind |
|---|---|---|---|
| Stale price | `40001` | `Price changed. Review and confirm again.` | `stale-price` |
| Key conflict (same key, different payload) | `40001` | `This checkout key was already used with different details.` | `key-conflict` |
| Generic savepoint failure | `40001` | `The sale could not be recorded. Try again.` | `error` |
| Insufficient stock | `22023` | `Insufficient stock.` | `insufficient-stock` |
| Auth/role denial | `42501` | `Not signed in.` / `Access denied.` | `denied` |

- [ ] **Successful sales:** single-product cash, multi-product cash, e-wallet; exactly one payment per sale; both payment-method references match; receipt created; signed negative stock movement; correct deduction; correct audit event/payload (`Sale Recorded`, `sale:<sale_id>` ref) and actor context.
- [ ] **Duplicate cart lines** merged into one product line.
- [ ] **Authorization:** Owner/Manager/Cashier can record; Inventory Staff and anonymous cannot; inactive accounts rejected.
- [ ] **Cashier visibility:** own sale + receipt readable; another Cashier's sale not readable; Owner/Manager approved visibility intact.
- [ ] **Inventory & concurrency:** insufficient stock blocks; quantity never goes negative; movement quantity = negative deduction; concurrent purchases can't oversell (parallel `db execute` sessions); deterministic product locking; `updated_at` advances per M2 semantics.
- [ ] **Idempotency (6 cases):** same key + same payload → original sale; same key + different payload → exact `40001` key-conflict message above; concurrent same-key → exactly one sale; retry after commit → original result; retry after rollback → can create; different keys → distinct sales. Row counts verified for sale/payment/receipt/line-item/stock-movement/audit.
- [ ] **Stale price:** price change between cart and confirm → exact `40001` stale-price message above with **zero** writes; re-confirm at reviewed price succeeds with the authoritative price.
- [ ] **Atomic rollback:** test-only triggers inject failure at each insert point (sale, line, payment, receipt, stock movement, product update, audit) — every case leaves **no** partial sale or deduction. Triggers are dropped after the test; no production bypass is added.
- [ ] **Payment consistency:** dual payment-method references always match; e-wallet fields optional (`N/A` for cash); change shown computed display-only.

**Authenticated-API requirement:** RLS/role tests (authorization matrix, Cashier visibility, Phase C denial) must run as real signed-in synthetic users. Provision them exclusively via `scripts/seed-test-users.mjs` (emails on the reserved `.test` domain), with `NEXT_PUBLIC_SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` / `SEED_TEST_USER_PASSWORD` set as **process environment variables pointing at the rehearsal project** — the script honors real env vars over `.env.local` (which must stay pointing at the active project and is never edited). Each role then signs in with the supabase-js client and calls RPCs/reads through PostgREST, producing genuine JWTs. SQL-level `request.jwt.claims` simulation may additionally be used for RPC-logic tests, labeled as simulation. All test identities remain synthetic; no real personal data.

### 5.5 Application regression (after database tests)

- [ ] `npm test` (138/138), `npm run typecheck`, `npm run lint`, `npm run build`, `git diff --check` — all pass. Narrowly scoped local corrections only if a POS-2 defect is found; approved business-rule changes require a new owner decision.

## 6. Repository baseline (verified for this revision)

Recorded before any rehearsal and to be re-verified at execution:

| Item | Value at guide revision |
|---|---|
| Branch | `phase-1.5-final-review` |
| HEAD | `c3b0f33` ("fix(ui): preserve approved Stockwise visual and keyboard corrections") |
| Working tree | 35 entries (includes uncommitted POS-2 implementation + reports; **no reset/clean/stash/discard permitted**) |
| Migration files | All 8 present: `20261204130000_initial_schema.sql`, `20261204130200_functions_and_guards.sql`, `20261204130400_rls_policies.sql`, `20261204130600_reference_data.sql`, `20261204140000_grant_product_writes.sql`, `20261206090000_m2_product_management_phase_a.sql`, `20261206090100_m2_phase_c_revokes.sql`, `20261206120000_pos2_create_sale.sql` |
| CLI | Supabase CLI 3.5.0 |

- Later commits are acceptable **only after** confirming the 8 required migrations and the POS-2 implementation files (`src/lib/pos/sale.ts`, `src/app/pos/actions.ts`, `src/components/pos/*`, `20261206120000_pos2_create_sale.sql`) are present and unchanged, or intentionally revised with the change documented in the rehearsal report.
- **Never** reset, clean, stash, or discard existing work to prepare for rehearsal.

## 7. Cleanup considerations

- **Do not delete the rehearsal project** at the end — leave it available for inspection until the owner separately authorizes cleanup (per the original rehearsal boundary).
- Owner may, at their discretion: pause it to stop background compute, or delete it once the report is accepted — both are owner actions, not agent actions under this guide.
- Test fixtures are synthetic and confined to the disposable project; no cleanup of the active project is ever needed (nothing was written there).
- Rollout to the active project is a **separate, later authorization** — a successful rehearsal does not authorize live migration or deployment.

## 8. Explicit stop points (do not proceed past any of these without owner go-ahead)

1. ⛔ Before logging into the separate account (owner provides the account + explicit authorization).
2. ⛔ After `whoami` / `orgs list` / `projects list` (identity, org, and headroom checks).
3. ⛔ After project creation (record ref; confirm it is **not** `tvrvduanettzwuqgttoo`).
4. ⛔ After linking (confirm the linked ref is the rehearsal project only).
5. ⛔ After `db push --dry-run --remote` (confirm the 8-migration list), and after confirming `db reset --remote` behavior on the empty project (step 7a).
6. ⛔ After each batch + its test gate (Batches 1–4, §4); Phase C additionally requires the §5.3 static Phase B review to pass.
7. ⛔ After the POS-2 verification matrix (§5.4) — report results; **stop. Do not proceed to active-project rollout.**

## 9. Limitations — what remains unverified

- **`db reset --remote --version` exact behavior on a remote disposable project** (data wipe + history rebuild) is taken from the CLI 3.5.0 `--help` text and standard Supabase semantics; it will be confirmed live on the empty disposable project (stop point 5) before any test data exists. If it differs, use the §4 fallback (single `db push`) with the §5.3 review fully passed beforehand.
- **Every database behavior is unverified until executed** — all §5 claims (RPC logic, RLS, idempotency race, rollback, concurrency) are planned tests, not results. No SQL from migrations 6–8 has ever been executed against any database.
- **JWT/claims behavior in the deployed environment** (GoTrue `sub` → `auth.uid()`) is well-established Supabase behavior but will only be *proven* by the §5.4 authenticated-API tests; SQL-level claim simulation is labeled as simulation wherever used.
- **Message-based error mapping** (`mapSaleError` regexes) is verified statically against the SQL strings; the regex fragility (message text is the only discriminator for the two `40001` cases) is a known design property, not a defect — the exact-message assertions in §5.4 pin the contract.

**Revisions in this version:** (1) migration batching replaced with verified `db reset --remote --version` + documented single-push fallback; (2) Phase B review performed statically with exact file/line evidence; (3) SQL-level vs authenticated-API test validity distinguished, with `seed-test-users.mjs` env handling for the rehearsal project; (4) POS-2 error differentiation pinned to exact (SQLSTATE, message) pairs; (5) repository baseline recorded.

**STOP — awaiting owner authorization to use a separate Supabase organization.**
