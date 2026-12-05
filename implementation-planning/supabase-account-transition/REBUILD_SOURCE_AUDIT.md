# STOCKWISE — Rebuild Source Audit (Phase A) + New-Project Status (Phases B–C)

**Date:** 2026-12-04 · **Branch:** `phase-1.5-final-review` · **HEAD:** `9128062`
**Mode:** read-only inspection, plus one authorised project-creation attempt (Phase C) which was **refused by the platform**.
**Outcome:** Phase A complete. Phase B verified except plan/limits, which the creation attempt then proved. **Phase C BLOCKED** — no project was created, therefore Phases D–G were not started.

---

## 0. Repository state at start (preserved)

| Item | Value |
|---|---|
| Repo root | `C:/Users/iancr/Desktop/AppDev` |
| Branch | `phase-1.5-final-review` |
| HEAD | `9128062` `docs(supabase): add account transition audit and preservation inventory` |
| Working tree before this task | 1 modified + 4 untracked files, all in `implementation-planning/supabase-account-transition/` (the previous checkpoint's documents) |
| Action taken on them | **none** — left exactly as found, not staged, not committed, not reverted |

---

## 1. Migration inventory (authoritative source, unmodified)

Five files in `supabase/migrations/`, applied in filename order. Checksums recorded now so the rebuild can be proven to use identical SQL:

| # | File | SHA-256 | Purpose |
|---|---|---|---|
| 1 | `20261204130000_initial_schema.sql` | `1c1af67bd3b424f0310efa1e603ff2227347e6cb920b2683c277f553e9acb1be` | 20 tables, PK/FK, CHECK constraints, 24 indexes |
| 2 | `20261204130200_functions_and_guards.sql` | `04fde3021814b02eee32cee663a0c1a90b641d9f04fdb14d88330f90c38a8652` | 9 functions, 3 triggers, execute grants |
| 3 | `20261204130400_rls_policies.sql` | `8babf45016573d4800fb96ce18a666eac405dc30745bab767fb9d72264b08fb9` | RLS on 20 tables, 31 policies, revoke-then-grant privileges |
| 4 | `20261204130600_reference_data.sql` | `07e3731dc42adff4840fb376fc8cae8ff0dc325e93df224c68564aa82f66d7cf` | 4 roles, 2 payment methods (idempotent) |
| 5 | `20261204140000_grant_product_writes.sql` | `c43067abeff68df2d29901f911c4a348ee2401ed6b20560c8c130f296c7ab06d` | `insert, update` on `product`; `usage, select` on all sequences |

Other source artifacts:

| Artifact | State | Note |
|---|---|---|
| `supabase/config.toml` | present, 623 B | local-stack descriptor; `project_id = "stockwise"`, `[auth] enable_signup = false`, `[auth.email] enabled = false`, `site_url = http://localhost:3000` — **describes local only, never pushed** |
| `supabase/seed.sql` | present, comment-only | creates no users, holds no values |
| `supabase/functions/` | **absent** | no Edge Functions to recreate |
| `supabase/tests/` | **absent** | no pgTAP suite |
| `supabase/.temp/` | present, git-ignored | holds **old** project ref `jeqjkmeqailzmqngqqln`, org id, pooler URL (contains the old DB password — not read, not printed, must be replaced) |
| Migrations modified | **no** | checksums above are the current bytes |

---

## 2. Database structure represented by the migrations

### 2.1 The 20 approved entities (ERD V1.1 §4)

`role`, `payment_method`, `user_account`, `user_device`, `product`, `sale`, `sale_line_item`, `receipt`, `payment`, `stock_movement`, `inventory_count`, `count_line`, `inventory_adjustment`, `return_refund`, `correction`, `cancellation`, `authorization`, `audit_log`, `chat_session`, `chat_message`.

Key structural facts (all read from migration 1):

- Surrogate keys are `BIGINT GENERATED ALWAYS AS IDENTITY` (ERD's `INTEGER` placeholders, assumption G-24); datetimes are `TIMESTAMPTZ`; money is `NUMERIC(10,2)`; enum-like columns are `TEXT` + `CHECK`.
- `user_account.user_id` is `UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT ON UPDATE RESTRICT` — the approved identity mapping. `password` is deliberately **not** duplicated.
- `receipt.sale_id` and `payment.sale_id` are `NOT NULL UNIQUE` (REL-12, REL-26 provisional); `cancellation.sale_id` `NOT NULL UNIQUE` (REL-22).
- `correction` enforces exactly one target via `check (num_nonnulls(target_sale_id, target_movement_id) = 1)` (RA-4 / REL-20/21).
- `count_line.difference` is `GENERATED ALWAYS AS (counted_quantity - system_quantity) STORED`.
- `stock_movement` carries the conditional rules: `sale_id` required iff `movement_type = 'sale'`, reason required for adjustments, supplier/purchase_cost/reference required when received.
- `payment_method.method_name` has **no** CHECK (open set, FR-063).
- `authorization.status` only `pending|approved` — deliberately no rejected state (G-10/G-26).
- No `created_at/updated_at`, no `Sale.status`, no supplier table, no AI-proposal table, no soft-delete column — all open decisions preserved.
- All 29 ERD relationships are implemented as documented in `implementation-planning/phase-1/DATABASE_MIGRATION_REPORT.md` §3 (REL-01…REL-29), including the two documented non-table-level gaps (REL-10 "at least one line", REL-18 reverse traceability).

### 2.2 Functions (9) and triggers (3) — migration 2

| Object | Kind |
|---|---|
| `current_app_role()`, `is_active_account()`, `is_owner_or_manager()`, `can_manage_products()`, `can_read_sale(bigint)`, `owns_chat_session(bigint)` | `STABLE SQL`, `SECURITY DEFINER`, `set search_path = public, pg_temp`, caller identity derived only from `auth.uid()` |
| `enforce_price_change_authorization()`, `enforce_role_assignment_rules()`, `enforce_audit_log_append_only()` | `plpgsql`, `SECURITY DEFINER` |
| `product_price_change_guard` (BEFORE UPDATE on `product`), `user_account_role_guard` (BEFORE UPDATE on `user_account`), `audit_log_append_only` (BEFORE UPDATE OR DELETE on `audit_log`) | triggers |

All guards allow a trusted server context (`auth.uid()` IS NULL) so migrations/seeding/`SECURITY DEFINER` RPCs can act.

### 2.3 RLS and grants — migration 3 (+5)

- `alter table … enable row level security` on **all 20 tables** (no exceptions, no `FORCE`).
- **31 policies**: reference tables and operational tables readable by any *active* account; `sale`/`sale_line_item`/`receipt`/`payment` gated by `can_read_sale()` (Owner/Manager see all, Cashier only own); adjustments/returns/corrections/cancellations/authorizations/audit log are Owner/Manager only; `chat_*` strictly `auth.uid()`-owned; `user_account`/`user_device` self-or-managed; `product` insert/update for managers (Owner/Manager/**Inventory Staff**).
- Privileges: `revoke all … from anon` and `from authenticated` first, then `grant select` per table, `insert,update on user_device`, `update on user_account`, `select,insert,update on chat_session`, `select,insert on chat_message`, plus migration 5's `insert,update on product` and sequence usage.
- **Net effect: deny-by-default.** `anon` holds no table privilege, so an unauthenticated PostgREST read fails before RLS is consulted.

### 2.4 Reference data — migration 4

`role`: Owner, Manager, Cashier, Inventory Staff · `payment_method`: cash, e-wallet. Both idempotent (`on conflict do nothing`), so a re-run cannot duplicate them.

### 2.5 Auth ↔ application identity

`auth.users.id` → `public.user_account.user_id` (1:1, FK RESTRICT). Every RLS helper resolves the caller through `user_account` + `role` + `status = 'active'`, so **an auth user with no provisioned row has no access at all**, and deactivation revokes access without touching Auth.

---

## 3. Application dependencies on the Supabase project

| Area | Finding |
|---|---|
| Server client | `src/lib/supabase/server.ts` — `createServerClient` with `@supabase/ssr`, cookie-based session, **anon key only** (comment: service-role must never reach this code) |
| Middleware | `src/lib/supabase/proxy.ts` — refreshes the session cookie via `auth.getUser()`, redirects unauthenticated users on protected paths, keeps `?next=` except `/dashboard` |
| Env validation | `src/lib/env.ts` — zod requires `NEXT_PUBLIC_SUPABASE_URL` (valid URL) + `NEXT_PUBLIC_SUPABASE_ANON_KEY` (min 20 chars). Only these two are read at runtime |
| Auth calls | `signInWithPassword`, `signOut`, `resetPasswordForEmail` — no `signUp`, no OAuth, no OTP |
| **Hard-coded old project references in `src/`** | **none** — grep for `jeqjkmeqailzmqngqqln` and `supabase.co` in `src/` returns only the example URL inside the zod error message (`https://<ref>.supabase.co`), i.e. a placeholder, not the real ref |
| Where the old ref/keys actually live | `.env.local` (git-ignored): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_PASSWORD`, `SEED_TEST_USER_PASSWORD`, `VERCEL_OIDC_TOKEN`; Vercel **Preview** and **Production**: the two `NEXT_PUBLIC_*` names; `supabase/.temp/project-ref` + `pooler-url`; `.vercel/project.json` (Vercel project, not Supabase) |
| Runtime need for the service-role key | only `scripts/seed-test-users.mjs` and `scripts/verify-phase1.mjs` — **no application code path** |
| Schema-dependent behaviour to re-verify | login → `user_account` role lookup; five-tab permission gating (`product.view`, `sale.record`, `report.view`); `/unauthorized` for unprovisioned accounts; price-change guard; audit append-only guard; chat ownership |

### 3.1 What `scripts/verify-phase1.mjs` does (inspected, not yet updated)

31 assertions in five groups: PostgREST introspection (20 tables + approved attributes of 7 tables), sign-in for the four test users, role model (`role` names, Owner reads 4 accounts, Cashier reads 1), sensitive-table isolation (audit/return/authorization invisible to Cashier), deny-by-default writes (Cashier cannot insert sale/product; Inventory Staff can create a product but cannot change price; Owner/Manager can), chat isolation (no cross-user session read, no cross-user message insert), anonymous denial, then **cleanup** of probe rows through the service-role key and a zero-leftover check.

Two consequences for the rebuild: it needs `SEED_TEST_USER_PASSWORD` to match the new users, and it **writes and deletes probe rows** — safe to run only against the new project, never against the old (which is being retired anyway).

---

## 4. Differences versus the previous preservation inventory

| Inventory claim | This inspection | Verdict |
|---|---|---|
| 5 migrations, in order | 5 files, same names/order; checksums now recorded | **CONFIRMED**, now cryptographically pinned |
| 20 tables / 31 policies / 9 functions / 3 triggers | matches migration source exactly | **CONFIRMED** |
| RLS on 20 tables | `enable row level security` × 20 | **CONFIRMED** |
| Reference data 4 roles + 2 methods | migration 4, idempotent | **CONFIRMED** |
| `user_account.user_id` → `auth.users.id` | FK with RESTRICT | **CONFIRMED** |
| Storage 0 buckets | unchanged (old project, read-only earlier) | **CONFIRMED** (previous audit) |
| "No Realtime usage in `src/`" | no `.channel(` / `.storage.` / `functions.invoke` in `src/` | **CONFIRMED** |
| Indexes: inventory said "declared, live count NOT VERIFIED" | migration declares FK + ordering indexes (15 before line 360, remainder after) | **unchanged — still not counted live** |
| `.env.example` variable names | `read_files` refuses `.env*` files; names confirmed earlier via pattern-only grep: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_PASSWORD`, `SEED_TEST_USER_PASSWORD` | **CONFIRMED via names-only read** |
| "No backup exists" | still none created | **unchanged** |

**No material discrepancy found.** The source tree is a complete, self-contained description of the database and auth foundation.

### 4.1 Missing or inconsistent artifacts (documented, not fixed)

1. **No generated database types** (`database.types.ts`) — the app queries without typed schema; nothing to regenerate during the rebuild.
2. **`supabase/config.toml` cannot be trusted as the cloud config** — its `[auth.email] enabled = false` would break sign-in if pushed (`SIGNUP_CONFIGURATION_REVIEW.md`). It must **not** be pushed blind.
3. **`supabase/.temp/pooler-url` holds the old database password** and must be replaced by re-linking, never edited by hand or committed.
4. **ERD comparison is indirect**: `ERD_Documentation.pdf` is binary and was not text-extracted in this session; the entity/relationship comparison relies on `DATABASE_MIGRATION_REPORT.md` §3–4, which quotes ERD section numbers and the revision register. **Direct PDF-level verification: NOT PERFORMED.**
5. `scripts/verify-phase1.mjs` hard-codes test-user emails and needs the env to point at the new project before it is meaningful.

---

## 5. Phase B — account, organization, plan, limits, region

| Question | Finding | Status |
|---|---|---|
| Authenticated account usable | Yes — CLI 3.5.0, `orgs list`/`projects list` work | **VERIFIED** |
| Account identity | **Partially revealed by the platform**: the creation error names the over-limit member as **`boroZ-blip`** (the GitHub/Vercel handle). Email still unknown | **username VERIFIED · email NOT VERIFIED** |
| Visible organizations | exactly one: `Dashboard DataBase` (`alqjvzjoijoivswzlllm`) | **VERIFIED** (re-checked this session, not taken from the old audit) |
| Intended organization creatable | It is the only organization visible, so it is the only candidate; **no silent substitution was made** | **VERIFIED** |
| Organization plan | **Free** — the platform returned `entitlement_required` / `feature: free_project_limit` and *"Your organization's plan does not include this feature"* | **VERIFIED by the platform's own refusal** |
| Active projects in the organization | 2: `Dashboard Project` (active) + `Stockwise` (active). `StudyBud` is paused and does not count | **VERIFIED** (`projects list`) |
| Available slots | **0** — the member `boroZ-blip` is at the **2-project free limit** | **VERIFIED** |
| Region `ap-southeast-1` | listed as a valid CLI choice; it is the old project's region | **available per CLI choices; not proven by a successful creation** |
| Other limits | `--size`/`--high-availability` exist but are paid features; not used | **n/a** |

---

## 6. Phase C — creation attempt and blocker

**Authorised attempt (Phase C).** Command shape (password supplied from an in-memory variable, never echoed, never in the command text, file written outside the repo with `chmod 600`):

```
supabase projects create Stockwise --org-id alqjvzjoijoivswzlllm \
  --region ap-southeast-1 --db-password "$PW" --yes --output json
```

**Result: `exit=1`. No project was created.** The platform's message, verbatim (no secrets in it):

```
Your organization's plan does not include this feature.
Unexpected error creating project: {"message":"The following organization members have reached
their maximum limits for the number of active free projects within organizations where they are
an administrator or owner: boroZ-blip (2 project limit). To continue, these users will need to
either delete, pause or upgrade one or more of these projects.",
"error":{"code":"entitlement_required","feature":"free_project_limit", ...}}
```

### 6.1 Why this stops the task

The three remedies the platform offers are each excluded by the brief:

| Remedy | Allowed? |
|---|---|
| **Upgrade** the plan | **No** — "Use the Free plan. Do not upgrade to Pro" |
| **Delete** a project | **No** — "Do not delete the old Supabase project"; deleting `Dashboard Project` would also destroy unrelated work |
| **Pause** a project | **Not authorised for the old project** — the brief forbids operations against it, and pausing affects whichever project is chosen. This is a user decision, not an agent workaround |

Continuing would mean mutating a project I was told to leave alone, so I stopped before any dependent change (no link, no migration push, no env edit, no Vercel change).

### 6.2 Options that resolve it (user decision)

| Option | Frees a slot? | Cost / risk | Recommendation |
|---|---|---|---|
| **Pause the old `Stockwise` project** (`jeqjkmeqailzmqngqqln`) | Yes — paused projects don't count | Its data is retained and it can be restored; the project is already unreachable from the lost account and is being replaced. **User approved this option.** Requires Owner/Administrator on the org | **APPROVED — but not executable from the CLI** (see §6.3): Dashboard action only |
| Pause `Dashboard Project` | Yes | Stops unrelated active work; its data stays | Not recommended |
| Pause/delete `StudyBud` | No — already paused | — | irrelevant |
| Delete the old `Stockwise` project | Yes | **Forbidden** and irreversible | No |
| Upgrade to Pro | Yes | **Forbidden** by the brief | No |

**Pausing is reversible and keeps all data**, whereas deletion is not.

### 6.3 The pause cannot be performed by the agent, even though it is authorised

The user approved pausing the old project. The CLI cannot do it:

```
$ supabase projects --help → SUBCOMMANDS: list, create, api-keys, delete
$ supabase projects pause jeqjkmeqailzmqngqqln --yes
Unknown subcommand "pause" for "supabase projects"
```

There is no `pause`, `restore` or `stop` subcommand in CLI **3.5.0**, and the Management API's pause endpoint requires an access token that is not available without exposing a credential (the same limitation documented in `SUPABASE_ACCOUNT_AUDIT.md` §2.1). The slot therefore has to be freed by a **human in the Dashboard**:

1. <https://supabase.com/dashboard/project/jeqjkmeqailzmqngqqln/settings/general>
2. Scroll to the bottom → **Pause project** → confirm.
3. Wait for the project list to show `INACTIVE`.

**Result of the attempt:** status remained `ACTIVE_HEALTHY` across 8 polls (~80 s) and the project list is unchanged — **no pause occurred, no slot freed, nothing was created.**

---

## 7. Exact state of the task

| Phase | Status |
|---|---|
| A — inspect and preserve | **COMPLETE** (this document) |
| B — verify account/org/plan/limits/region | **COMPLETE** — plan Free, limit reached, region listed |
| C — create replacement project | **BLOCKED** — `free_project_limit`, nothing created |
| D — reconstruct database | **NOT STARTED** (depends on C) |
| E — auth configuration | **NOT STARTED** (depends on C) |
| F — verification | **NOT STARTED** (depends on C/D/E) |
| G — reconnect application | **NOT STARTED** (depends on F) |
| H — final report | **NOT STARTED** (this document is the Phase A/B/C record, not the final report) |

**Not performed:** no project created, linked, paused, deleted or modified; no migration pushed; no auth setting changed; no test user created; no `.env.local`, `.env.example`, Vercel or GitHub change; no deploy; no commit.

**Residue cleaned up:** `/tmp/stockwise-new-db-pass` (the password generated for the failed attempt), `/tmp/stockwise-create.json` and `/tmp/stockwise-create.err` were **deleted immediately** after the refusal. The password was never attached to any project and must not be reused; a fresh one is generated per attempt.

---

## 8. Resume checklist (once a slot exists)

1. Re-run `supabase projects list` to confirm a slot (≤1 active project other than the new one).
2. `supabase projects create Stockwise --org-id alqjvzjoijoivswzlllm --region ap-southeast-1 --db-password "$PW" --yes`.
3. Verify the new ref/region in `projects list` **before** linking.
4. `supabase link --project-ref <new-ref> --password "$PW"` (this replaces `supabase/.temp/*`, including the stale old pooler URL).
5. `supabase db push --include-all` → expect exactly the 5 files above, in order.
6. `supabase migration list --remote` → 5/5.
7. Configure Auth (Site URL, redirect URLs, signup off) **without** `config push`; then seed test users; then run `scripts/verify-phase1.mjs` against the new project only.
8. Update `.env.local` (same variable names) and Vercel env (Preview + Production) — values piped, never printed.
9. Run the app locally: login, role-gated tabs, `/unauthorized`, sign-out, protected-route redirect.
10. Write `SUPABASE_REBUILD_REPORT.md` with actual results.
