# S-1.4 — Verification Script Hardening Report

**Status:** complete. `scripts/verify-phase1.mjs` hardens D-1…D-4 with isolated unit tests. The script was **never executed** against the live database in this task.
**Scope:** `scripts/verify-phase1.mjs` (modified), `tests/verify-phase1.test.ts` (new). Nothing else changed.
**Label key:** **Verified** (run/read in this task), **Derived**, **Proposed**.

---

## 1. Defects corrected

### D-1 — Guaranteed cleanup (Verified, in code)

- `main()` now wraps `runChecks()` in `try { … } finally { … }`.
- Captured probe PKs (`created.productId`, `created.sessionId`) are set only when the corresponding insert **succeeds**; cleanup therefore targets exactly this run's records.
- `runCleanup()` executes each step (product → messages → session), collecting per-step errors **without throwing**; every failure becomes an explicit `cleanup failed: <label>` FAIL record, and the final `probe data cleaned up` check fails if any cleanup error occurred ("do not claim a clean result").
- The original failure is preserved: an uncaught error from `runChecks()` is caught, printed, and recorded as `verification run completed — FAIL` before cleanup runs; the exit-code summary always accounts for it.

### D-2 — Run-specific probe identity (Verified, in code)

- One `generateRunId()` per run (timestamp + 16-bit suffix). Probe names become `RLS probe product <runId>` and `RLS probe conversation <runId>` (plus `… renamed` for the rename probe).
- The global product-count assertion was removed. The final check now counts only this run's probes (`countRunProbes`) and requires zero — real inventory data no longer affects the result.
- Orphan pre-check: `findOrphanedProbes()` lists products matching `RLS probe product %` **before** any probe runs. If any exist (or the query errors), the run records a FAIL and aborts **without deleting anything** — orphans are reported by ID for the owner to clear manually.
- All updates/deletes remain scoped by captured PKs (no name filters anywhere in writes or cleanup).

### D-3 — Narrow chat-message cleanup (Verified, in code + reasoning)

The script creates no successful message probe (W10 is an expected-denied cross-user insert), so per the task instruction no new successful-write test was invented. Cleanup keeps the session-scoped `chat_message` delete, now documented in `planCleanup()`: the session is always created fresh by this same run (W9), so no unrelated message can exist in it. Deletion stays scoped to the captured session ID — not a table-wide filter.

### D-4 — Secret-key header compatibility (Verified by documentation, implemented)

Authoritative source (already read in S-1.1): Supabase's official key-migration docs state that new secret keys are **not JWTs**, must be sent on the **`apikey` header only**, and that sending them on `Authorization: Bearer` is rejected with `Invalid JWT`. The script previously sent the service key on both headers (line 69). It now sends `apikey` only, via the exported `buildSecretHeaders()` helper (single construction site for both production use and tests).

---

## 2. Files changed

| File | Change |
|---|---|
| `scripts/verify-phase1.mjs` | 6 exported helpers (`generateRunId`, `probeNames`, `buildSecretHeaders`, `planCleanup`, `runCleanup`, `countRunProbes`, `findOrphanedProbes`); probe section split into `runChecks()` + `main()` orchestration; direct-execution guard (`import.meta.url` check) so tests can import helpers without running the live suite |
| `tests/verify-phase1.test.ts` | 11 unit tests with mocked query-builder clients (below) |
| `implementation-planning/phase-2/S1_4_VERIFICATION_SCRIPT_HARDENING_REPORT.md` | this report |

Preserved untouched: all M1 files, all Phase 2 reports, `src/`, migrations, `scripts/seed-test-users.mjs`, `.env.local`, Vercel settings, Supabase schema/policies/Auth.

---

## 3. Cleanup behavior before vs after

| Scenario | Before | After |
|---|---|---|
| Success | Cleanup runs; global count = 0 asserted (fails if any real product exists) | Same deletes by PK, plus run-scoped count = 0 assertion |
| Failure after product creation | Cleanup skipped → orphan product | `finally` deletes the captured product; failure recorded |
| Failure after chat-session creation | Cleanup skipped → orphan session | `finally` deletes messages + session by captured IDs |
| Cleanup step itself fails | Error thrown, masking context; run reports abort | Failure recorded per step; other steps still run; no clean-result claim |
| Previous interrupted run left orphans | Next run's global-count assertion fails confusingly | Run aborts early, reports orphan IDs, deletes nothing |

---

## 4. Authentication-header documentation and decision

- Supabase docs (read in S-1.1): secret keys "should only be sent on the `apikey` header, so they are not vulnerable to theft by HTTP header injection"; a non-JWT on `Authorization: Bearer` is rejected (`Invalid JWT`, confirmed by platform behavior notes in the docs read).
- Decision: **`apikey` only**, implemented in `buildSecretHeaders()` and covered by a unit test asserting no `Authorization` key is present.
- No credentials, headers, or request bodies were printed in this task.

---

## 5. Tests Added and Results

`tests/verify-phase1.test.ts` — 11 tests, all with mocked clients (no network, no Supabase contact):

1. Header construction: secret key on `apikey`, `Authorization` absent (D-4).
2. Run-id uniqueness + timestamp shape (D-2).
3. Run id embedded in both probe names (D-2).
4. Run-scoped probe count query (D-2).
5. Orphan detection reports prior probes without deleting (D-2).
6–8. Cleanup planning: empty set, product-only, session-scoped ordering (D-1).
9. Cleanup success path against mock (D-1).
10. Cleanup failure reporting without throwing (D-1).
11. No name-filter deletions anywhere in the plan (D-1/D-2).

**Results (Verified, this task):** `npm test` → 6 files, **66/66 pass** (55 pre-existing + 11 new); `npm run typecheck` → clean; `npm run lint` → clean (0 errors, 0 warnings); `git diff --check` → clean. The intermediate fixes (unused-variable → now used as a recorded FAIL; a zero-width character in a regex) were each re-verified.

---

## 6. Confirmations

- **No live database writes occurred.** `scripts/verify-phase1.mjs` was not executed (no `node scripts/verify-phase1.mjs` run, no probes, no seed script, no CLI remotes beyond file inspection).
- **`.env.local` untouched** (not opened with file tools).
- **No key/password revealed, regenerated, deactivated, or rotated.**
- **No migrations, schema, grants, policies, triggers, functions, or Auth changes.** **No Vercel setting/env changes. No deployments.** No `supabase start`/Docker.
- **No staging, commit, push.** Working tree contains only the two intended files plus pre-existing M1 changes.

---

## 7. Remaining limitations and unresolved issues

- **Untested against the live database by design.** The D-4 header behavior, orphan query, and cleanup against the real project remain unverified until the owner authorizes the live probe run.
- The orphan pre-check queries through the admin client (secret key); if S-1.4's header fix or DB state differs, that's part of the authorized run's job.
- Pre-existing script limits (not in D-1…D-4 scope): the denied-probe inserts use a nil UUID and `payment_method_id: 1` and remain as before; the `main()` summary counts FAIL records — an abort before any record (e.g. env missing) still exits via the env check at module top.
- Earlier S-1.3 blockers unchanged: Vercel `TEAM_ACCESS_REQUIRED` (Preview deployment), database password not rotated, legacy keys still active, OIDC minting source unknown.

**STOP.** No live verification run was performed. Awaiting separate explicit owner authorization for the live probe writes and legacy service-role deactivation.
