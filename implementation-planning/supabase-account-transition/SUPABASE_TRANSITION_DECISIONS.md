# STOCKWISE — Supabase Transition Decisions

**Date:** 2026-12-04 · **Status:** awaiting user input. No transition action has been authorised or taken.
Companion documents: `SUPABASE_ACCOUNT_AUDIT.md`, `STOCKWISE_SUPABASE_PRESERVATION_INVENTORY.md`,
`SUPABASE_TRANSFER_OPTIONS.md`, `SUPABASE_TRANSITION_RUNBOOK.md`.

Decision status legend: **BLOCKING** (nothing can proceed without it) · **NEEDED BEFORE EXECUTION** ·
**CAN DEFER**.

---

## 1. Decisions the user must make

### D-1 — Which account is which? **BLOCKING**

The CLI session could not be identified (audit §2.1). Record, from the Dashboard:

- the **email** signed in at <https://supabase.com/dashboard> right now (is it the old or the new account?);
- that account's **role** in `Dashboard DataBase` (Owner / Administrator / Developer);
- whether you can **still sign in** to the account that created Stockwise.

*Why it blocks everything:* transfer requires **Owner of the source organization**; promoting a member
requires an Owner to do it; and Free organizations are weakly recoverable if the Owner account is lost
(no billing records to verify ownership against — Supabase docs, `requirements` §"Recover access to the
Owner account").

### D-2 — Which route? **BLOCKING**

| Route | Choose it if | Cost |
|---|---|---|
| **A — hand over `Dashboard DataBase`** (recommended) | You want Stockwise to stay exactly where it is, and you still control the old account | Free. No data movement, no env change, no transfer checks |
| **B — transfer Stockwise to a new organization** | You want Stockwise isolated from `StudyBud` / `Dashboard Project` | Free if the checks pass; possible Free-project-limit friction |
| **C — change the account's email** | The real goal is "my email is on the account" and the intended email is not already used by another Supabase account | Free. Identity only |
| **D — rebuild in a new project** | Ownership of the old project is unrecoverable | Requires a data migration, auth-user re-mapping and env changes in two Vercel environments |

Default recommendation: **A**, optionally combined with **C**.

### D-3 — What happens to `Dashboard Project` and `StudyBud`? **NEEDED BEFORE EXECUTION (Route A only)**

They share the organization with Stockwise (one active, one paused). A handover transfers control of all
three. Options: hand over everything; move the other two to a different organization first; or leave them
where they are and accept shared administration.

### D-4 — Who performs the Dashboard steps? **NEEDED BEFORE EXECUTION**

Promotion/invitation, transfer confirmation and account email change are all **user-only** actions
(the agent has no authorised write access, and this task explicitly forbids them). Confirm whether you
will do them yourself following `SUPABASE_TRANSITION_RUNBOOK.md`, or whether a later session should be
authorised to run the CLI-safe checks in runbook §5 only.

### D-5 — Accept the auth-configuration drift, or plan a fix? **CAN DEFER**

The repository's `supabase/config.toml` sets `enable_signup = false` and disables the email provider,
while the **live** project reports `disable_signup: false` with email enabled. That file describes a
local stack and is not applied to the cloud project — but it means the repo's stated posture and the
deployed reality differ. For a single-shop app whose accounts are provisioned by an admin script, live
signup being open is worth closing. This is a **separate, deliberate change**, out of scope for the
transition; decide whether to schedule it.

### D-6 — Keep the disposable test accounts? **CAN DEFER**

`auth.users` holds exactly 4 synthetic accounts on `@stockwise.test`, all email-confirmed, none banned.
They are useful for RLS/preview testing and harmful in a real deployment. Decide whether they stay for
Phase 2 development or are removed before any real user is created.

---

## 2. Actions that only the account owner can perform

Nothing in this list was done. Each is a Dashboard action behind the Supabase login.

| # | Action | Required role | Free-plan availability |
|---|---|---|---|
| 1 | Sign in and read the account email + org role | any member | yes |
| 2 | Invite the intended account as **Owner**, or promote an existing member to Owner | **Owner** of the org | **yes, via Dashboard** (Management API promotion needs Team/Enterprise) |
| 3 | Accept the invitation | recipient | yes |
| 4 | Transfer the project (Route B) | **Owner** of the source org **and** whole-org role in the target | yes (checks apply) |
| 5 | Change the account email (Route C) | account holder, with access to both mailboxes | yes |
| 6 | Leave the organization / remove the old member | Owner, or the member themself | yes |
| 7 | Read the transfer check panel (blockers list) | Owner | yes — read-only, safe to inspect |
| 8 | Take a logical backup before any change | DB credentials | yes (manual dump is the only backup on Free) |

---

## 3. Plan and billing limitations (verified against current docs)

| Question | Answer | Effect |
|---|---|---|
| Is **Pro** required to add a second Owner on a Free organization? | **No** — Dashboard invitation/promotion works on Free; only the Management API path requires Team/Enterprise | Pro is not needed for Route A |
| Is **Pro** required for a Free→Free project transfer? | **No** — explicitly supported; blocks are usage restriction, overdue invoices, project limit, GitHub connection, project-scoped roles | Pro is not needed for Route B *in principle* |
| When *would* Pro become necessary? | (a) source org under a **Free usage restriction** and you need to transfer now; (b) target Owner/Administrator already exceeds the **2 active Free projects** limit and cannot be demoted to Developer; (c) you insist on API-driven Owner promotion | Contingency only — none of these is inherent to consolidating accounts |
| Does Free have backups? | **No** — Backups page is empty and PITR is a paid add-on | Manual `db dump` before any change is mandatory (runbook §1.1) |
| Can the region change? | **No** — a transfer keeps the region | Stockwise stays in Singapore `ap-southeast-1` |

**Bottom line: a Pro subscription is not genuinely necessary for this consolidation.** The only
Free-plan constraint that could realistically bite is the 2-active-project limit, and Route A avoids it
entirely because the project never moves.

---

## 4. Unresolved risks

| # | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| R-1 | The CLI session is the **old** account and the "new" account has no organization yet | Medium — the single-org evidence is consistent with both readings | Route A needs an invitation first | D-1 resolves it in one dashboard visit |
| R-2 | The previous account cannot be signed into | Unknown | Routes A–C close; Free recovery is weak per Supabase docs | Confirm **now**, while access still exists; take the backup regardless |
| R-3 | The intended email already belongs to another Supabase account | Unknown | Route C unavailable without deleting that account | Check Account Settings before scheduling anything |
| R-4 | Free project limit (2 active) blocks Route B | Medium (`Dashboard DataBase` already has 2 active) | Transfer panel refuses | Pause/remove a project, demote a member to Developer, or use Route A |
| R-5 | Free usage restriction on the source org | Low (org is ~1 day old) | Blocks Free→Free transfer, and it persists after usage drops | Dashboard banner check; upgrade for the window if truly needed |
| R-6 | A hidden blocker is present (GitHub connection, project-scoped role, branch, log drain, advanced MFA, pipeline) | Low | Transfer panel refuses | Read the panel's blocker list **before** committing anything |
| R-7 | Leaving the old organization deletes snippets/reports/Log Explorer queries | Certain if such content exists | Irreversible loss | Copy them before leaving (runbook A-3) |
| R-8 | Signup drift (D-5) means anyone can create an auth user against the live project | Medium — live `disable_signup: false` | Unwanted accounts in `auth.users`; RLS still blocks data, since `user_account` rows are required | Schedule the config change as its own task |
| R-9 | `supabase/config.toml`, `.temp/project-ref` or Vercel env vars get "helpfully" updated during a transition | Low | Unnecessary risk to a working deployment | Runbook §7 "do not" list; verify §5 V-2/V-7 |
| R-10 | Phase 1.5 preview deployment is still blocked by the Vercel team-access issue | Certain (carried over) | Not a Supabase risk, but it blocks deployed-preview verification after any change | Unrelated blocker; resolve separately |

---

## 5. What would make this plan need revision

- If D-1 shows the intended account is **already an Owner** → no route is needed at all; only cleanup
  (remove the old account) and verification remain. The five documents stay valid as evidence.
- If the previous account is **lost** → this plan becomes Route D plus a support escalation, and the
  preservation inventory becomes a rebuild checklist.
- If the organization turns out to be on **Pro** → the Free-plan constraint table is moot; the rest of the
  plan is unchanged.

---

## 6. Approval block

| # | Approval needed | Status |
|---|---|---|
| 1 | Confirm the signed-in account and its organization role (D-1) | ☐ pending user |
| 2 | Choose the route (D-2) | ☐ pending user |
| 3 | Decide `Dashboard Project` / `StudyBud` disposition (D-3) | ☐ pending user |
| 4 | Confirm who performs the Dashboard steps (D-4) | ☐ pending user |
| 5 | Authorise the pre-change backup (runbook §1.1) | ☐ pending user |
| 6 | Authorise the transition itself (execute the runbook) | ☐ **not requested, not granted** |

Until items 1–6 are ticked by the user, the correct state of this project is: **audited, inventoried,
planned — unchanged.**

---

# ADDENDUM — checkpoint 2026-12-04

This addendum **supplements** the decisions above. Nothing in the original sections was rewritten or
removed; where new evidence changes a prior conclusion, it says so explicitly in §A-9.

Status vocabularies used: **VERIFIED** · **NOT VERIFIED** · **REQUIRES USER CONFIRMATION** ·
**RECOMMENDED** · **NOT EXECUTED**.

## A-1. Report commit

| Item | Value |
|---|---|
| Commit | **`9128062`** — `docs(supabase): add account transition audit and preservation inventory` |
| Branch | `phase-1.5-final-review` (parent `25620c2`) |
| Contents | the five audit documents only (5 files, +940 lines) — **VERIFIED** |
| New documents from this checkpoint | `SIGNUP_CONFIGURATION_REVIEW.md`, `ACCOUNT_AND_ORGANIZATION_ACCESS_REVIEW.md`, `ORGANIZATION_HANDOVER_OPTIONS.md`, `PRESERVATION_AND_RECOVERY_PLAN.md`, this addendum — **not yet committed** (no commit was authorised for them) |

## A-2. Signup recommendation

| Item | Decision |
|---|---|
| Finding | The app has **no** registration UI, route or `signUp` call; provisioning is the service-role script. The live project nevertheless has `disable_signup: false` — signup is **open**. A self-registered user would obtain no data (no `user_account` row, no INSERT policy, RLS helpers false) |
| Classification | **accidental drift by omission** — `config.toml` is a local-stack description; `supabase config push` was never part of the workflow, so the cloud kept its default |
| Recommendation | **RECOMMENDED:** turn public signup **off** on the live project (one Dashboard toggle: Authentication → Sign In / Providers → Email → *Allow new users to sign up*). **Do not** use `supabase config push` — it would also try to apply `[auth.email] enabled = false` and the localhost Site URL, breaking sign-in |
| Safety | No current flow depends on signup: password sign-in, password recovery, Admin API provisioning and future admin invites are all unaffected |
| Approval | **REQUIRES USER CONFIRMATION** — and recommended to be done **separately** from the ownership handover |
| Executed? | **NOT EXECUTED** (no live Auth change, no config change) |

## A-3. New intended account

| Question | Status |
|---|---|
| Signed-in Dashboard email | **REQUIRES USER CONFIRMATION** (CLI has no `whoami`; credential not on disk; decoding it was forbidden) |
| Is it the intended account | **REQUIRES USER CONFIRMATION** |
| Its organization(s) | **VERIFIED** only in the aggregate: the CLI session sees **exactly one** organization, `Dashboard DataBase` — so if the session is the intended account, it is already a member there |
| Its organization role | **REQUIRES USER CONFIRMATION** (at least Developer-equivalent read, because it lists projects) |
| Its plan / active-project limit | Plan **REQUIRES USER CONFIRMATION**; documented limit **VERIFIED** (2 active Free projects per Owner/Administrator, paused excluded, skipped for members of both orgs) |
| Can it access the Stockwise organization | **VERIFIED** — yes (access ≠ ownership) |

## A-4. Old Stockwise account

| Question | Status |
|---|---|
| Can the user still sign in | **REQUIRES USER CONFIRMATION** (decisive blocker) |
| Its role | **REQUIRES USER CONFIRMATION** |
| Is it the current Owner | **REQUIRES USER CONFIRMATION** (Supabase assigns Owner on organization creation — **VERIFIED** rule, unobserved here) |
| Org settings + member management | Only an **Owner** can update org settings, add/remove Owners, or transfer projects out — **VERIFIED** (permission matrix); whether this account has that right **REQUIRES USER CONFIRMATION** |
| If lost | Support *"can't transfer a project"* and *"doesn't decide ownership disputes"*; a Free org has no billing records, so recovery is weak — **VERIFIED** |

## A-5. Organization ownership status

| Item | Status |
|---|---|
| Organization exists and owns Stockwise | **VERIFIED** (`alqjvzjoijoivswzlllm`, `Dashboard DataBase`) |
| Who holds Owner | **REQUIRES USER CONFIRMATION** |
| Members / pending invitations | **REQUIRES USER CONFIRMATION** |
| Plan / usage restriction / overdue invoices | **REQUIRES USER CONFIRMATION** |
| Multiple Owners permitted; at least one required | **VERIFIED** (docs) |

## A-6. Recommended route

**RECOMMENDED — Route A: organization ownership handover**, optionally preceded by **Route C** if the real
objective is that a single email owns everything.

Supporting rules (**VERIFIED**, `ORGANIZATION_HANDOVER_OPTIONS.md` §1): Free-plan invitations work; several
Owners are allowed; only an Owner can add an Owner; the invitation must be **accepted** and the organization
must keep an Owner, so the old Owner **cannot** leave immediately after inviting. Free → no Pro needed.

**Route B** (project transfer) is documented and technically eligible but **not recommended for this goal** —
it adds transfer checks and an Auth restart without changing anything Stockwise needs. **Route D** (rebuild)
remains last resort.

**NOT EXECUTED:** no invite, promotion, demotion, removal or transfer was performed.

## A-7. Impact on the three projects under Route A

| Project | Impact |
|---|---|
| **Stockwise** `jeqjkmeqailzmqngqqln` | none to the project itself: ref, URL, anon/service_role keys, JWT secret, data, auth users, region unchanged (**VERIFIED** docs) |
| **Dashboard Project** `claeepcfpnmtxgfrgjuv` (active) | ownership passes to the new Owner; project untouched |
| **StudyBud** `rrqnmuynchamexhnvgkz` (paused) | ownership passes; stays paused; does not count toward the Free 2-active limit |

Consequence: Route A hands over **all three** projects. If that is unwanted → move the other two first, or
choose Route B.

## A-8. Backup prerequisites (all **NOT EXECUTED**)

1. **No backup exists. No restore has been tested** (`PRESERVATION_AND_RECOVERY_PLAN.md` §1–2).
2. Free has **no managed backups and no PITR** — the manual dump is the only recovery capability.
3. Required before any change: `db dump --role-only`, `--schema public`, `--data-only`; verify **20 tables,
   31 policies, 9 functions**; confirm identity/`setval` values; store outside the repo, never commit.
4. **Cannot be backed up at all:** password hashes, live sessions, managed backups, PITR.
5. **Manual export before the old Owner leaves:** SQL snippets, custom reports, Log Explorer queries — they are
   **permanently deleted** on leaving the organization.
6. **Dashboard-only, must be screenshotted:** auth configuration (Site URL, redirect allow-list, templates,
   SMTP, JWT expiry, signup flag), integrations, webhooks, cron, Realtime settings, Edge Functions, org
   plan/members/billing.
7. **Nothing to preserve in Storage:** 0 buckets (**VERIFIED**).

## A-9. New evidence versus the first audit — what changed, what did not

| Prior statement | New evidence | Effect |
|---|---|---|
| "Signup drift is worth closing; schedule it" | No registration UI/route/`signUp`; provisioning is admin-API only; drift caused by never running `config push` | **Conclusion strengthened** — now a concrete one-toggle recommendation with a documented blast radius, instead of a general note |
| "Pro is not necessary" | Adds: only **Dashboard** Owner promotion is Free; API promotion needs Team/Enterprise; Read-Only/No-access and project-scoped roles are Team/Enterprise only | **Confirmed**, with the precise Free/paid boundary |
| "Multiple owners allowed / at least one required" was implied by a docs footnote | Direct quote: *"Each Supabase organization must have at least one owner"*; invites **expire in 24 h**; invitation must be **accepted** before the old Owner can leave | **New constraint** — the handover cannot be finished in one step |
| Route A viability on Free | *"In the organization's team settings, invite the recipient as an Owner, or promote a member to Owner"* (Dashboard path) | **Confirmed** |
| Identity "REQUIRES DASHBOARD CONFIRMATION" | Re-checked every safe surface: still unprovable without exposing a credential | **Unchanged** |
| Org/project state | Re-verified at this checkpoint: same single org, same three projects, same regions/statuses/link | **Unchanged, stable** |
| Backup posture | `supabase db dump` flags confirmed (`--remote`, `--schema`, `--data-only`, `--role-only`, `--use-copy`) | **Method verified**, still **NOT EXECUTED** |

## A-10. Remaining blockers

| # | Blocker | Owner of the blocker |
|---|---|---|
| B-1 | The signed-in account and its org role are unknown | user (Dashboard) |
| B-2 | Whether the old account is still reachable is unknown — gates Routes A/B entirely | user |
| B-3 | Organization plan and Free usage-restriction state unknown (Route B only) | user |
| B-4 | `Dashboard Project` / `StudyBud` disposition undecided | user |
| B-5 | Signup toggle decision pending | user |
| B-6 | No backup created; none may be created without authorisation | user |
| B-7 | Unrelated carry-over: Vercel preview deploy blocked by team access (`TEAM_ACCESS_REQUIRED`), so no deployed-preview verification of the app exists yet | user / Vercel admin |

## A-11. Exact actions requiring user approval

| # | Action | Where | Authorised? |
|---|---|---|---|
| 1 | Confirm signed-in email, org role, plan, member list | Dashboard → Account / Org → Team / Billing | ☐ no |
| 2 | Choose the route (A recommended, optional C first) | decision | ☐ no |
| 3 | Create the pre-change dump and record key fingerprints | CLI (partnered with the user) | ☐ no |
| 4 | Copy SQL snippets / reports / Log Explorer queries | Dashboard | ☐ no |
| 5 | Invite or promote the intended account to **Owner** | Dashboard → Team | ☐ no |
| 6 | Accept the invitation as the intended account | Dashboard | ☐ no |
| 7 | Set the organization billing email | Dashboard → Billing | ☐ no |
| 8 | **Leave team** from the old account (after V-1…V-9 pass) | Dashboard → Team | ☐ no |
| 9 | Turn public signup off (separate change) | Dashboard → Authentication | ☐ no |
| 10 | Commit these four new reports + this addendum | git | ☐ no |

**No live configuration or ownership change is authorised by this checkpoint.**

---

# ADDENDUM 2 — rebuild decision (2026-12-04)

## A-12. Previous account is unrecoverable → rebuild authorised

| Item | Status |
|---|---|
| The account that created `Dashboard DataBase` and Stockwise is **no longer accessible** | **REQUIRES USER CONFIRMATION** as stated; treated as given for this task |
| Routes A (handover), B (transfer) and C (email change) | **NOT AVAILABLE** — all three require Owner access to the source organization |
| Route D (rebuild) selected by the user | **RECOMMENDED / AUTHORISED** for infrastructure only; frontend, GitHub repo, Vercel project, Figma reference, ERD/UML/requirements and all planning documents are preserved untouched |
| Approved SQL remains the source of truth | **VERIFIED** — 5 migrations, checksums pinned in `REBUILD_SOURCE_AUDIT.md` |

## A-13. Phase C blocker — Free project limit (current state)

| Item | Status |
|---|---|
| Organization | `Dashboard DataBase` (`alqjvzjoijoivswzlllm`) — **VERIFIED**, the only organization visible; no substitution made |
| Plan | **Free** — proven by the platform's `entitlement_required` / `free_project_limit` refusal |
| Active projects | 2 (`Dashboard Project`, `Stockwise`); `StudyBud` paused and uncounted |
| Free slot available | **No** — member **`boroZ-blip`** is at the 2-project limit |
| Replacement project created | **NOT EXECUTED** — `supabase projects create` returned exit 1, nothing created, no link, no migration push, no env change |
| Remedies allowed by the brief | none: upgrade **forbidden**, deleting the old project **forbidden**, pausing is a change to a project the brief protects |
| Required user decision | **REQUIRES USER CONFIRMATION** — pause the old `Stockwise` project (recommended: it is already unreachable and is being replaced; data retained, reversible) or another explicit way to free a slot |
| Phases D–H | **NOT STARTED** — they depend on Phase C |

**No ownership, member, plan, project, Auth, migration, environment or deployment change was made.** Pausing, deleting or upgrading any project requires explicit user authorisation.

---

# ADDENDUM 3 — rebuild executed (2026-12-04)

Supersedes the blocked state in A-13. Full detail in `SUPABASE_REBUILD_REPORT.md`; source record in `REBUILD_SOURCE_AUDIT.md`.

## A-14. Outcome

| Item | Result | Status |
|---|---|---|
| Blocker from A-13 | Resolved by the **user pausing the old project in the Dashboard** (the CLI has no pause subcommand). Data retained, project recoverable | **VERIFIED** |
| Replacement project | **`stockwise` / `tvrvduanettzwuqgttoo`**, organization `alqjvzjoijoivswzlllm`, region `ap-southeast-1` (Singapore), **Free plan**, `ACTIVE_HEALTHY` | **VERIFIED** |
| Display-name deviation | `Stockwise` was unavailable (held by the paused original); created as `stockwise`. Cosmetic only | **REQUIRES USER CONFIRMATION** if exact capitalisation matters |
| Schema | 5 migrations applied, byte-identical (`db push --remote`, dry-run first); remote history **5/5** | **VERIFIED** |
| Objects | 20 tables · 29 FKs · 14 CHECKs · 57 indexes · 9 functions · 3 triggers · 31 policies · RLS 20/20 · `anon` grants 0 · `authenticated` grants 28 · `user_account → auth.users` FK present | **VERIFIED** |
| Reference data | 4 roles + cash/e-wallet | **VERIFIED** |
| Auth | email/password enabled, **public signup disabled** (`disable_signup=true`), email confirmations on, Site URL `http://localhost:3000`, redirects localhost + `https://*-boro-z.vercel.app/**` | **VERIFIED** |
| Auth config method | `config push` from a **temporary out-of-repo config** declaring only Auth keys; the repo `config.toml` was never pushed (it declares `[auth.email] enabled = false`, which would break sign-in) | **VERIFIED** |
| Test users | 4 synthetic `@stockwise.test` accounts recreated and mapped to `user_account`; old hashes/sessions **not** migrated (impossible) | **VERIFIED** |
| Existing suite | `node scripts/verify-phase1.mjs` → **32/32 PASS** | **VERIFIED** |
| App-level | anonymous `/dashboard` → 307 `/login`; Owner session → 200 with role + 5 tabs; `/login` authenticated → 307 `/dashboard`; Cashier `/reports` → restriction card; logout 204 | **VERIFIED** locally |
| Env | `.env.local` 4 values replaced (names unchanged); Vercel **Preview + Production** URL + anon replaced, verified by `env pull` and the JWT `ref` claim | **VERIFIED** |
| Deployed preview | **NOT EXECUTED** — Vercel deploys remain blocked by the pre-existing `TEAM_ACCESS_REQUIRED` issue | **NOT VERIFIED** |
| Old project | Paused, **not deleted**, no destructive operation performed | **VERIFIED** |
| Frontend / repo / Figma / ERD / reports | Unmodified; `git diff HEAD` empty for `src/`, `supabase/migrations/`, `vercel.json`, `design-reference/` | **VERIFIED** |

## A-15. Decisions and approvals still outstanding

| # | Item | Status |
|---|---|---|
| 1 | Deploy a preview once the Vercel team-access issue is cleared, then re-run the app checks against the deployed origin | **REQUIRES USER CONFIRMATION** (blocked externally) |
| 2 | Set the real Site URL / redirect URLs when a domain or stable origin exists | **REQUIRES USER CONFIRMATION** |
| 3 | Fix the repo `supabase/config.toml` (`[auth.email] enabled` should be `true`; keep `enable_signup = false`) so nobody pushes a sign-in outage later | **RECOMMENDED** |
| 4 | Decide the fate of the paused old project `jeqjkmeqailzmqngqqln` (archive or delete later) — deleting is irreversible | **REQUIRES USER CONFIRMATION** |
| 5 | Rotate `SEED_TEST_USER_PASSWORD` (fixture password carried over from the old environment) | **RECOMMENDED** |
| 6 | Commit the rebuild reports (`SUPABASE_REBUILD_REPORT.md`, `REBUILD_SOURCE_AUDIT.md`, this addendum, plus the four checkpoint reports still uncommitted) | **NOT EXECUTED** — no commit was authorised in this task |

## A-16. Paths deliberately closed

Route A (handover) and Route B (transfer) are now **moot**: the new project is owned outright by the accessible account within the existing organization, so no ownership change is needed. The old project remains only as a paused archive. Route C (email change) is no longer relevant.

**Unresolved product decisions remain untouched** (multiple payments per sale, duplicate `payment_method_id`, per-method provider fields, cash change, chat deletion, offline sync), and the AI-assisted sale rule is preserved: a human confirms every proposed sale, and no AI write path exists.
