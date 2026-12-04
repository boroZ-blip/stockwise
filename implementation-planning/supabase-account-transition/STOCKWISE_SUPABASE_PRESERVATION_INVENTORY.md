# STOCKWISE — Supabase Preservation Inventory

**Project:** Stockwise · ref `jeqjkmeqailzmqngqqln` · organization `Dashboard DataBase` (`alqjvzjoijoivswzlllm`)
**Inventory date:** 2026-12-04 · **Mode:** read-only (no object created, altered or dropped)
**Purpose:** record what must survive any account/ownership transition, and how each item was verified.

Status legend: **VERIFIED** · **NOT VERIFIED** · **REQUIRES DASHBOARD CONFIRMATION**.

---

## 1. Project identity and platform

| Item | Value | Status |
|---|---|---|
| Project name | `Stockwise` | **VERIFIED** (`projects list`) |
| Project ref | `jeqjkmeqailzmqngqqln` | **VERIFIED** (`projects list`, `supabase/.temp/project-ref`) |
| Project URL host | `jeqjkmeqailzmqngqqln.supabase.co` | **VERIFIED** (derived from `NEXT_PUBLIC_SUPABASE_URL`; matches ref) |
| Region | Southeast Asia (Singapore), `ap-southeast-1` | **VERIFIED** |
| Status | `ACTIVE_HEALTHY` | **VERIFIED** |
| Created | 2026-12-04 12:01:28 UTC | **VERIFIED** |
| Linked locally | Yes (● in CLI, `.temp/linked-project.json` → ref + org id) | **VERIFIED** |
| Postgres version | major 17 (CLI cache reports `17.12.0.002`) | **VERIFIED** (cache read) |
| API gateway versions | GoTrue `v2.199.0`, PostgREST `v17.1`, Storage `v1.100.1` | **VERIFIED** (CLI cache) |
| Database connection | pooler host `aws-1-ap-southeast-1.pooler.supabase.com:5432`, user/database `postgres` | **VERIFIED** (password redacted, never printed) |
| Plan of owning organization | Free or Pro — not exposed read-only | **REQUIRES DASHBOARD CONFIRMATION** |
| Compute size / add-ons (IPv4, PITR, custom domain) | Not exposed read-only | **REQUIRES DASHBOARD CONFIRMATION** |

---

## 2. Database — the 20 approved ERD entities

Live check: `GET /rest/v1/` returned **20 exposed tables**, exactly the approved set (no extra, no
missing). Cross-checked against `supabase/migrations/20261204130000_initial_schema.sql`.

| # | ERD entity | Table | Primary key | Status |
|---|---|---|---|---|
| 1 | Role | `role` | `role_id` | **VERIFIED** live |
| 2 | UserAccount | `user_account` | `user_id` (uuid → `auth.users`) | **VERIFIED** live |
| 3 | UserDevice | `user_device` | `device_id` | **VERIFIED** live |
| 4 | Product | `product` | `product_id` | **VERIFIED** live |
| 5 | PaymentMethod | `payment_method` | `payment_method_id` | **VERIFIED** live |
| 6 | Sale | `sale` | `sale_id` | **VERIFIED** live |
| 7 | SaleLineItem | `sale_line_item` | `line_id` | **VERIFIED** live |
| 8 | Receipt | `receipt` | `receipt_id` | **VERIFIED** live |
| 9 | Payment | `payment` | `payment_id` | **VERIFIED** live |
| 10 | StockMovement | `stock_movement` | `movement_id` | **VERIFIED** live |
| 11 | InventoryCount | `inventory_count` | `count_id` | **VERIFIED** live |
| 12 | CountLine | `count_line` | `count_line_id` | **VERIFIED** live |
| 13 | InventoryAdjustment | `inventory_adjustment` | `adjustment_id` | **VERIFIED** live |
| 14 | ReturnRefund | `return_refund` | `return_refund_id` | **VERIFIED** live |
| 15 | Correction | `correction` | `correction_id` | **VERIFIED** live |
| 16 | Cancellation | `cancellation` | `cancellation_id` | **VERIFIED** live |
| 17 | Authorization | `authorization` | `authorization_id` | **VERIFIED** live |
| 18 | AuditLog | `audit_log` | `log_id` | **VERIFIED** live |
| 19 | ChatSession | `chat_session` | `session_id` | **VERIFIED** live |
| 20 | ChatMessage | `chat_message` | `message_id` | **VERIFIED** live |

Row counts per table were **not** queried (not needed for a preservation inventory and not requested);
the only rows known to exist are the 4 roles, 2 payment methods and 4 test `user_account` rows created
by Phase 1 seeding. **Row-count inventory: NOT VERIFIED.**

---

## 3. Migrations, functions, triggers, RLS

### 3.1 Migration files — 5 local, 5 applied remotely, identical timestamps

Verified with `supabase migration list --remote` (read-only; queries `supabase_migrations.schema_migrations`):

| # | File | Remote | Purpose |
|---|---|---|---|
| 1 | `20261204130000_initial_schema.sql` | ✅ applied | 20 tables, PK/FK, CHECKs, indexes |
| 2 | `20261204130200_functions_and_guards.sql` | ✅ applied | helper functions + 3 integrity triggers |
| 3 | `20261204130400_rls_policies.sql` | ✅ applied | RLS on all 20 tables, 31 policies, grants |
| 4 | `20261204130600_reference_data.sql` | ✅ applied | 4 roles, 2 payment methods |
| 5 | `20261204140000_grant_product_writes.sql` | ✅ applied | product INSERT/UPDATE grant |

No local migration is unknown to the remote, and no remote migration is unknown to the local tree —
**migration history is in sync: VERIFIED.** Nothing was pushed, repaired or reset.

### 3.2 Functions (9) and triggers (3)

| Object | Type | Status |
|---|---|---|
| `current_app_role()`, `is_active_account()`, `is_owner_or_manager()`, `can_manage_products()`, `can_read_sale(bigint)`, `owns_chat_session(bigint)` | SQL helper functions, `SECURITY DEFINER`, `stable`, caller derived from `auth.uid()` only | **VERIFIED** in migration 2 (applied) |
| `enforce_price_change_authorization()`, `enforce_role_assignment_rules()`, `enforce_audit_log_append_only()` | plpgsql guard functions | **VERIFIED** in migration 2 (applied) |
| `product_price_change_guard`, `user_account_role_guard`, `audit_log_append_only` | triggers | **VERIFIED** in migration 2 (applied) |

Live function bodies were not re-read from `pg_proc` (that needs a SQL session); presence follows from
the applied migration, which is a reliable but indirect proof. **Live `pg_proc` comparison: NOT VERIFIED.**
No business-write RPC exists yet — the POS transaction function is a Phase 2 deliverable, by design.

### 3.3 RLS — enabled on 20/20 tables, 31 policies

`alter table … enable row level security` appears **20 times**, one per table. Policies by table:

| Table | Policies |
|---|---|
| `role`, `payment_method` | `*_select_active_account` (1 each) |
| `user_account` | `select_self`, `select_managed`, `update_managed` (3) |
| `user_device` | `select_self`, `select_managed`, `insert_self`, `update_self`, `update_managed` (5) |
| `product` | `select_active_account`, `insert_managers`, `update_managers` (3) |
| `sale` | `select_own_or_managed` (1) |
| `sale_line_item`, `receipt`, `payment` | `select_via_sale` (1 each) |
| `stock_movement`, `inventory_count`, `count_line` | `select_active_account` (1 each) |
| `inventory_adjustment`, `return_refund`, `correction`, `cancellation`, `authorization`, `audit_log` | `select_owner_manager` (1 each) |
| `chat_session` | `select_own`, `insert_own`, `update_own` (3) |
| `chat_message` | `select_own_session`, `insert_own_session` (2) |

Table privileges were reduced first (`revoke all … from anon`, `revoke all … from authenticated`), then
granted back per table; `product` INSERT/UPDATE is restored explicitly by migration 5. **RLS is the
authority; grants keep the surface small.** RLS enablement and policy definitions are **VERIFIED in the
applied migration**; row-level runtime behaviour was proven in Phase 1 (32 RLS checks) and Phase 1.5
(40/40 UI checks with real signed-in users).

### 3.4 Extensions, indexes, sequences

| Item | Status |
|---|---|
| Extensions installed (e.g. `pgcrypto`, `uuid-ossp`, `pg_stat_statements`) | **NOT VERIFIED** — requires `pg_extension` read via SQL, not reachable read-only through the surfaces used. The migrations create none explicitly, so only Supabase defaults are expected |
| Indexes | Declared in migration 1 on every FK plus ordering columns (`product(lower(product_name))`, `sale(sale_datetime desc)`, `stock_movement(product_id, movement_datetime desc)`, `inventory_count(count_date desc)`); live index list **NOT VERIFIED** |
| Identity/serial sequences | Implied by `GENERATED ALWAYS AS IDENTITY` on 20 PKs; live sequence state **NOT VERIFIED** |

---

## 4. Authentication

| Item | Value | Status |
|---|---|---|
| Auth provider(s) enabled live | **`email` only** (no GitHub/Google/SAML/phone provider enabled) | **VERIFIED** (`/auth/v1/settings`) |
| `disable_signup` (live) | **`false`** → email sign-up is currently **permitted** on the cloud project | **VERIFIED** |
| `mailer_autoconfirm` (live) | `false` → new sign-ups would need email confirmation | **VERIFIED** |
| `phone_autoconfirm` | `false`; no SMS provider configured for sign-in | **VERIFIED** |
| Local `config.toml` | `site_url = http://localhost:3000`, `additional_redirect_urls = ["http://localhost:3000"]`, `enable_signup = false`, `[auth.email] enabled = false` | **VERIFIED** (file read) |
| **Config drift** | The local file **disables** signup and the email provider; the **live** project has signup enabled and email enabled. `config.toml` describes a local stack and is not applied to the cloud project | **VERIFIED drift** — documented, not corrected (read-only) |
| Live redirect allow-list / Site URL | Not exposed by `/auth/v1/settings` | **REQUIRES DASHBOARD CONFIRMATION** |
| Live email templates / SMTP | Not exposed read-only | **REQUIRES DASHBOARD CONFIRMATION** |
| JWT expiry | `3600` in local config; live value | **REQUIRES DASHBOARD CONFIRMATION** |
| Password/leaked-password protection, MFA settings | Not exposed read-only | **REQUIRES DASHBOARD CONFIRMATION** |

### 4.1 User accounts — 4, all synthetic

| Fact | Value | Status |
|---|---|---|
| Total `auth.users` | **4** | **VERIFIED** (admin list, count only) |
| Email-confirmed | 4 | **VERIFIED** |
| Banned / disabled | 0 | **VERIFIED** |
| Identities | exactly the four Phase 1 test accounts on `@stockwise.test` (`owner@`, `manager@`, `cashier@`, `inventory@`) created by `scripts/seed-test-users.mjs` | **VERIFIED** |
| Real-world personal data in `auth.users` | **None identified** — the four accounts are project fixtures with a password held in `.env.local` as `SEED_TEST_USER_PASSWORD` | **VERIFIED** (all four are `@stockwise.test`) |
| `user_account` linkage | `user_account.user_id UUID PRIMARY KEY REFERENCES auth.users(id)`, so every app profile row depends on its auth user | **VERIFIED** (migration 1) |

**Preservation-critical:** credentials live in `auth.users.encrypted_password` (bcrypt/argon hash) and
are **not** part of a `public` schema dump. Any rebuild-into-a-new-project route would have to recreate
users through the Admin API and re-issue passwords — which is why a transfer or handover (which moves
nothing) is strictly safer than a rebuild.

---

## 5. Storage, Edge Functions, Realtime, integrations

| Area | Finding | Status |
|---|---|---|
| **Storage buckets** | **0 buckets** (`GET /storage/v1/bucket` → `[]`) | **VERIFIED** |
| Storage objects | None possible without a bucket | **VERIFIED** (implied) |
| Storage policies / file size limit | Not read | **REQUIRES DASHBOARD CONFIRMATION** |
| **Edge Functions** | No `supabase/functions/` directory in the repo, no `functions.invoke` in `src/`, no function in any migration | **VERIFIED absent locally**; live function list **NOT VERIFIED** |
| Function secrets | None known | **NOT VERIFIED** |
| **Realtime** | 0 references to `.channel(` in `src/` — the app does not subscribe to Realtime today | **VERIFIED absent in app code**; live Realtime settings/channels **NOT VERIFIED** |
| **Webhooks / external integrations** | Not readable through the surfaces used | **NOT VERIFIED** |
| **Cron jobs (`pg_cron`)** | Not readable read-only | **NOT VERIFIED** |
| **Database webhooks** | Not readable read-only | **NOT VERIFIED** |
| Supabase ↔ GitHub integration | Would block a transfer if present | **NOT VERIFIED** (Vercel's Git integration is separately *not* connected, per Phase 1.5) |
| Vercel ↔ Supabase marketplace link | Project lives in a normal organization, not a Vercel-managed one | **VERIFIED** (org is `Dashboard DataBase`, not a Vercel-managed org) |

> Per the brief: absence in the repository is **not** evidence of absence in the project. Every row
> marked NOT VERIFIED stays NOT VERIFIED until seen in the Dashboard.

---

## 6. Application and deployment configuration

### 6.1 Environment variable **names** only (no values printed anywhere)

| Location | Names present |
|---|---|
| `.env.local` (git-ignored) | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_PASSWORD`, `SEED_TEST_USER_PASSWORD`, `VERCEL_OIDC_TOKEN` |
| `.env.example` (committed) | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_PASSWORD`, `SEED_TEST_USER_PASSWORD` |
| Vercel **Preview** | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` |
| Vercel **Production** | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` |
| Runtime usage in `src/` | only the two `NEXT_PUBLIC_*` values, validated by `src/lib/env.ts` (zod); no server-side `SERVICE_ROLE` call site exists |

**Consequence:** because a project transfer keeps the ref, URL and both API keys
(`what-changes`: "The project ref and API URL … The API keys, including the legacy anon and
service_role keys" stay the same), **a transfer or handover requires no environment-variable change in
Vercel, in `.env.local` or in `.env.example`.** That is the single biggest de-risking fact in this
inventory.

`SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_DB_PASSWORD` exist **only** locally (never in Vercel), so
they are not exposed to the deployed app.

### 6.2 Local Supabase files (unchanged by this audit)

| File | Content | Status |
|---|---|---|
| `supabase/config.toml` | `project_id = "stockwise"`; api `schemas=["public"]`, `max_rows=1000`; db major 17; `[db.seed] enabled=false`; auth as in §4 | **VERIFIED**, unmodified |
| `supabase/.temp/project-ref` | `jeqjkmeqailzmqngqqln` | **VERIFIED**, unmodified |
| `supabase/.temp/linked-project.json` | ref + `organization_id: alqjvzjoijoivswzlllm` | **VERIFIED**, unmodified |
| `supabase/seed.sql` | comment-only; creates no users, holds no values | **VERIFIED** |
| `supabase/migrations/` | 5 files as in §3.1 | **VERIFIED**, unmodified |

---

## 7. Preservation risk matrix — transfer/handover vs rebuild

| Item | Project transfer or org handover | Rebuild into a new project |
|---|---|---|
| Database schema + data | Kept as-is (no copy, no downtime between same plans) | Must re-apply 5 migrations; data must be dumped/restored |
| Project ref / URL | **Unchanged** | New ref → all env vars change |
| anon / service_role keys | **Unchanged** | New keys → all env vars change |
| JWT secret / signing keys | **Unchanged** | New |
| `auth.users` + passwords | **Kept** (sessions too) | **Must be recreated**; hashes are not in a `public` dump, so passwords must be reset |
| `user_account` rows ↔ auth users | Kept | Must be re-inserted with the *new* auth UUIDs — a mapping exercise |
| Storage objects | Kept | Must be copied (here: empty) |
| Edge Functions + secrets | Kept | Recreate (here: none) |
| Region | Cannot change (Singapore stays) | Choose again |
| Vercel env changes | **None** | Required in Preview **and** Production |
| Free-plan feature loss | Only if the target is Free and a paid-only feature is in use (custom domain, IPv4, PITR, branches, SAML) | n/a |

---

## 8. What is NOT in this inventory

- Row counts and row-level data of business tables (not requested; would need a SQL session).
- Live index/extension/cron/webhook/function/Realtime enumerations (need Dashboard or a SQL session).
- Secrets of any kind — no key, password, token or JWT was printed, decoded or written to disk.
- Anything about the Supabase **organization's** billing, members or plan (§1 of
  `SUPABASE_ACCOUNT_AUDIT.md` explains why).
