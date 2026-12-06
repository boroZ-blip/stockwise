# S-1.3 — Legacy Service-Role Deactivation Readiness Report

**Status:** read-only assessment and planning. No database write, script run, key deactivation, credential change, or deployment was performed. The only file written in this task is this report.
**Baseline:** branch `phase-1.5-final-review`, HEAD `c3b0f33e371ab1ffd8a1c196a8b9ff80796fcb07`; M1 working-tree changes preserved unchanged.
**Context:** S-1.2 migrated local consumers to the new `default` publishable/secret keys and reset the four test-account passwords. This report prepares the remaining gates: probe-write authorization for `scripts/verify-phase1.mjs`, legacy service-role deactivation, the Preview deployment blocker, and the database password.

Label key: **Verified** (read in this task), **Derived**, **Proposed**, **Blocker**.

**Secret-handling note:** no secret value, key, password, or token appears in this report.

---

## 1. Verification-script write inventory

`scripts/verify-phase1.mjs` (283 lines, read in full) **mutates remote data** in the sections below. Everything not listed here (OpenAPI introspection, sign-ins, RLS selects, role reads) is read-only.

### 1.1 Writes

| # | Table / resource | Operation | Purpose | Expected outcome | Record identity |
|---|---|---|---|---|---|
| W1 | `sale` | INSERT as Cashier (denied probe) | Deny-by-default check | **Expected to fail** (`42501`/permission) — no row is created | N/A (nil UUID `recorded_by`, `payment_method_id: 1`) |
| W2 | `product` | INSERT as Cashier (denied probe) | Cashier cannot create products | **Expected to fail** — no row created | `product_name: "RLS probe"` |
| W3 | `product` | INSERT as Inventory Staff, `.select("product_id").single()` | Staff can create a product (FR-013) | **Expected to succeed**; `productId` captured | `product_name: "RLS probe product"`, brand `Test`, variant `one`, price 10.00, cost 5.00, qty 5, level 2 |
| W4 | `product` | UPDATE `selling_price → 99.00` as Staff, `eq(productId)` | Price-change guard (FR-015) | **Expected to fail** (trigger `42501`) — row unchanged by this step | `productId` from W3 |
| W5 | `product` | UPDATE `product_name → "RLS probe renamed"` as Staff, `eq(productId)` | Staff descriptive edit | **Expected to succeed** | `productId` |
| W6 | `product` | UPDATE `selling_price → 12.50` as Owner, `eq(productId)` | Owner price change | **Expected to succeed** | `productId` |
| W7 | `product` | UPDATE `cost → 6.00` as Manager, `eq(productId)` | Manager cost change | **Expected to succeed** | `productId` |
| W8 | `chat_session` | INSERT as Cashier with `user_id: NULL` (denied probe) | Ownership check | **Expected to fail** — no row created | `session_title: "RLS probe conversation"` |
| W9 | `chat_session` | INSERT as Cashier with own `user_id`, `.select("session_id").single()` | Own-session creation | **Expected to succeed**; `ownSession.session_id` captured | Cashier's own user id; title `"RLS probe conversation"` |
| W10 | `chat_message` | INSERT as Owner into W9's session (denied probe) | RA-3 isolation | **Expected to fail** — no row created | Foreign `session_id` from W9 |

### 1.2 Cleanup

| # | Operation | Identity |
|---|---|---|
| C1 | Admin DELETE `product` where `product_id = productId` (from W3) | Single-row delete by captured PK |
| C2 | Admin DELETE `chat_message` where `session_id = W9 session` (all messages in that session) | Session-scoped delete |
| C3 | Admin DELETE `chat_session` where `session_id = W9 session` | Single-row delete by captured PK |
| C4 | Final assertion: COUNT of all `product` rows must be 0 ("probe data cleaned up") | Global probe check |

### 1.3 Secret-key usage inside the script

- Line 49: admin client built from `SUPABASE_SERVICE_ROLE_KEY` (now the new secret key value via `.env.local`).
- Line 69: OpenAPI introspection sends the key on **both** `apikey` and `Authorization: Bearer`. **Derived risk:** new secret keys are not JWTs; the Bearer copy fails JWT parsing. PostgREST authenticates from `apikey` (per official migration docs), so the introspection should still succeed, but this combination is **untested with the new key format** — the first authorized run is also the first test of this path. Failure here would present as the schema check failing, not as a data problem.

---

## 2. Cleanup safety assessment

| Question | Answer |
|---|---|
| Unique identifiers? | W3/W9 rows carry the boolean `true` — but the identity is the **captured primary key** returned by `.select().single()`, not the literal name. Names (`"RLS probe product"`, `"RLS probe conversation"`) are fixed literals with no run-unique suffix. |
| Can it modify real records? | **No**, on the current RLS design: every UPDATE is `.eq("product_id", productId)` or `.eq("session_id", …)` on the captured PK. No update or delete uses a name/title filter. |
| Delete outside its own data? | C2 deletes *all* `chat_message` rows in W9's session. If a real message were ever posted to a probe session, C2 would delete it too. In practice the session is fresh (W9), so this is a theoretical, not live, risk. |
| Records left after interruption? | **Yes.** The script has no `try/finally` around cleanup: if `main()` throws (e.g. a sign-in fails, or the W3 insert succeeds but a later `await` throws), cleanup is skipped and the probe product/session persist. Orphaned rows are identifiable by the literal names, but not by any run-scoped marker. |
| Safe to rerun after partial completion? | **Partially.** The denied probes (W1/W2/W8/W10) create nothing, so they are idempotent. A successful W3/W9 rerun would create *additional* probe rows alongside any orphaned leftovers — the final C4 assertion (global product count = 0) then fails even though the new run "worked," because leftovers pollute the count. Operators must clear orphans by name before rerunning. |
| Reliable final assertion? | C4 checks the **global** product count, which is stronger than a probe-scoped check but brittle: any real product row in the database (e.g. legitimate inventory data) makes it fail regardless of cleanup quality. It conflates "cleanup failed" with "products exist." |

**Defects (minimal corrections proposed, not implemented):**

- **D-1 (medium):** No `try/finally` — an exception skips cleanup entirely. Fix: wrap the probe section in `try { … } finally { cleanup using whatever ids were captured }`.
- **D-2 (medium):** Fixed probe names + global-count assertion make reruns fragile and leftovers invisible. Fix: use a run-unique name suffix (e.g. `RLS probe product ${Date.now()}`) and assert on the count of rows matching that suffix, not the global table.
- **D-3 (low):** C2's session-scoped delete is broader than the probe set. Fix: delete `chat_message` by the captured message id (insert one probe message as the owner, expect success, then delete by id) — or document that the session-scoped delete is acceptable because the session is always script-created.
- **D-4 (low, new-key risk):** Line 69 sends the secret key on `Authorization: Bearer`, where it will be rejected as a non-JWT. Fix (in a separate script-change task): send the secret key on `apikey` only, per the migration docs.

---

## 3. New vs legacy secret-key consumer audit

**Verified** (code search across `src/`, `scripts/`, `.github/`, `.vercel/`; no secret values read):

| Consumer | Key now used | Evidence |
|---|---|---|
| `src/lib/supabase/{server,client,proxy}.ts`, `src/lib/env.ts` | Publishable key (`NEXT_PUBLIC_SUPABASE_ANON_KEY`) | Post-S-1.2 `.env.local` value is the `default` publishable key |
| `scripts/seed-test-users.mjs` | Secret key (`SUPABASE_SERVICE_ROLE_KEY`, now the `default` secret value) | Line 34 reads the env var; S-1.2 seed run succeeded with it |
| `scripts/verify-phase1.mjs` | Secret key (line 28) + publishable key (line 27) | Same var names; not yet executed with the new values (§1.3 notes the Bearer risk) |
| Other scripts/automation | None found | `.github/workflows/` absent; no other `SUPABASE_*` consumers in `scripts/` |
| Application runtime | Publishable only | No `SUPABASE_SERVICE_ROLE_KEY` reference under `src/`; comments in `server.ts`/`queries.ts` explicitly forbid it |
| Vercel Production | Publishable (legacy anon value still — untouched) | Prior inventory; not re-read with values |

**Legacy service-role consumers remaining:** none in code. The legacy key's only remaining possible holders are (a) `.env.local` history copies on other machines/CI (U-3 in the preflight — owner to confirm), and (b) any unlisted out-of-repo caller (docs' "verify nothing uses the legacy keys" manual sweep — no indicator exists). The two scripts now resolve to the new secret key by variable name, so no code change is needed for deactivation.

---

## 4. Service-role deactivation checklist (owner)

After explicit authorization for the probe writes:

- [ ] Confirm `.env.local` `SUPABASE_SERVICE_ROLE_KEY` holds the new secret key (prefix/format metadata only; never print it).
- [ ] Confirm the seed operation succeeds with the new secret key (already done in S-1.2; re-confirm if the script was the last touchpoint).
- [ ] Obtain **explicit owner authorization** to run `scripts/verify-phase1.mjs` (its writes are §1.1 W1–W10).
- [ ] Run the script; capture output redacted (PASS/FAIL lines and counts only). Note the §1.3 Bearer/header outcome.
- [ ] Confirm **all** checks pass, including `probe data cleaned up`; if leftovers appear, remove them by the literal probe names before any deactivation.
- [ ] Final consumer sweep: code search for `SUPABASE_SERVICE_ROLE_KEY` (scripts only), Vercel env list (no service-role var), `.env.local` names only; confirm no out-of-repo holder is known (U-3 follow-up).
- [ ] Deactivate the legacy `service_role` key: Supabase Dashboard → project → Settings → API Keys → legacy `service_role` → disable. (Reversible if a missed consumer appears.)
- [ ] Verify the new secret key still works: re-run the seed script (idempotent) or another admin read with the new key — without displaying values.
- [ ] Record completion (date, PASS/FAIL summary, deactivation confirmations) in the Phase 2 reports.

Successful local migration alone is **not** treated as revocation — the legacy key stays live until step 7 above.

---

## 5. Vercel Preview access diagnosis (read-only)

**Verified:**

- HEAD commit author/committer: `boroZ-blip <285332438+boroZ-blip@users.noreply.github.com>`; prior commits include an alternate Gmail authorship (`578f0c5`).
- Authenticated Vercel CLI identity: `boroz-blip`; team membership (from `vercel teams ls`): the CLI user belongs to team `boro-z` (hobby).
- Vercel project: `boro-z/stockwise`; the block message was **TEAM_ACCESS_REQUIRED** — "The commit author doesn't have access to this team."

**Derived:** this is most likely a **GitHub identity-linkage / commit-author attribution** issue, not a team-membership issue. The CLI user already belongs to the team; what Vercel cannot map is the GitHub author identity (`boroZ-blip`, GitHub ID 285332438) behind the commit's noreply email to a Vercel team member. This matches the prior verification report's open item: the dedicated GitHub Login Connection's username was never confirmed (recorded as NOT VERIFIED in `VERCEL_GITHUB_CONNECTION_VERIFICATION_REPORT.md`).

**Smallest owner action (Proposed):** In Vercel → team `boro-z` → Settings → Login Connections / GitHub, confirm the connected GitHub account is `boroZ-blip` (ID 285332438); if the connection points elsewhere or is missing, reconnect it to that account. If the identity already matches, the fallback is inviting the commit-author address — but a `users.noreply.github.com` address is not a usable invite, so the Login Connection repair is the correct first step. **Uncertainty:** the exact Vercel-side mapping (Login Connection vs. deployment-protection policy) cannot be confirmed without inspecting the team settings page, which requires the owner's authenticated view. No invite, reconnection, setting change, or deployment was made in this task.

---

## 6. Database-password rotation blocker

| Fact | Meaning |
|---|---|
| The exposed `SUPABASE_DB_PASSWORD` remains unrotated | **Verified** (S-1.2 §7) — the credential is still compromised until the Dashboard reset |
| `supabase migration list --remote` succeeds today | Proves the stored CLI credential (native storage or env) still works — **Derived:** connectivity is not safety; a working connection with a known-leaked password is the risk itself |
| Owner action required | Dashboard → project Settings → Database → reset password → update `.env.local` → one `supabase link` → `migration list --remote` re-check (S-1.1 minimum procedure). **Blocked** on the owner's authenticated Dashboard session; the shared browser is not signed in |

No password was changed, no `.env.local` edit was made, and no re-link was run in this task.

---

## 7. Exact remaining authorization requirements

Each item needs its own explicit authorization before execution:

1. **Verify-script probe writes** — run `scripts/verify-phase1.mjs` (W1–W10 writes + C1–C4 cleanup). Recommended after the §2 low-risk fixes (D-1/D-2) land, or with manual leftover-clearing accepted.
2. **Legacy service-role deactivation** (Dashboard) — after checklist §4 steps 1–6.
3. **Vercel GitHub Login Connection repair** — owner dashboard action (§5); then a new Preview deployment authorization to verify.
4. **Database password reset** — owner Dashboard action (§6), then local `.env.local` + re-link authorization.
5. **Production migration** — Production env update + Production deployment (separately gated; blocks the legacy `anon` deactivation gate).
6. **Vercel OIDC resolution** — confirm minting source (U-1), then delete/replace the stored token.
7. **Optional script fixes** — D-1…D-4 (§2) as a small script-change task before the probe run.

**STOP.** No database probe write, key deactivation, password rotation, deployment, or settings change was performed. Awaiting explicit authorization for the items above, in any order the owner chooses.
