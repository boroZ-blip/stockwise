# POS-2 Database Rehearsal Report — **NOT READY — BLOCKERS REMAIN**

**Outcome: STOPPED at project provisioning.** The disposable Supabase Cloud project could not be created because the organization's Free-tier project limit is exhausted. Per the task brief (§1: "If a separate project cannot be created without upgrading a plan, paying, or changing the active project, STOP and report the obstacle"), no alternative was attempted: every workaround (upgrade, pause/delete another project, reuse another project's database, local stack) falls outside this task's authorization. **No migration was executed, no database test was run, and the active Stockwise project was not touched.** This report records the blocker, the exact state, and the unblock path.

**Recommendation: NOT READY — BLOCKERS REMAIN.**

---

## A. Environment

| Item | Value |
|---|---|
| Attempted disposable project | `stockwise-pos2-rehearsal` (never created) |
| Organization | `alqjvzjoijoivswzlllm` (owner `boroZ-blip`) |
| Intended region | `ap-southeast-1` (Singapore, matching Stockwise) |
| Intended plan | Free tier (no upgrade attempted) |
| Active project (untouched) | `stockwise` — ref `tvrvduanettzwuqgttoo` — `https://tvrvduanettzwuqgttoo.supabase.co` — Singapore |
| Other existing projects (untouched, for reference) | `StudyBud` (`rrqnmuynchamexhnvgkz`, Sydney), `Dashboard Project` (`claeepcfpnmtxgfrgjuv`, Tokyo), `Stockwise` (`jeqjkmeqailzmqngqqln`, Singapore, older) |

**Provisioning error (verbatim essence):** `entitlement_required` — *"The following organization members have reached their maximum limits for the number of active free projects within organizations where they are an administrator or owner: boroZ-blip (2 project limit). To continue, these users will need to either delete, pause or upgrade one or more of these projects."*

**Why no workaround was used:**
- **Upgrade / pay** — explicitly forbidden ("Do not incur charges or upgrade a plan").
- **Pause or delete an existing project** (e.g. the apparently-unused `Dashboard Project` from 2026-09-04) — modifies/deletes existing project resources; not authorized ("Delete or reset existing project resources" is in the NOT-authorized list). The owner must make that call.
- **Reuse `StudyBud` / `Dashboard Project` as the disposable database** — would mean applying Stockwise migrations and synthetic test records to another project's database, modifying existing resources; not authorized.
- **Local Supabase / Docker / `supabase start`** — explicitly forbidden.
- **Branches** — also count against project limits and would still create a project.

**Confirmation:** the active project `tvrvduanettzwuqgttoo` was never linked, connected, or written to during this task. The CLI was used read-only (`projects list`, `projects create` attempt only). No secrets, passwords, or keys were printed or persisted; the generated DB password for the failed creation exists nowhere on disk (held only in a shell variable during the attempt, then unset).

## B. Migration results

**Not run.** The complete expected sequence was determined from the repository (for the rehearsal, once unblocked):

1. `20261204130000_initial_schema.sql` (base schema)
2. `20261204130200_functions_and_guards.sql` (helpers, `can_read_sale`, triggers)
3. `20261204130400_rls_policies.sql` (policies + SELECT-only sale grants)
4. `20261204130600_reference_data.sql` (4 roles; `cash`, `e-wallet`)
5. `20261204140000_grant_product_writes.sql` (product INSERT/UPDATE grants + sequence usage)
6. `20261206090000_m2_product_management_phase_a.sql` (M2 Phase A — `updated_at`, audit payload columns, 4 RPCs)
7. `20261206090100_m2_phase_c_revokes.sql` (M2 Phase C — apply only after Phase B verification)
8. `20261206120000_pos2_create_sale.sql` (POS-2 — 2 columns + partial unique index + 2 RPCs)

**Migration corrections:** none (no migration was executed; none edited).

**Pre-flight SQL review (static, no execution):** dependencies are sound — POS-2 depends on Phase A columns (audit payload, `product.updated_at`) and must apply after it; timestamp ordering (090000 < 090100 < 120000) already encodes A → C → POS-2. No unsafe assumption was found during inspection; behavioral questions (savepoint/`unique_violation` flow, jsonb numeric equality in the fingerprint comparison, definer-context RLS bypass) remain **untested** because no database was available to run them on.

## C. M2 verification

**Not run** (no disposable database). Planned matrix (unchanged from the POS-2 design §12): 4-role `list_products`/`get_product` projections, `create_product`/`update_product` (incl. `42501` for Staff/Cashier writes), optimistic-concurrency `40001`, no-op ⇒ no audit row, audit-atomic rollback, post-Phase-C direct-table denial matrix + RPC still working.

## D. POS-2 verification

**Not run** (no disposable database). Every case — successful cash/e-wallet/multi-line sales, authorization (incl. Cashier own-only visibility), insufficient-stock + oversell under concurrency, the six idempotency cases, stale-price rejection with zero writes, and per-insert-point rollback injection — is **Not run**. The TypeScript unit tests (138 passing, §E) cover the *client contract only* and do not verify any database behavior.

## E. Application verification

Not re-run in this task (no application change was made during the attempted rehearsal; the last verified state from POS-2 implementation stands: **138/138 tests, typecheck, lint, build, and `git diff --check` all passing**, per `POS_2_IMPLEMENTATION_REPORT.md` §4).

## F. Defects and limitations

| # | Item | Status |
|---|---|---|
| 1 | Disposable project creation blocked by Free-tier project limit (`entitlement_required`) | **Failed (environmental, not code)** |
| 2 | M2 Phase A/C RPC behavior in PostgreSQL | **Not run** |
| 3 | POS-2 `create_sale` behavior in PostgreSQL (all §8 cases) | **Not run** |
| 4 | Concurrency, idempotency race, rollback injection | **Not run** |
| 5 | Live rollout to `tvrvduanettzwuqgttoo` | **Not attempted** (never authorized in this task) |

## G. Rollout recommendation

**NOT READY — BLOCKERS REMAIN.**

**Unblock options for the owner (pick one, then re-run this task):**
1. **Upgrade** the organization (incurs cost — owner's call).
2. **Pause or delete an existing unused project** (e.g. `Dashboard Project`, 2026-09-04) to free a Free-tier slot — deleting/altering another project needs explicit owner authorization beyond this task.
3. **Provide a different Supabase organization/account** with project headroom and CLI credentials.

**Once unblocked, the rehearsal proceeds in order:** create `stockwise-pos2-rehearsal` → link → `supabase db push --dry-run`, then push migrations 1–6 → §C tests → push migration 7 (Phase C) → §C Phase-C checks → push migration 8 (POS-2) → §D tests (with synthetic `auth.users`/`user_account` fixtures and `request.jwt.claims` for `auth.uid()` paths) → §E regression. The disposable project must be left undeleted per the task boundary.

## H. Preservation confirmation

- Branch `phase-1.5-final-review`, HEAD `c3b0f33` (unchanged).
- Working tree: 35 entries — unchanged from the pre-task state except this report (inside the already-untracked `implementation-planning/phase-2/` directory). No source, migration, test, design, or report file was modified; no migration history was edited or marked applied.
- No Supabase project (active or other) was modified, linked for writing, or deleted. No Vercel change, no commit, no push, no credential change.

**STOP.** Rehearsal not executed; awaiting owner decision on the project-limit blocker.
