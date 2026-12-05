# STOCKWISE — Supabase Rebuild Report

**Date:** 2026-12-04 · **Branch:** `phase-1.5-final-review` · **Base commit:** `9128062`
**Outcome:** the Stockwise Cloud database and Auth foundation have been **reconstructed in a new Free-plan project under the accessible account** and verified at SQL and application level. The application, GitHub repository, Vercel project, Figma reference and approved documents were not rebuilt or modified.

Status vocabulary: **VERIFIED** · **NOT VERIFIED** · **REQUIRES USER CONFIRMATION** · **NOT EXECUTED**.

---

## 1. Reason for the rebuild

| Fact | Status |
|---|---|
| The Supabase account that created organization `Dashboard DataBase` and project `jeqjkmeqailzmqngqqln` is no longer accessible | **REQUIRES USER CONFIRMATION** (user statement, treated as given) |
| Routes A (handover), B (transfer) and C (account email change) all require Owner access to the source organization, so all three were unavailable | **VERIFIED** against Supabase docs (`ORGANIZATION_HANDOVER_OPTIONS.md`) |
| Supabase support cannot transfer a project and may not restore a Free organization (no billing records) | **VERIFIED** (docs) |
| Therefore the only remaining route was to rebuild the **infrastructure** under the accessible account | **RECOMMENDED / AUTHORISED** |
| Scope was explicitly limited to Supabase infrastructure | approved application, repo, Vercel project, Figma and documents preserved (§12) |

---

## 2. New project

| Field | Value | Status |
|---|---|---|
| Display name | **`stockwise`** (lowercase) | **VERIFIED** |
| Project ref | **`tvrvduanettzwuqgttoo`** | **VERIFIED** |
| URL | `https://tvrvduanettzwuqgttoo.supabase.co` | **VERIFIED** (matches the JWT `ref` claim) |
| Organization | `Dashboard DataBase` — `alqjvzjoijoivswzlllm` (re-checked; the only organization visible to the CLI) | **VERIFIED** |
| Region | Southeast Asia (Singapore), `ap-southeast-1` — same as the previous project | **VERIFIED** |
| Plan | **Free** — no upgrade, no paid add-on | **VERIFIED** (platform refused a second creation with `free_project_limit`; project created once a slot existed) |
| Status | `ACTIVE_HEALTHY` | **VERIFIED** |

### 2.1 Two documented deviations

1. **Project name is `stockwise`, not `Stockwise`.** Supabase requires unique project names per organization; the paused original still holds `Stockwise`, and renaming it would have been an unauthorised change to the old project. The lowercase name is visually identical; the name has no functional effect. **REQUIRES USER CONFIRMATION** if the exact capitalisation matters later (rename after the old project is retired).
2. **A slot had to be freed first.** The Free plan allows 2 active projects per Owner/Administrator; `Dashboard Project` + `Stockwise` already used both. With user approval the original project was **paused** (not deleted, data retained) — an action the CLI cannot perform (`supabase projects pause` does not exist in 3.5.0), so it was done in the Dashboard by the user.

---

## 3. Migration source files used

Applied from the repository, unmodified. Checksums were taken before the push and can be re-verified at any time.

| # | File | SHA-256 |
|---|---|---|
| 1 | `20261204130000_initial_schema.sql` | `1c1af67bd3b424f0310efa1e603ff2227347e6cb920b2683c277f553e9acb1be` |
| 2 | `20261204130200_functions_and_guards.sql` | `04fde3021814b02eee32cee663a0c1a90b641d9f04fdb14d88330f90c38a8652` |
| 3 | `20261204130400_rls_policies.sql` | `8babf45016573d4800fb96ce18a666eac405dc30745bab767fb9d72264b08fb9` |
| 4 | `20261204130600_reference_data.sql` | `07e3731dc42adff4840fb376fc8cae8ff0dc325e93df224c68564aa82f66d7cf` |
| 5 | `20261204140000_grant_product_writes.sql` | `c43067abeff68df2d29901f911c4a348ee2401ed6b20560c8c130f296c7ab06d` |

No ORM-generated schema was used. No entity, relationship, permission or business rule was added or altered.

---

## 4. Reconstruction results

```
supabase db push --remote --include-all --dry-run
  → Would push these migrations: [all 5, in order]

supabase db push --remote --include-all --yes
  → Applying migration 20261204130000_initial_schema.sql...
  → Applying migration 20261204130200_functions_and_guards.sql...
  → Applying migration 20261204130400_rls_policies.sql...
  → Applying migration 20261204130600_reference_data.sql...
  → Applying migration 20261204140000_grant_product_writes.sql...
  → Finished supabase db push.

supabase migration list --remote
  → 5/5: 20261204130000, …130200, …130400, …130600, …140000  (local = remote)
```

**VERIFIED.** One attempt, no repair, no re-run. The first `db push` invocation targeted the local stack by mistake (the CLI defaults to local and needs `--remote`); nothing was written, and the corrected run applied all five.

---

## 5. Objects verified in the live database

Introspection over the database connection (read-only catalog queries), not just a successful migration log.

| Object | Expected | Found | Status |
|---|---|---|---|
| Tables in `public` | 20 | **20** | **VERIFIED** |
| Foreign keys in `public` | 29 (REL-01…REL-29) | **29** | **VERIFIED** |
| FK `user_account.user_id → auth.users(id)` | present | **`user_account_user_id_fkey`** on `auth.users` | **VERIFIED** |
| CHECK constraints | 14 | **14** | **VERIFIED** |
| Indexes (incl. PK/unique) | FK + ordering indexes | **57** | **VERIFIED** |
| Identity PK columns | 19 (`user_account` uses uuid) | **19** | **VERIFIED** |
| Generated columns | `count_line.difference` | **`count_line.difference`** | **VERIFIED** |
| Functions in `public` | 9 | **9** | **VERIFIED** |
| User triggers | 3 | **3** | **VERIFIED** |
| RLS policies | 31 | **31** | **VERIFIED** |
| Tables with RLS enabled | 20/20 | **20/20, none missing** | **VERIFIED** |
| Grants to `anon` | 0 (deny-by-default) | **0** | **VERIFIED** |
| Grants to `authenticated` | per-table grants | **28** | **VERIFIED** |
| Roles | Owner, Manager, Cashier, Inventory Staff | **all four** | **VERIFIED** |
| Payment methods | cash, e-wallet | **both** | **VERIFIED** |

Policies per table (sums to 31): `user_device:5, product:3, user_account:3, chat_session:3, chat_message:2`, and one each on `role, payment_method, sale, sale_line_item, receipt, payment, stock_movement, inventory_count, count_line, inventory_adjustment, return_refund, correction, cancellation, authorization, audit_log`.

---

## 6. Auth configuration and test users

| Item | Value | Status |
|---|---|---|
| Email/password sign-in | **enabled** (`external.email = true`) | **VERIFIED** (`/auth/v1/settings`) |
| Public self-registration | **disabled** (`disable_signup = true`) — verified live after the config push | **VERIFIED** |
| Email confirmation | `mailer_autoconfirm = false` | **VERIFIED** |
| Site URL | `http://localhost:3000` (the only origin that exists today — no Vercel domain, Git not connected) | **VERIFIED** |
| Redirect URLs | `http://localhost:3000`, `https://*-boro-z.vercel.app/**` (wildcard covers future previews without inventing a specific URL) | **VERIFIED** |
| How it was applied | `config push` from a **temporary out-of-repo config** declaring only Auth properties — never the repo's `config.toml` | **VERIFIED** |
| Why not the repo config | It declares `[auth.email] enabled = false`, which the CLI itself warns would disable email sign-in; `config diff` also showed it would narrow `api.schemas` | **VERIFIED** (diff recorded) |
| Server-side session model | unchanged: `@supabase/ssr` cookie client with `getUser()` refresh in `src/lib/supabase/proxy.ts` | **VERIFIED** (source unchanged) |
| Test users | 4 synthetic accounts (`owner@`, `manager@`, `cashier@`, `inventory@stockwise.test`), all email-confirmed, role-mapped through `user_account` | **VERIFIED** (seeded by `scripts/seed-test-users.mjs`) |
| `user_account` ↔ `auth.users` integrity | 4 rows, **4 joined** | **VERIFIED** |
| Old passwords / hashes / sessions migrated | **None — impossible and not attempted.** This is a new Auth environment; the four accounts were recreated from scratch | **VERIFIED as a deliberate limitation** |

The test-account password comes from `SEED_TEST_USER_PASSWORD` in `.env.local` (unchanged name, never printed, never committed).

---

## 7. Environment variables updated (names only)

| Location | Names | Verification |
|---|---|---|
| `.env.local` (git-ignored) | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_PASSWORD` updated in place; `SEED_TEST_USER_PASSWORD`, `VERCEL_OIDC_TOKEN` preserved | values match the new project; `ref` claim = `tvrvduanettzwuqgttoo` |
| Vercel **Preview** | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | re-added, then verified by `vercel env pull` → both match local, `ref` claim correct |
| Vercel **Production** | same two names | verified the same way |
| `.env.example` (committed) | **unchanged** — names only, no values | **VERIFIED** (no diff) |

No value is printed anywhere in this report or in any log. The first attempt to overwrite the Vercel anon key silently kept the old value; it was detected by comparing the JWT `ref` claim and fixed by removing and re-adding the variable.

---

## 8. Vercel reconnection status

| Step | Status |
|---|---|
| Environment variables replaced for Preview and Production | **DONE / VERIFIED** |
| Unrelated variables deleted | **No** — only the two Supabase names were touched |
| Project settings, domains, build config changed | **No** |
| Production deployment performed | **NOT EXECUTED** (explicitly out of scope) |
| Preview deployment performed | **NOT EXECUTED** — and still blocked by the pre-existing Vercel team-access issue (`TEAM_ACCESS_REQUIRED`) recorded in `FINAL_VALIDATION_REPORT.md` |
| Git integration reconnected | **No** (project has no Git connection; not required) |

**Therefore "the deployed app uses the new project" is NOT VERIFIED** — the environment values are correct, but no deployment has consumed them yet. The application was instead verified locally against the new project (§9).

---

## 9. Verification commands and actual results

### 9.1 Existing suite — `node scripts/verify-phase1.mjs` (unchanged script, new target)

**32/32 checks passed** (`exit 0`):

- schema exposes all 20 entities; 7 tables carry their approved attributes
- all four role accounts sign in
- four approved roles present; Owner reads 4 account rows; Cashier reads only its own 1
- Cashier sees 0 audit-log / return-refund / authorization rows
- Cashier cannot insert `sale` or `product` (`42501`); Inventory Staff can create a product; cannot change price (`42501`); can edit non-price fields; Owner can change price; Manager can change cost
- Cashier cannot open a session for another user (`42501`); can create its own; Owner cannot read or post into it (`0 rows` / `42501`)
- anonymous requests cannot read products (`42501`)
- probe rows cleaned up (0 remaining)

### 9.2 SQL-level structural checks (read-only catalog queries)

```
public tables: 20          policies: 31          functions: 9        user triggers: 3
tables with RLS: 20        anon table grants: 0   authenticated grants: 28
roles: Cashier, Inventory Staff, Manager, Owner    payment methods: cash, e-wallet
user_account rows: 4       user_account<->auth.users joined: 4
identity PK columns: 19    generated columns: count_line.difference
FKs referencing auth.users: user_account_user_id_fkey (+10 Supabase-internal auth FKs)
public FKs total: 29       public indexes: 57     CHECK constraints: 14
tables WITHOUT RLS: none
```

### 9.3 Application-level checks (local dev server, real sessions against the new project)

| Check | Result | Status |
|---|---|---|
| `/dashboard` without a session | `307 → /login` | **VERIFIED** |
| Sign-in as `owner@stockwise.test` → `/dashboard` | `200`, role chip "Owner" rendered, all five tabs present | **VERIFIED** |
| `/login` while authenticated | `307 → /dashboard` | **VERIFIED** |
| `/inventory` as Owner | `200` | **VERIFIED** |
| `/reports` as Cashier | `200` with the in-app restriction message (permission gate, not data) | **VERIFIED** |
| Auth session revoke (`POST /auth/v1/logout`) | `204` | **VERIFIED** |
| Token reuse after logout | `200` with **0** audit rows and 1 own account row | **VERIFIED as expected JWT behaviour** — the access token stays valid until expiry; RLS still limits rows. Logout revokes the refresh token, not issued JWTs |

### 9.4 Not verified

| Item | Why |
|---|---|
| Deployed preview against the new project | Vercel deploys remain blocked by the team-access issue; no deployment was made |
| Password recovery end-to-end | Requires sending email; no SMTP is configured and none was sent |
| Old project data continuity | The old account is inaccessible; no data was read or migrated (it contained only the 4 synthetic users and 0 storage buckets) |

---

## 10. Remaining failures, risks and unresolved decisions

| # | Item | Status |
|---|---|---|
| R-1 | **Deployed preview not verified.** Env values are correct, but nothing has been deployed since the switch, and deploys are blocked by `TEAM_ACCESS_REQUIRED` | **NOT VERIFIED** |
| R-2 | **No stable production URL**, so Site URL is `http://localhost:3000` plus a preview wildcard. When a real domain exists, Site URL and redirects must be updated | **REQUIRES USER CONFIRMATION** |
| R-3 | **Repo `supabase/config.toml` still declares `[auth.email] enabled = false`.** It was deliberately not pushed. It remains misleading documentation and will bite anyone who runs `config push` from the repo | **OPEN — recommend fixing the file** |
| R-4 | **Project display name is `stockwise`**, because `Stockwise` is held by the paused original | **REQUIRES USER CONFIRMATION** |
| R-5 | **Old project still exists, paused.** Its data is retained and it can be restored, but it holds the name and counts against nothing while paused | **USER DECISION** (leave / delete later) |
| R-6 | **Test-account password is reused** from the previous environment (synthetic accounts only) | **RECOMMENDED to rotate** when convenient |
| R-7 | **`VERCEL_OIDC_TOKEN` in `.env.local` is stale** (preserved, unused by the app) | informational |
| R-8 | Unresolved business decisions were preserved untouched: multiple payments per sale, duplicate `payment_method_id`, per-method provider fields, cash change, chat soft/hard delete, offline sync | **VERIFIED unchanged** |
| R-9 | AI-assisted sale design: no AI write path was added; the schema still has no AI proposal table and `audit_log.actor_context` still records `human`/`ai_assisted`. A human must confirm any proposed sale | **VERIFIED unchanged** |

### 10.1 Manual steps still required

1. **Deploy a preview** (once the Vercel team-access issue is resolved) and confirm the deployed app signs in against `tvrvduanettzwuqgttoo`.
2. **Set the real Site URL / redirect URLs** when a domain or stable preview origin exists.
3. **Decide on the repo `config.toml`** (`[auth.email] enabled` should probably be `true`, and `enable_signup = false` kept).
4. **Decide the fate of the paused old project** (leave as an archive, or delete after a comfortable interval).
5. **Rotate `SEED_TEST_USER_PASSWORD`** if the fixture password should not persist across environments.

---

## 11. Exact changed files and Git status

**Changed by this work**

| Path | Change |
|---|---|
| `.env.local` | **git-ignored** — 4 Supabase values replaced (names unchanged) |
| `supabase/.temp/*` | **git-ignored** — now points at `tvrvduanettzwuqgttoo` (ref, pooler URL) |
| Vercel env (Preview + Production) | 2 variables each, values replaced |
| `implementation-planning/supabase-account-transition/SUPABASE_REBUILD_REPORT.md` | new (this file) |
| `implementation-planning/supabase-account-transition/SUPABASE_TRANSITION_DECISIONS.md` | addendum 3 (rebuild outcome) |
| `implementation-planning/supabase-account-transition/REBUILD_SOURCE_AUDIT.md` | Phase A/B/C record from the previous step |

**Not changed:** `src/`, `supabase/migrations/`, `supabase/config.toml`, `supabase/seed.sql`, `.env.example`, `vercel.json`, `.vercel/`, `design-reference/`, the ERD/UML/RDR PDFs, and every earlier `implementation-planning/` document. `git diff HEAD` for those paths is empty.

The working tree also still contains the earlier checkpoint's uncommitted reports (from the previous request); none of them was altered by the rebuild.

`AGENTS.md` was auto-generated by `next dev` during the verification run and was deleted; the tree is otherwise free of build artefacts.

---

## 12. Preservation confirmation

- **Frontend:** untouched — no file under `src/` changed; the same pages, components, auth calls and styling.
- **GitHub repository:** untouched — no commit, no push, no history rewrite, no branch change (still `phase-1.5-final-review` at `9128062` + uncommitted docs).
- **Vercel project:** same project, same build configuration, same domains (none), same Git connection (none); only the two Supabase environment values replaced; **no deployment**.
- **Figma reference:** `design-reference/figma/` unmodified.
- **Approved documents:** ERD, UML, RDR and all phase reports unmodified; no requirement, entity, relationship, permission or business rule invented.
- **Migrations:** byte-identical (checksums in §3), history preserved, none overwritten or renumbered.
- **No secrets** were printed, committed or logged; temporary credential files were deleted.
