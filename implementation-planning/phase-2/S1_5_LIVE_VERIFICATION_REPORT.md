# S-1.5 — Live Verification Report (Authorized Live Probe Run)

**Status:** complete. The hardened `scripts/verify-phase1.mjs` was executed once against the live project with owner authorization. Result: **33/33 PASS, exit code 0.**
**Project:** `tvrvduanettzwuqgttoo` (Supabase Cloud, Singapore).
**Label key:** **Verified** (read/run in this task), **Derived**.

No secret values, passwords, or tokens appear in this report.

---

## 1. Preflight (all checks passed before execution)

| # | Check | Result |
|---|---|---|
| 1 | Branch / HEAD | `phase-1.5-final-review`, `c3b0f33` (Verified) |
| 2 | Working tree preserved | 20 entries; M1 files, Phase 2 reports, S-1.4 script changes all present; diff-check clean (Verified) |
| 3 | S-1.4 helpers present in script | `generateRunId`, `buildSecretHeaders`, `findOrphanedProbes`, `runCleanup`, `countRunProbes` all present (Verified via grep) |
| 4 | `SUPABASE_SERVICE_ROLE_KEY` = new secret key | `sb_secret_` prefix: **true** (values never printed) |
| 5 | `NEXT_PUBLIC_SUPABASE_ANON_KEY` = publishable key | `sb_publishable_` prefix: **true** |
| 6 | Project reference | `tvrvduanettzwuqgttoo` — exact match with authorization |
| 7 | Orphan pre-check + cleanup reviewed | Present and read: pre-check runs first; `try/finally` cleanup targets captured PKs only |
| 8 | No broad writes | Every UPDATE/DELETE is `.eq()` on a captured PK; no name-filter delete; no new write operations introduced by S-1.4 |

---

## 2. Execution result

Command: `node scripts/verify-phase1.mjs`. Exit code **0**. 33/33 checks passed; zero FAIL lines (redacted output: PASS/FAIL names + counts only).

### Individual check results

| Check | Result |
|---|---|
| No orphaned probe records from previous runs | PASS (pre-check found none) |
| Schema exposes all 20 approved entities | PASS — 20 tables introspected |
| 7 entity attribute checks (user_account, product, payment, stock_movement, count_line, correction, chat_message) | PASS (7/9/10/11/6/7/5 attributes) |
| Four test accounts can sign in | PASS (Owner, Manager, Cashier, Inventory Staff) |
| Four roles present | PASS — Cashier, Inventory Staff, Manager, Owner |
| Owner reads all 4 account rows (FR-022) / Cashier reads only own | PASS |
| Cashier sees no audit_log / return_refund / authorization rows | PASS (0 rows each) |
| Cashier cannot write sale rows / create products | PASS — denied (`42501`) |
| Inventory Staff can create a product (FR-013) | PASS — probe product created (id 4) |
| Staff cannot change selling price / can edit descriptive fields | PASS — price update denied (`42501`); rename accepted |
| Owner can change price / Manager can change cost | PASS — accepted |
| Cashier cannot open others' chat session / can create own | PASS — denied (`42501`) / own session created (id 4) |
| Owner cannot read/post into others' conversation (RA-3) | PASS |
| Conversation owner still reads own session | PASS — 1 row |
| Anonymous cannot read products | PASS — `42501` |
| Probe data cleaned up | PASS — run-scoped final count zero, no cleanup-failure records |

---

## 3. Authentication-header outcome (D-4 — first live proof)

- **OpenAPI introspection succeeded with the corrected `apikey`-only header** (schema check: 20 tables introspected, PASS). This is the first live confirmation that the new `sb_secret_` key works on the introspection path after removing the `Authorization: Bearer` copy.
- **New secret-key authentication succeeded end-to-end:** the admin client (secret key) executed the orphan pre-check, the cleanup deletes, and the run-scoped count — all without errors.
- The deny-by-default, price-guard, and RA-3 checks all behaved exactly as the Phase 1 security design expects (`42501` where required).

---

## 4. Cleanup results

- **Every cleanup step passed** — no `cleanup failed:` records were emitted.
- The created probe product (id 4) and probe chat session (id 4) were deleted by captured PK through the guaranteed `finally` path (the run completed normally, so this also exercised the happy path; the failure-path behavior was unit-tested in S-1.4).
- **Final run-scoped probe count: zero.** No residual probe records. No pre-existing orphan probes were found (pre-check PASS), so the stop-and-report path was not triggered. No unrelated inventory or chat data was touched (all deletes PK-scoped).

---

## 5. Confirmations (boundaries held)

- **No legacy key was deactivated** (neither `service_role` nor `anon`). No key was regenerated. Deactivation remains pending separate authorization — the verify PASS condition is now satisfied as the precondition.
- **Database password not rotated.** No Supabase Auth settings changed. No migrations, schema, grants, policies, functions, or triggers changed. No `supabase db push` / `supabase start` / Docker.
- **No Vercel environment variable changed. No deployments created** (neither Preview nor Production). Production was not touched in any way.
- **Script and application source were not modified** during this task. Seed script was not run (not required — no failure indicated it).
- **No Git staging/commit/push.** Working tree unchanged by this task (same 20 entries as preflight, diff-check clean).

---

## 6. Remaining blockers (unchanged from S-1.3)

1. Legacy service-role deactivation — PASS condition now met; needs separate explicit authorization + Dashboard action.
2. Preview deployment `TEAM_ACCESS_REQUIRED` — needs Vercel GitHub Login Connection repair (owner).
3. Database password rotation — needs owner Dashboard reset + re-link authorization.
4. Legacy `anon` deactivation — needs Production migration (not authorized).
5. Vercel OIDC minting source — unresolved.

**STOP.** The live verification is complete and clean. No key deactivation was performed. Awaiting separate owner authorization for legacy service-role deactivation.
