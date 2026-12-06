# S-1 — Credential Rotation Preflight and Safe Execution Plan

**Status:** preflight only. No credential was rotated, revoked, deleted, regenerated, replaced, or modified; no environment variable was changed; no database object, schema, or setting was changed; no seed script was run. The only file written in this task is this report.
**Baseline:** branch `phase-1.5-final-review`, HEAD `c3b0f33e371ab1ffd8a1c196a8b9ff80796fcb07`; M1 working-tree changes preserved unchanged.
**Context:** M2.1 report §8 and M2.2 report §8 identified blocker S-1. This report verifies those claims against the actual repository and records the exact execution plan for a later, separately authorized rotation task.

Label key: **Verified** (read or executed in this task), **Derived** (reasoned from verified sources), **Proposed** (execution detail for the authorized task), **Blocker** (must be resolved before rotation can proceed).

**Secret-handling note:** this report contains filenames and variable names only. No secret value, token, password, or key appears in it. `.env.local` was not opened with any file tool in this task, and no command was run that prints secret values (a pattern grep across the working tree was avoided for credential-bearing files; see §9).

---

## 1. Executive summary

- **Confirmed exposed (Verified):** the Supabase service-role key, the Supabase database password, the shared test-user password, and the Vercel OIDC token were printed into tool output during the inventory-readiness assessment (finding S-1, preserved in the prior reports). The anon/publishable key traveled with them but is low severity on its own. Exposure has not changed since; none of the four has been rotated.
- **Blocker:** S-1 remains the gate for all database-writing implementation work. The safe rotation is a short, planned, dependency-ordered sequence (§5). **M2.2/S-1.1 correction:** current Supabase documentation confirms legacy keys and new publishable/secret keys coexist, so the migration is staged and downtime-free (§5 stages 1–4) — no "sanctioned downtime" is required. The exposed service-role key is deactivated only at a verified gate (§5 stage 4), never left active by convenience. No production deployment is part of it.
- **Vercel OIDC (C-4):** the artifact is a Vercel-issued OIDC JWT (issuer `oidc.vercel.com`, audience `vercel.com`, subject scoped to `owner:boro-z:project:stockwise:environment:development`) with a 12-hour lifetime span derived from its claims. Project records describe it as stale and unused by the app. **S-1.1 correction:** a 12-hour lifetime does not by itself prove this particular stored token has expired; expiry is **unable to determine** without inspecting the token, which this task deliberately does not do (§4). If the account owner confirms no active workflow minted it, deleting the local variable is sufficient.
- **C-5 (additional):** stale build output in `.next/` contains the retired previous Supabase project's URL and publishable key. Those are public-by-design values for a retired project, not active secrets, but the stale `.next` directory should be removed as part of cleanup so a future grep does not re-trigger an incident. (§2.5)

**Exact rotation sequence after authorization (§5, summarized):** (1) staged API-key migration — create publishable/secret keys (legacy keeps working) → swap publishable value locally and in Vercel Preview → swap secret value in scripts → verify → deactivate legacy keys at the verified gate (reversible, no downtime expected; Production needs separate authorization); (2) reset the database password in the Dashboard → update `.env.local` → one `supabase link` to refresh native storage; (3) reset the test-user password via `scripts/seed-test-users.mjs` → update `.env.local`; (4) confirm the OIDC token source → delete or refresh the local variable. Verification from §6 follows each step. **STOP — this task performed none of it.**

---

## 2. Verified credential inventory and exposure status

Identifiers verified against current project state (**Verified**): Supabase Cloud ref `tvrvduanettzwuqgttoo`, URL `https://tvrvduanettzwuqgttoo.supabase.co`, region Singapore (`aws-1-ap-southeast-1` pooler host in `supabase/.temp/pooler-url`, password-free form), name `stockwise` in `supabase/.temp/linked-project.json`; Vercel project name `stockwise` in `.vercel/project.json`; GitHub repo `boroZ-blip/stockwise` (per prior records; not re-queried here).

### 2.1 C-1 — Supabase API keys (anon/publishable + service-role)

| Item | Detail |
|---|---|
| Exposure | **Verified** (both keys printed in finding S-1). Severity: service-role **Critical** (bypasses RLS entirely); anon/publishable **Low** alone (public by design, RLS is the gate) |
| Stored | `.env.local` as `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (gitignored — **Verified**, `.gitignore` has `.env*`); Vercel Preview + Production hold only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (**Verified** in the prior preservation inventory, not re-queried). SDKs in use: `@supabase/ssr ^0.12.7`, `@supabase/supabase-js ^2.120.0` (**Verified** in `package.json`) |
| Consumed by | App runtime (both public values): `src/lib/env.ts` (zod, `min(20)` — compatible with `sb_publishable_…` strings), `src/lib/supabase/{server,client,proxy}.ts` (anon key only; the key is an opaque string passed to `createClient`, so the new key formats require **no code-signatures change** — keep the existing variable names and swap values only). Service-role: **tooling only** — `scripts/seed-test-users.mjs`, `scripts/verify-phase1.mjs` (both read it from `.env.local`; never imported by app code — **Verified** by code search: no `SUPABASE_SERVICE_ROLE_KEY` reference under `src/`). New secret keys reject browser `User-Agent` headers (401) — irrelevant here because every secret-key consumer is Node tooling |
| Currently required | Yes — app reads, seed, and verification all depend on them |
| Removal instead of rotation | No — keys must exist for the app to function; rotation (regeneration) is the action |
| Revocation/regeneration site | Supabase Dashboard → project `tvrvduanettzwuqgttoo` → Settings → API Keys → Publishable and secret keys tab. Creating the new keys is additive: legacy keys keep working until deactivated (§5 stages 1–4). The database password is **not** touched by this operation |
| Dependencies to update | `.env.local` (both keys); Vercel Preview and Production env (`NEXT_PUBLIC_SUPABASE_ANON_KEY`; URL unchanged); redeploy both |
| Downtime | **None expected** under the staged migration (§5). Key creation does not affect legacy keys; consumers swap one at a time and are verified before the corresponding legacy key is deactivated (a reversible step) |

### 2.2 C-2 — Supabase database password

| Item | Detail |
|---|---|
| Exposure | **Verified** (printed in finding S-1). Severity **Critical** — direct PostgreSQL access via pooler, bypassing the API |
| Stored | `.env.local` as `SUPABASE_DB_PASSWORD` (gitignored). The pooler URL cached in `supabase/.temp/pooler-url` contains only host/user/database (no password — **Verified** from the file's non-secret fields); `.env.example` documents the variable name only. Per current CLI docs, `supabase link` **saves the database password in native credential storage if available** (OS keyring); if unavailable it prompts or accepts `SUPABASE_DB_PASSWORD` from the environment. Whether a password was previously saved in native storage **was not verified** (inspecting the keyring was out of scope) — the rotation plan therefore refreshes both |
| Consumed by | Supabase CLI operations (`link`, `db push`, `migration list`, all accepting `--password` / `SUPABASE_DB_PASSWORD`) and any direct SQL via the pooler. Application code does not use it. Installed CLI version: **3.5.0** (**Verified** via `npx --no-install supabase --version`), matching the pin in `docs/DEVELOPMENT.md` |
| Currently required | Yes, for CLI database work (cloud-only workflow in `docs/DEVELOPMENT.md`) |
| Removal instead of rotation | No — the `postgres` role requires a password for pooler access; rotation replaces it |
| Revocation/regeneration site | Supabase Dashboard → project Settings → Database → reset database password. This is a **separate operation** from API-key regeneration; neither implies the other |
| Dependencies to update | `.env.local` (`SUPABASE_DB_PASSWORD`) **and** one `supabase link --project-ref tvrvduanettzwuqgttoo` run, which validates the new password and refreshes native credential storage. The existing `supabase/.temp/` files (`project-ref`, `linked-project.json`, `pooler-url`, version stamps — **Verified** present) hold link state, **not** the password; no claim is made that re-linking regenerates the pooler URL (the cached value contains no password, so it needs no update). Minimum safe procedure: Dashboard reset → update env var → re-link once → `migration list --remote` smoke check |
| Downtime | Existing pooler/direct connections drop at reset until re-link. No app traffic is affected (the app never uses the DB password) |

### 2.3 C-3 — Seed/test-user password

| Item | Detail |
|---|---|
| Exposure | **Verified** (printed in finding S-1). Severity **High** — sign-in as any test account |
| Stored | `.env.local` as `SEED_TEST_USER_PASSWORD` (gitignored) |
| Consumed by | `scripts/seed-test-users.mjs` (provisions all four fictional accounts with the single shared password) and `scripts/verify-phase1.mjs` (signs in as each account). Affected accounts: `owner@stockwise.test`, `manager@stockwise.test`, `cashier@stockwise.test`, `inventory@stockwise.test` (**Verified** from the seed script's account list) |
| Currently required | Yes — all local/manual acceptance testing and the verification script depend on it |
| Removal instead of rotation | No — accounts need a password; instead, reset the password for all four accounts to a new shared value and update the variable |
| Revocation/regeneration site | Supabase Auth admin API via `scripts/seed-test-users.mjs` (with the rotated service-role key): update the password for each test user and re-upsert `user_account` rows. (Supabase Dashboard Auth → Users is an alternative, but the script is the single consistent path.) |
| Dependencies to update | `.env.local` only; Vercel never holds it |
| Downtime | None for the app. Test sessions using the old password stop working; re-sign-in with the new password |

### 2.4 C-4 — Vercel OIDC token

See §4 for the full investigation. Summary: a **Vercel-issued OIDC JWT** (not a personal access token), 12-hour lifetime, scoped to `boro-z`/`stockwise`/development environment. Exposure is **Verified** (printed in finding S-1, token form). Severity **High** while valid; **Derived** to be expired or near expiry by execution time (12-hour window). Stored only as `VERCEL_OIDC_TOKEN` in `.env.local`; no app, script, or Vercel env var consumes it.

### 2.5 C-5 — Additional findings

| ID | Finding | Exposure | Action in rotation plan |
|---|---|---|---|
| C-5a | Stale `.next/` build output contains the retired previous Supabase project's (`jeqjkmeqailzmqngqqln`) URL and publishable anon key, and the old ref inside compiled chunks | **Suspected / low** — values are public-by-design keys for a retired project; exposure established only as "present in local build output," not in any report or tracked file (**Verified** present in `.next/` by pattern search; `.next` is gitignored — Verified) | Delete the `.next/` directory as a cleanup step during rotation; do not treat as a secret rotation |
| C-5b | `.env.example` | **Not exposed** — contains variable names with empty values only (read attempt blocked by file guard; names confirmed via search matches) | No action |
| C-5c | Screenshots / generated reports | **Verified absent** — pattern search for token/JWT material across `implementation-planning/phase-2/` and `src/` returned no matches | No action |

---

## 3. Consumer/dependency matrix

| Credential | App runtime (`src/`) | Scripts | CLI | Vercel Preview | Vercel Production | `.env.local` |
|---|---|---|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `env.ts`, `supabase/*` | `seed-test-users.mjs`, `verify-phase1.mjs` | — | ✓ | ✓ | ✓ |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `env.ts`, `supabase/*` | `verify-phase1.mjs` | — | ✓ | ✓ | ✓ |
| `SUPABASE_SERVICE_ROLE_KEY` | **never** | `seed-test-users.mjs`, `verify-phase1.mjs` | — | — | — | ✓ |
| `SUPABASE_DB_PASSWORD` | **never** | — | `supabase` link/db push; `supabase/.temp/` pooler state | — | — | ✓ |
| `SEED_TEST_USER_PASSWORD` | **never** | `seed-test-users.mjs`, `verify-phase1.mjs` | — | — | — | ✓ |
| `VERCEL_OIDC_TOKEN` | **never** | **never** | Possibly a past CLI/OIDC invocation (unconfirmed) | — | — | ✓ |

(**Verified** from the script sources, `DEVELOPMENT.md` env table, and the prior preservation inventory. Vercel env contents were not re-queried in this preflight; the rotation task must re-confirm them read-only first.)

Dependency notes:

- The **service-role key** is the linchpin for C-3: resetting test passwords requires the rotated service-role key, so C-1 must land before step 3 of §5.
- The **database password** is independent of both keys and of Vercel.
- The **OIDC token** has no verified consumer; nothing else depends on it.

---

## 4. Vercel OIDC origin and revocation findings

Investigated in this preflight from the token's JWT structure and project records (the token value itself was not read, decoded beyond its header/claims shape, or copied). Findings:

1. **Type (Verified from claims shape, Derived from issuer):** a Vercel-issued OIDC JWT — issuer `https://oidc.vercel.com/`, audience `https://vercel.com/<owner>`, subject `owner:<owner>:project:stockwise:environment:development`, scope `owner:<owner>:project:stockwise:environment:development`, carrying team/project/user/client/app identifiers. This is the short-lived OIDC federation token Vercel mints for deployment workflows (e.g. a GitHub Actions / CI OIDC integration or a `vercel` CLI OIDC flow), **not** a Vercel personal access token and not a dashboard "Tokens" entry of the manually-managed kind.
2. **Expiry (Unable to determine):** the claims shape implies a 12-hour lifetime span, but a 12-hour lifetime does not by itself prove **this** stored token has expired — that would require reading its expiry claim, which this task deliberately does not do (no printing or exposing). The token must be treated as **potentially still valid** until the owner confirms its minting flow or window. The earlier "almost certainly expired" wording is withdrawn in S-1.1.
3. **Current use (Verified):** no application code, script, npm script (`package.json`), or Vercel environment variable references `VERCEL_OIDC_TOKEN` (search matches exist only in prior reports and `.env.local` itself). No active workflow consumes it.
4. **Issued where (Derived):** by Vercel's OIDC issuer for the `boro-z` team / `stockwise` project / development environment. The exact minting flow (GitHub Actions, CLI, or dashboard test) was **not** established from repo evidence.
5. **Revocation (Derived):** short-lived OIDC JWTs are **not revoked at a dashboard**; they expire. If the token proves still valid, exposure lasts only until its own (unread) expiry — deleting the local copy is still the correct hygiene action, and no dashboard revocation step exists
6. **Sufficient action (Proposed):** if the account owner confirms no active CI/OIDC workflow mints this token type for this project, **deleting the `VERCEL_OIDC_TOKEN` line from `.env.local` is sufficient** and the exposure closes on expiry. If an active OIDC workflow is found, the rotation task must instead adjust that workflow's configuration at its source (the CI/OIDC integration, not a dashboard token page) and remove the stored copy.

**Unresolved (evidence missing):** the exact minting flow of this token — whether a GitHub Actions workflow, a Vercel CLI session, or another integration produced it. The rotation task needs the account owner's confirmation (or a CI-config inspection) before choosing "delete local variable" vs. "fix the minting workflow." No dashboard location or revocation procedure is invented here.

---

## 5. Proposed rotation order with dependency gates

Each step lists the service, credential, files/env updated, restart/redeploy, verification, stale-credential detection, and recovery. Nothing was performed.

### Staged API-key migration (C-1) — S-1.1 correction

Per https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys and https://supabase.com/docs/guides/getting-started/api-keys (**Verified** via the docs in this task): legacy and new keys **coexist**; creating publishable/secret keys does not affect legacy keys; legacy deactivation is a separate, reversible Dashboard step; secret keys bypass RLS exactly as `service_role` (`BYPASSRLS`) and are rejected in browsers by `User-Agent` (irrelevant — all secret consumers are Node tooling). Stockwise has **no Edge Functions** (`supabase/functions/` absent) and **no `pg_net`/Database Webhook callers** in migrations, so neither migration caveat applies. `@supabase/supabase-js ^2.120.0` accepts `sb_publishable_…`/`sb_secret_…` strings in `createClient` (the flows in the official migration guide), and `env.ts`'s `min(20)` zod check passes for both formats.

- **Stage 1 — Create new keys (no consumer change).** Dashboard → Settings → API Keys → Publishable and secret keys tab → create `default` publishable + secret keys alongside the legacy keys. Legacy keys keep working. Downtime: none. Verification: both key pairs visible in the Dashboard; nothing else changes.
- **Stage 2 — Publishable swap (replaces legacy anon).** Update the **value** under the existing name `NEXT_PUBLIC_SUPABASE_ANON_KEY` in `.env.local` first; run the non-mutating checks in §6 locally. Then update Vercel **Preview** env (variable **value** only — see §5.1) and create a new Preview deployment; verify `/inventory` per role. **Stop point:** Production is not touched until the owner separately authorizes it. Variable names stay as-is — renaming to `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` is optional churn and is not proposed for this rotation.
- **Stage 3 — Secret swap (replaces legacy service-role).** Update the **value** under the existing name `SUPABASE_SERVICE_ROLE_KEY` in `.env.local` (scripts only). Run `scripts/verify-phase1.mjs` (mutating — see §6.1) and a seed-script dry check per §6. Downtime: none (tooling only). Deactivation gate for the service-role key (below) requires these to pass.
- **Stage 4 — Deactivate legacy keys (verified gate, reversible).** Only after stages 2–3 verify: Dashboard → deactivate legacy `anon`, then legacy `service_role`. Deactivation can be re-activated if a missed consumer appears (official docs). **Gate for the service-role key (exposed, must not linger):** `verify-phase1.mjs` PASS **and** seed-script success **and** a consumer sweep (code search for `SUPABASE_SERVICE_ROLE_KEY` confined to the two scripts + `.env.example`/`DEVELOPMENT.md` names) **and** Preview + local verification green. The gate is expected to clear in one sitting; the key must not remain active beyond the authorized task's completion note.

### Step 2 — Database password (C-2)

- **Service:** Supabase Dashboard → project → Settings → Database → reset database password.
- **Credential:** database password only (independent of step 1).
- **Update (minimum safe procedure):** Dashboard password reset → update `.env.local` (`SUPABASE_DB_PASSWORD`) → one `supabase link --project-ref tvrvduanettzwuqgttoo` to validate the new password and refresh native credential storage (CLI docs: link saves the password in the OS keyring when available; the env var is the no-prompt alternative). No Vercel variable is involved; the cached `supabase/.temp/` pooler URL contains no password and needs no change.
- **Restart/redeploy:** none for the app.
- **Downtime:** existing CLI/pooler connections drop; re-link immediately.
- **Verify without printing:** `npx supabase@3.5.0 migration list --remote` (pinned CLI 3.5.0 per `DEVELOPMENT.md`) succeeds; no SQL is run.
- **Stale-credential detection:** CLI commands fail authentication while the app works (app never uses this password) — that signature means the DB password, not the API keys, is stale.
- **Recovery:** reset the password again from the Dashboard and re-link. Old password cannot be restored.

### Step 3 — Test-user password (C-3)

- **Service:** Supabase Auth admin API (via `scripts/seed-test-users.mjs` using the step-1 service-role key).
- **Credential:** `SEED_TEST_USER_PASSWORD` for all four `@stockwise.test` accounts.
- **Update:** `.env.local` only. Re-run the seed script to reset each account's password and re-upsert `user_account` rows.
- **Restart/redeploy:** none.
- **Downtime:** none for the app; old test sessions stop working.
- **Verify without printing:** `node scripts/verify-phase1.mjs` (sign-in checks for all four accounts — PASS/FAIL only).
- **Stale-credential detection:** sign-in failures for test accounts while the app otherwise works.
- **Recovery:** re-run the seed script with the corrected value; it is idempotent for existing accounts.

### Step 4 — Vercel OIDC token (C-4) and stale-build cleanup (C-5a)

- **Service:** depends on the §4 unresolved item. If no active OIDC workflow: no service action. If one is found: its source integration (CI/OIDC config), not a dashboard token page.
- **Credential:** `VERCEL_OIDC_TOKEN` in `.env.local` only.
- **Update:** owner confirms the minting flow → delete the line (or replace with a freshly minted token if a workflow genuinely needs one) → delete the `.next/` directory (returns fresh on next build).
- **Restart/redeploy:** none.
- **Verify without printing:** Vercel `env pull` to a temp file shows no OIDC variable in Preview/Production; `git status` clean of secret-bearing files; a repository-wide pattern search for stale project refs/keys in tracked files returns only historical report mentions.
- **Stale-credential detection:** any CI workflow that previously relied on the token would fail at its OIDC step — check the GitHub Actions/Vercel deployment history for such failures after deletion.
- **Recovery:** if a workflow needed the token, re-mint it through its own flow; never copy the old value back.
- **`.next/` cleanup (separate, optional):** deleting `.next/` is local build cleanup, not credential revocation — it is recorded here for completeness and is **not** part of the rotation sequence; the operator may delete it at any time (a fresh build regenerates it)

**Dependency gates:** step 3 requires stage 3 (secret swap). Step 4 is independent but should complete within the same authorized task. Stages 1–4 (API keys) and step 2 (DB password) are independent of each other. No Production deployment happens without separate owner authorization (§5.1).

### §5.1 Vercel deployment controls

Updating an environment variable, creating a Preview deployment, updating Production variables, and creating a Production deployment are four separate operations. Only the first two are in the rotation plan. **Stop point:** after Preview verification, the task stops and presents the result; a Production variable update and a new Production deployment each require their own explicit owner authorization. No Production deployment is authorized by the preflight or by a rotation authorization that covers Preview only.

---

## 6. Per-credential verification steps

### Checks performable now (without changing credentials)

- `npm run typecheck`, `npm run lint`, `npm test` (M1 suites included).
- Read-only confirmation of Vercel Preview/Production env **names** (Preview + Production hold only `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`) via `vercel env pull` to a temp file, without printing values.
- `npx supabase@3.5.0 migration list --remote` against the linked project (read-only; confirms CLI auth path works before rotation).
- `git status` / `git diff --check`; confirm `.env.local`, `.next/`, and `supabase/.temp/` remain gitignored and no secret-bearing file is tracked.
- Sign-in smoke test as one test account in local dev (uses current credentials; does not change them).

### §6.1 Verification-script safety (mutating checks — read the whole §6 with this subsection)

`scripts/verify-phase1.mjs` is **not read-only**. Its probe categories (**Verified** from the script source): (a) inserts a `product` probe row as Inventory Staff, then updates its `selling_price` (expect-blocked), `product_name` (allowed), `selling_price` as Owner (allowed) and `cost` as Manager (allowed); (b) inserts a `chat_session` probe (NULL `user_id` expect-denied, then own-session allowed) and attempts a cross-user `chat_message` insert (expect-denied); (c) attempts direct `sale` and `product` inserts as Cashier (expect-denied — no row created on the denied path). Cleanup **is implemented**: the script deletes the created product, chat messages, and chat session via the service-role client and asserts zero leftover product rows. **If cleanup fails** (e.g. the delete errors — the script does not fail loudly on delete errors), probe rows persist, the leftover count check reports them, and the operator (not the script) must remove them with the authorized service-role key; the script's exit code will still flag the failure. **Explicit authorization for these test writes is required** during the execution task; sign-in, schema-introspection, and read-only RLS selects in the same script do not modify data. The script was not run in this task.

### Checks that require the authorized rotation

- `node scripts/verify-phase1.mjs` full PASS after steps 1 and 3.
- Local dev login as Owner, Manager, Cashier, and Inventory Staff with the new test password; four-role behavior on `/inventory` and `/pos` consistent with the M2 role matrix.
- RLS behavior unchanged: `verify-phase1.mjs` deny-by-default, audit, and chat-isolation checks pass (read-only probes, existing behavior).
- Vercel Preview loads `/inventory` as each role; Production env confirms the new anon key is set, **without deploying**.
- Seed script with `--cleanup` path not needed unless a test account is corrupted; standard re-seed (step 3) suffices.
- Absence of stale credentials: deployed builds reference only the new ref/keys; no code path reads a retired value (the `.next/` rebuild from step 4 removes the C-5a artifacts).

---

## 7. Recovery and interruption considerations

- **Downtime (S-1.1 corrected):** under the staged migration, **no downtime is expected** — key creation and consumer swap are additive; the only risky instant is legacy-key deactivation, which is reversible if a missed consumer appears and is gated by verification (§5 stage 4). If a missed consumer is found after deactivation, re-activate the legacy key immediately and migrate that consumer forward.
- **Non-downtime steps:** steps 2–4 do not interrupt the app. Test-account sessions break until re-sign-in (step 3); CLI pooler connections drop until re-link (step 2).
- **Session behavior:** API-key rotation does **not** sign users out — the auth JWT secret is untouched by this plan (deliberately excluded; rotating it would force a global sign-out and is a separate decision).
- **Legacy-key deactivation is reversible** (official docs: keys can be re-activated), unlike the original preflight's "irreversible regeneration" claim, which is withdrawn. DB-password and test-password resets remain forward-only (old values are unrecoverable); recovery is always: fix forward, never restore an old value.
- **What must not happen:** no schema, grant, policy, or data change is part of rotation; `verify-phase1.mjs` writes and deletes probe rows (product, chat session) — that behavior is pre-existing and known, and the script cleans up after itself. It is the verification tool, not a migration.
- **If verification fails mid-sequence:** stop, keep the last known-good environment serving, and fix forward in the failing environment only. The four-role matrix and M1 regression are the acceptance gate before any M2 database work proceeds.

---

## 8. Unresolved findings and required account-owner actions

| # | Item | Status | Needed from the account owner |
|---|---|---|---|
| U-1 | Exact minting flow of the stored `VERCEL_OIDC_TOKEN` (GitHub Actions? CLI session? other?) — determines whether step 4 is "delete the local variable" or "fix a CI/OIDC workflow" | **Unresolved** (repo evidence gap; §4) | Confirm whether any CI/OIDC workflow exists for `stockwise`, or authorize the rotation task to inspect CI config read-only first |
| U-2 | Current Vercel Preview/Production env **values** match the new project ref (prior inventory says the two `NEXT_PUBLIC_*` names, verified at transition time; not re-verified with values in this preflight) | **Blocker** for step 1 execution detail only | Nothing now — the rotation task re-confirms names read-only and updates values at rotation time |
| U-3 | Whether any developer machine or CI runner other than this one holds copies of `.env.local` values | **Not established** (cannot be verified from this repo) | Owner confirms the set of machines/CI systems that hold these credentials so each is updated |
| U-4 | Old Supabase project (`jeqjkmeqailzmqngqqln`) disposition — reports record an owner-approved pause; its current state and whether its keys remain valid was not re-verified | **Not established** | Owner confirms the old project stays paused/retired; if it is reachable, its (public-by-design but still live) keys should be treated as stale artifacts, not active secrets |

---

## 9. Explicit no-change statement and command log

**No credential, environment variable, database object, application source, migration, or project setting was changed in this task.** The only file created is this report. Nothing was staged, committed, pushed, or deployed; no seed script, migration, or database write ran; no Docker or local Supabase stack was started.

Commands run in this preflight (all read-only and secret-safe):

- `git status --short`, `git diff --stat`, `git diff --check` — working-tree preservation check.
- `ls` of `supabase/`, `.vercel/`, `scripts/`; read of `supabase/config.toml`, `.vercel/project.json`, `docs/DEVELOPMENT.md`, both scripts, and the M2/M2.1/M2.2 reports — consumer identification (no secret values involved).
- Pattern `grep` for variable **names** and project identifiers across non-credential files (`.env.example`, scripts, docs, reports) — names and public identifiers only. `.env.local` itself was not opened by any file tool, and no command printed its contents.
- `git check-ignore` and `.gitignore` inspection — confirmed `.env.local`, `.next/`, and `supabase/.temp/` are ignored.
- `supabase/.temp/` filename/host inspection (project ref, name, pooler host) — non-secret fields only.

---

## S-1.1 correction history

S-1.1 revised this report (documentation only) after provider documentation review:

1. **API-key migration corrected.** The original "regenerate → immediate invalidation → sanctioned downtime" assumption is withdrawn. Per https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys and https://supabase.com/docs/guides/getting-started/api-keys (**Verified** in this task): legacy and new keys coexist; creation is additive; migration is staged (publishable swap, secret swap, verify, deactivate); deactivation is reversible; no downtime is expected. A verified deactivation gate prevents the exposed service-role key from lingering.
2. **Variable-name conclusion recorded.** `@supabase/supabase-js ^2.120.0` + `@supabase/ssr ^0.12.7` accept the new key formats as opaque `createClient` strings; swapping values under the existing names (`NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) is sufficient — no code change and no variable rename required.
3. **Database-password procedure corrected.** Per https://supabase.com/docs/reference/cli/introduction (**Verified**): `supabase link` saves the password in native credential storage (OS keyring) when available; the minimum safe procedure is Dashboard reset → env-var update → one re-link → remote-command smoke check. No claim is made that re-linking regenerates the pooler URL; `.temp/` holds link state only, no password.
4. **OIDC expiry claim withdrawn.** "Almost certainly expired" is replaced with **unable to determine** — a 12-hour lifetime does not prove this stored token expired, and the token was not inspected.
5. **Verification-script safety made explicit (§6.1).** Probe categories, cleanup behavior, cleanup-failure handling, and the authorization requirement for test writes are now stated; non-mutating and mutating checks are separated.
6. **Vercel deployment controls and stop points clarified (§5.1).** Production variable updates and Production deployment each require separate owner authorization.
7. **`.next/` cleanup reclassified** as optional local build cleanup, separate from credential rotation; not performed.

All exposure findings (C-1…C-4) and the S-1 blocker stand unchanged.

**STOP.** Credential rotation will not be performed until the owner explicitly authorizes the execution task.
