# STOCKWISE — Account and Organization Access Review

**Date:** 2026-12-04 (checkpoint at commit `9128062`) · **Mode:** read-only.
**Constraint honoured:** no access token, session credential or secret was decoded, printed or logged; no
privileged/administrative call was attempted to discover a role.

This document re-verifies the platform facts at checkpoint time and states precisely what remains
unprovable from the CLI, with the exact safe procedure that closes each gap.

---

## 1. What can be verified safely (re-run at this checkpoint)

| # | Check | Result | Status |
|---|---|---|---|
| 1 | CLI version | `3.5.0` (project devDependency `^3.5.0`) | **VERIFIED** |
| 2 | CLI session valid | `orgs list`, `projects list` returned real platform data | **VERIFIED** |
| 3 | Organizations visible to the session | exactly **one**: `Dashboard DataBase` (`alqjvzjoijoivswzlllm`) | **VERIFIED** |
| 4 | Projects in that organization | `Stockwise` (`jeqjkmeqailzmqngqqln`, linked ●, ap-southeast-1), `Dashboard Project` (`claeepcfpnmtxgfrgjuv`, ap-northeast-1), `StudyBud` (`rrqnmuynchamexhnvgkz`, ap-southeast-2) | **VERIFIED** |
| 5 | Local link intact | `supabase/.temp/project-ref` = `jeqjkmeqailzmqngqqln`; `linked-project.json` org id = `alqjvzjoijoivswzlllm` | **VERIFIED** |
| 6 | Remote migration history | 5/5 local = remote | **VERIFIED** (previous audit; unchanged, nothing pushed since) |
| 7 | State since the audit | identical org set, identical project set, identical statuses | **VERIFIED** (no change) |

### 1.1 What "the session works" proves about role

`supabase projects list` returning the organization's projects proves the session's account is a
**member of `Dashboard DataBase` with at least read access to organization resources**. Per Supabase's
permission table, **every** role (Owner, Administrator, Developer) can list projects and organization
members. It therefore proves **membership only** — not Owner, not Administrator, not the ability to invite,
promote, transfer or change Auth settings.

> Precise statement: the session is *at least* a Developer-equivalent member. It may be Owner. Nothing
> read in this task distinguishes the two.

---

## 2. New intended account

| Question | Finding | Status |
|---|---|---|
| Signed-in Dashboard account email | The CLI cannot report it (no `whoami`; credential not on disk in `~/.supabase`, `%APPDATA%\supabase`, `%LOCALAPPDATA%\supabase`, `~/.config/supabase`; `SUPABASE_ACCESS_TOKEN` unset). Extracting it would require reading/decoding the live session credential — **not done, by instruction** | **REQUIRES USER CONFIRMATION** |
| Is the session the *intended new* account? | Undetermined | **REQUIRES USER CONFIRMATION** |
| Organization it owns | The session sees exactly one organization. If the session is the intended account, then that account's only organization (owned or joined) is `Dashboard DataBase` — i.e. **it may already be a member of the Stockwise organization** | **REQUIRES USER CONFIRMATION** |
| Its organization role | Not exposed read-only | **REQUIRES USER CONFIRMATION** |
| Its plan and active-project limit | Plan not exposed read-only. Documented rule: Free limits each **Owner/Administrator** to **2 active Free projects**, counted across every Free organization they own or administer; paused projects do not count; the check is skipped for members who belong to **both** organizations when both are Free | Plan **REQUIRES USER CONFIRMATION**; rule **VERIFIED** (docs) |
| Can it access the Stockwise organization? | **Yes** — it is the only organization the session sees, and Stockwise is in it | **VERIFIED** (access ≠ ownership) |

**Why this matters:** if the intended account is *already* a member of `Dashboard DataBase`, Route A needs
only a **promotion** to Owner, not an invitation, and the Free-project-limit check would be skipped for it.
If it is not a member, an invitation is required first. The single-organization evidence is consistent with
both readings, so it cannot settle the question.

---

## 3. Old Stockwise account (the account that created the organization)

| Question | Finding | Status |
|---|---|---|
| Can the user still sign in to it? | Unknown from the CLI | **REQUIRES USER CONFIRMATION** |
| Its organization role | Not exposed read-only | **REQUIRES USER CONFIRMATION** |
| Is it the current organization Owner? | Undetermined. Supabase creates a default organization with the account as **Owner** at signup (**VERIFIED** in docs), and a project's creating account is normally the Owner of its organization — but this was not observed | **REQUIRES USER CONFIRMATION** |
| Does it have access to organization settings and member management? | Follows from the role: only an **Owner** may update organization settings, add/remove **Owners**, or transfer projects out; an Administrator may add/remove Administrators and Developers but **not** Owners; a Developer cannot change organization resources at all | **VERIFIED** (permission matrix) — applicability **REQUIRES USER CONFIRMATION** |
| What if it is lost? | Support must verify ownership, and *"it usually relies on billing records"*; a **Free** organization has none, so *"support might not be able to restore access"*. Support also *"can't transfer a project"* on the owner's behalf and *"doesn't decide ownership disputes"* | **VERIFIED** (docs) — the strongest argument for deciding this **now** |

---

## 4. Why no safe method exists to close these gaps from the CLI

| Attempted approach | Outcome |
|---|---|
| `supabase whoami` | No such command in CLI 3.5.0 |
| Read the token file and decode its claims | Credential **not present** at any documented path; doing this at all would expose a session credential — forbidden |
| `supabase orgs list` / `projects list` | Returns the org and projects, **never** the caller's email or role |
| `supabase projects api-keys` | Would print keys (forbidden) and still would not report a role |
| Management API role lookup (`GET /v2/organizations/{slug}/members`) | Requires an access token; no token is available without exposing it → **would need a privileged read**, out of scope |
| Any write/administrative probe | Forbidden by the stop conditions |

**Conclusion:** role and identity questions are **Dashboard-only** for this project. That is a limitation of
the tooling, not an ambiguity in the evidence.

---

## 5. Safe verification procedure (2 minutes, read-only, no writes)

Sign in at <https://supabase.com/dashboard> **twice** — once per account — and record the following.

### 5.1 As the currently signed-in (CLI) account

| Step | Where | Record |
|---|---|---|
| 1 | <https://supabase.com/dashboard/account> → account/profile email | the **email** |
| 2 | <https://supabase.com/dashboard/org/_/team> → your row | your **role** badge |
| 3 | Same page | full **member list** + any **pending invitations** |
| 4 | <https://supabase.com/dashboard/org/_/billing> | **plan** (Free/Pro), any usage-restriction or overdue-invoice banner |
| 5 | Organization switcher | confirm this is the **only** organization |

### 5.2 As the account that created Stockwise (if it is a different account)

Repeat steps 1–4. If sign-in fails, that is itself the decisive answer: **the previous Owner is
unreachable**, and the plan must pivot to support escalation plus Route D (`ORGANIZATION_HANDOVER_OPTIONS.md` §6).

### 5.3 Interpretation

| Observation | Meaning |
|---|---|
| Both emails are the same account | There is no "old vs new" split — the drift is only about which **email** you want on the account (Route C is the whole task) |
| CLI account is the **new** account **and already a member** | Route A needs only a **promotion to Owner** |
| CLI account is the **new** account, role = Developer | It can read projects but **cannot** invite, promote, transfer or change Auth settings; the old Owner must act |
| CLI account is the **old** account | The new account is not a member yet → Route A starts with an **Owner invitation** from the old account |
| Plan = Free, and you own 2 other active Free projects | Route B's project-limit check is a real risk; Route A is unaffected |

---

## 6. Non-modification statement

No member was invited, removed, promoted or demoted. No project was transferred, created, paused or deleted.
No Auth setting, key, password, environment variable, Vercel setting or GitHub setting was changed. The only
writes in this task are the report files listed in `SUPABASE_TRANSITION_DECISIONS.md` §9 and the single docs
commit `9128062`.
