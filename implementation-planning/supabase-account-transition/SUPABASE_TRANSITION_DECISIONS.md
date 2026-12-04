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
