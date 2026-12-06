# S-1.2 — Local and Preview Credential Rotation Execution Report

**Status:** authorized partial execution. Completed: local publishable/secret migration, test-account password reset, Vercel Preview env update. Not completed: Preview deployment (blocked by team access), database password rotation (Dashboard access gated), legacy-key deactivation (gates open), Production (untouched), `verify-phase1.mjs` probe writes (not authorized).
**Baseline:** branch `phase-1.5-final-review`, HEAD `c3b0f33e371ab1ffd8a1c196a8b9ff80796fcb07`; M1 working-tree changes preserved unchanged.
**Context:** executes the S-1.1-corrected plan in `S1_CREDENTIAL_ROTATION_PREFLIGHT_REPORT.md` (staged, coexistence-based migration; no downtime required).

Label key: **Verified** (observed in this task), **Derived** (reasoned from verified sources), **Proposed**, **Blocker**.

**Secret-handling note:** no secret value, password, token, or key appears in this report or was printed to any log. Key material moved only from the Supabase CLI's output file into `.env.local` and Vercel's stdin via scripts that printed prefixes/lengths/status only; every temp file was deleted in the same command. `.env.local` was never opened with a file tool.

**Exposure note (repeated incident):** listing API keys through `supabase projects api-keys` (without `--reveal`) prints the legacy key values in full — this happened during the CLI capability check and repeated the already-confirmed S-1 exposure of the same values. No new credential type was exposed and no value is reproduced here. Future listing should be avoided; the deactivation gates in this report are unaffected.

---

## 1. Initial Git and project identity checks

| Check | Result |
|---|---|
| Branch / HEAD | `phase-1.5-final-review` / `c3b0f33` (**Verified**) — matches the authorized baseline |
| Git status (before and after) | Only the pre-existing M1 modifications (`src/app/inventory/page.tsx`, `src/components/figma-icons.tsx`) and untracked M1/Phase-2 files (**Verified**). A Next dev-server side effect (`AGENTS.md`) appeared during local verification and was deleted; final status matches the initial status |
| Supabase linked project | `tvrvduanettzwuqgttoo` (from `supabase/.temp/project-ref`; confirmed by CLI target output "project stockwise (tvrvduanettzwuqgttoo) · production") — matches expected |
| Vercel project | `boro-z/stockwise`, project ID `prj_q22BSCbYQlonNFOved4AUD8EtS1I` (from `.vercel/project.json`); CLI authenticated as `boroz-blip` |
| Supabase CLI | 3.5.0 (pinned, `npx --no-install supabase --version`) — matches `docs/DEVELOPMENT.md` |
| Credential consumers / env names | `.env.local` holds six names: `VERCEL_OIDC_TOKEN`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SEED_TEST_USER_PASSWORD`, `SUPABASE_DB_PASSWORD` (**Verified** by name listing, values never read). App runtime reads only the two `NEXT_PUBLIC_*` names (`src/lib/env.ts`); the two scripts read the rest |

All identity checks matched. Proceeded.

---

## 2. Key types created (metadata only)

The Supabase "Publishable and secret keys" set for project `tvrvduanettzwuqgttoo` already contained a `default` publishable key (`sb_publishable_…`, 46 chars) and a `default` secret key (`sb_secret_…`, 41 chars) alongside the legacy `anon` / `service_role` keys (**Verified** via `supabase projects api-keys`, names/types/formats only; revealed values were handled solely by scripts, never printed). No new key was created in this task, and no legacy key was regenerated or deactivated. These `default` keys are now the active generation for all migrated consumers below.

---

## 3. Local publishable-key migration result

- `.env.local` `NEXT_PUBLIC_SUPABASE_ANON_KEY` now holds the `default` **publishable** key value (variable name unchanged; **Verified** by post-migration format check: `sb_publ` prefix, 46-char length — metadata only).
- No other `.env.local` variable was modified by this step.
- **Verification (Verified):**
  - `npm run typecheck` — clean. `npm run lint` — clean. `npm test` — 5 files / 55 tests pass (this includes the M1 inventory suites).
  - Local app started on `127.0.0.1:49982` (task-started; stopped afterward, port confirmed free): `GET /login` → 200; `GET /inventory` (unauthenticated) → 307 to login, as designed.
  - Sign-in with the publishable key: **Owner AUTH_OK**, **Cashier AUTH_OK** (session + own `user_account` row); unauthenticated product read is denied, as RLS requires.
  - The secret key is referenced only by `scripts/seed-test-users.mjs` and `scripts/verify-phase1.mjs` (code-searched; **no** `src/` importer or browser-bundle exposure).

App source required **no** change for the new key formats.

---

## 4. Preview environment migration and deployment result

- **Env update (Completed, Verified):** `NEXT_PUBLIC_SUPABASE_ANON_KEY` in the Vercel **Preview** environment was overridden with the publishable key (`vercel env add … --environment preview --force`; CLI reported "✓ Overrode … Preview"). `NEXT_PUBLIC_SUPABASE_URL` and all other variables were preserved. Production env was not touched (env listing shows all Production entries unchanged, created "1d ago").
- **Deployment (Blocked — see §11):** `vercel deploy` created deployment `dpl_2ZGETcDkZ2Jc1uESL3fiBgJmbX2G`, which was blocked with **TEAM_ACCESS_REQUIRED** — "The commit author doesn't have access to this team" (commit author `boroZ-blip`, noreply email; CLI user `boroz-blip`; team `boro-z`). A blocked deployment cannot be redeployed; the team must grant the commit author access (Vercel suggests `vercel teams invite`, or resolving the GitHub identity link — cf. prior report: GitHub Login Connection username unverified). `vercel build` / `--prebuilt` was also attempted and failed earlier (project settings not pulled) — the team-access gate is the actual blocker, not the build path.
- Consequently, Preview **runtime verification** (READY state, owner/cashier login, `/inventory` on the Preview URL) could not be performed in this task. The Preview env value is set; the running Preview build still serves the previous value until a successful deployment.

---

## 5. Local secret-key migration result

- `.env.local` `SUPABASE_SERVICE_ROLE_KEY` now holds the `default` **secret** key value (variable name unchanged; format check: `sb_secr` prefix, 41-char length). No Vercel environment variable was added (the design identifies this as a local tooling credential only — none exists there).
- Consumers re-confirmed by source inspection: exactly `scripts/seed-test-users.mjs` and `scripts/verify-phase1.mjs`, plus name-only mentions in `.env.example` and `docs/DEVELOPMENT.md`. No application source imports it.

---

## 6. Test-account password-reset result

A new shared test password was generated (22 chars) and written **directly** into `.env.local` `SEED_TEST_USER_PASSWORD` without being printed. The seed script was run for role-mapping preservation (it upserts `user_account` rows), but the script only sets passwords for **newly created** accounts — existing accounts keep their old password. Passwords for the four existing accounts were therefore reset through the Auth admin API (`updateUserById`, using the new secret key):

| Account | Status | Role preserved |
|---|---|---|
| `owner@stockwise.test` | RESET | Owner ✓ |
| `manager@stockwise.test` | RESET | Manager ✓ |
| `cashier@stockwise.test` | RESET | Cashier ✓ |
| `inventory@stockwise.test` | RESET | Inventory Staff ✓ |

Post-reset sign-in verified for all four accounts with the new password. No account was deleted or recreated; no unrelated record was touched. The new password exists only in `.env.local` (gitignored).

---

## 7. Database-password rotation and CLI connectivity result

- **Rotation: not completed (Blocked by environment).** Resetting the database password is a Supabase Dashboard action. The shared browser was not signed in to the Supabase Dashboard (redirected to sign-in), and the agent cannot authenticate as the project owner. Per §7 of the task, this step was **stopped and reported rather than guessed**. `SUPABASE_DB_PASSWORD` in `.env.local` still holds the exposed value.
- **CLI connectivity (Verified, read-only):** `npx supabase migration list --remote` succeeded — all five local migrations match the remote history (20261204-130000 … 20261204-140000). No migration, SQL, or schema command was run.
- The minimum-safe procedure (§7 of the task / S-1.1) stands pending owner Dashboard access: reset → update `.env.local` → re-link once → `migration list --remote` re-check.

---

## 8. Verification performed and tests not run

**Performed:**
- Identity/safety checks (§1), `npm run typecheck`, `npm run lint`, `npm test` (55/55), local server start + route checks, Owner/Cashier sign-in with the new publishable key, post-reset sign-in for all four accounts, `vercel env ls` (Preview/Production/Development env inventory), Git-tracked-file secret scan (findings only in `.env.local` (gitignored) and name-only mentions in the S-1 preflight report), `.env.local` gitignore confirmation.
- Non-mutating CLI check: `supabase migration list --remote`.

**Not run (by authorization boundary):**
- `scripts/verify-phase1.mjs` (probe writes — not authorized).
- Any Preview runtime check (deployment blocked, §4).
- Database password verification against a new password (rotation not done).
- Legacy-key deactivation checks (not authorized).

---

## 9. Legacy keys still active and why their gates remain open

Both legacy keys remain active (coexistence is by design; deactivation is reversible and deliberate, never automatic):

- **Legacy `anon` gate (open):** requires all active application environments migrated and verified — Production migration and deployment are not authorized, and the Preview deployment is blocked (§4). A consumer sweep cannot be closed until Production moves.
- **Legacy `service_role` gate (open, critical):** requires the full `verify-phase1.mjs` PASS (probe writes not authorized), plus the consumer sweep. The seed operation succeeded with the new secret key and local tooling is migrated, but the full-verification leg is missing. **The exposed service-role key remains an unresolved critical blocker** until its deactivation completes under separate authorization.

---

## 10. Production confirmation

**Production was not changed.** No Production environment variable was updated (verified by env listing), no Production deployment was created, and no Supabase project setting, schema, grant, policy, function, trigger, Auth setting, or data record was modified. The only Supabase-side change is the test-account password reset (§6), which is Auth data for fictional test accounts, not a project setting.

---

## 11. Interruptions, failures, and unresolved issues

1. **Preview deployment blocked (TEAM_ACCESS_REQUIRED).** The commit author (`boroZ-blip`) is not a member of the `boro-z` Vercel team per Vercel's deployment gate. Resolving this is an owner action (invite the author, or repair the GitHub Login Connection so the commit author maps to the CLI user) — team-membership changes are outside this task's authorization. Until resolved, Preview verification (§8) cannot run and the anon-key deactivation gate (§9) cannot close.
2. **Database password not rotated** — Dashboard access gated (§7). `SUPABASE_DB_PASSWORD` remains the exposed value; treat DB access as still compromised until the owner performs the Dashboard reset.
3. **Legacy keys still active** — see §9. The exposed service-role key is the binding critical blocker for any future database-writing work.
4. **Script capability note:** `scripts/seed-test-users.mjs` does not reset passwords for existing accounts. The admin-API reset in §6 was required; a future edit to the seed script could add `updateUserById` for existing accounts, but that is out of this task's scope and was not done.
5. **Exposure repetition:** the CLI key listing during the capability check re-printed the legacy key values into tool output (already-confirmed values; §heading note). No new credential type was exposed. Commands that list keys should be avoided; deactivation should proceed via the Dashboard, where listing does not print values.
6. **Dev-server side effect:** the local `npm run dev` verification generated an untracked `AGENTS.md`; it was deleted and the tree restored to its initial state.
