# STOCKWISE — Preservation and Recovery Plan

**Date:** 2026-12-04 · **Mode:** planning only.
**Backup status: NO BACKUP HAS BEEN CREATED. NO RESTORE HAS BEEN TESTED.** This document deliberately does not
claim either. Nothing below was executed.

---

## 0. Why this plan exists even though Route A moves nothing

An organization handover changes **who administers** the project; it does not copy, move or restart anything
(**VERIFIED**: a transfer keeps database, auth users, storage, functions, cron, Realtime, ref, URL, keys, JWT
secret, region). So there is no migration to prepare for.

The backup exists for a different reason: **Stockwise is on a Free organization, and Free organizations have
no managed backups and no point-in-time recovery** (**VERIFIED** in docs). If the wrong project were deleted,
a key rotated by mistake, or data damaged during any part of this work, there is **no platform-side undo**.
The dump plan is the only recovery capability that exists.

---

## 1. Status vocabulary used in this plan

| Term | Meaning |
|---|---|
| **Verified backup capability** | the *method* is known to work for this project type |
| **Backup actually created** | a file exists, was produced in this session/task, and its integrity was checked |
| **Restoration tested** | a restore was performed into a scratch database and compared |
| **Premium-only** | not available on the Free plan at all |

---

## 2. Capability matrix — what can and cannot be preserved

| # | Asset | Free-plan capability | Backup created? | Restore tested? | Status |
|---|---|---|---|---|---|
| 1 | Schema (tables, FKs, CHECKs, indexes, **RLS policies**, triggers, functions) | `supabase db dump --schema public` / `pg_dump` | **No** | **No** | **Verified capability, NOT CREATED** |
| 2 | Table data (roles, payment methods, `user_account`, business tables) | `supabase db dump --data-only` (or `--use-copy`) | **No** | **No** | **Verified capability, NOT CREATED** |
| 3 | Sequence / identity current values | included in the dump only if data + `setval` are dumped; verify explicitly | **No** | **No** | **NOT CREATED, needs explicit check** |
| 4 | Cluster roles / grants | `supabase db dump --role-only` | **No** | **No** | **Verified capability, NOT CREATED** |
| 5 | Managed backups (scheduled) | **Premium-only** on Free — Backups page empty | **No** | **No** | **Premium-only / NOT AVAILABLE** |
| 6 | PITR / physical restore | **Premium-only** add-on | **No** | **No** | **Premium-only / NOT AVAILABLE** |
| 7 | `auth.users` (emails, ids, metadata, confirmation state) | Admin API list (`GET /auth/v1/admin/users`) — metadata only | **No** | **No** | **Verified capability (metadata only), NOT CREATED** |
| 8 | **Password hashes** | **not exportable** through supported tooling (`auth.users.encrypted_password` is never returned by the API and is not in a public-schema dump) | **No** | **No** | **NOT POSSIBLE** — rebuild would require password resets |
| 9 | Live auth **sessions** / refresh tokens | not exportable; a restore invalidates them | **No** | **No** | **NOT POSSIBLE** |
| 10 | Auth **configuration** (site URL, redirect allow-list, templates, SMTP, JWT expiry, signup flag) | Dashboard-only; must be **screenshotted / transcribed** | **No** | **No** | **MANUAL EXPORT REQUIRED** |
| 11 | API keys + JWT secret | re-readable from the Dashboard (Owner/Admin) — must never be committed | **No** | n/a | **Re-obtainable, not backed up** |
| 12 | Storage buckets / objects | `0 buckets, 0 objects` today | n/a | n/a | **VERIFIED empty — nothing to preserve** |
| 13 | Edge Functions + secrets | none in repo; live list unverified | **No** | **No** | **REQUIRES DASHBOARD CONFIRMATION** |
| 14 | Realtime configuration | no app usage (`0` matches for `.channel(`) | n/a | n/a | **REQUIRES DASHBOARD CONFIRMATION** for live settings |
| 15 | Webhooks / cron / integrations | Dashboard-only | **No** | **No** | **REQUIRES DASHBOARD CONFIRMATION** |
| 16 | **Dashboard content** (SQL snippets, custom reports, Log Explorer queries) | **deleted when the old account leaves the organization** | **No** | **NOT RECOVERABLE** | **MANUAL EXPORT REQUIRED — irreversible** |
| 17 | Organization membership/roles/plan/billing | Dashboard-only; re-established by the handover itself | n/a | n/a | **REQUIRES DASHBOARD CONFIRMATION** |
| 18 | Application configuration (env **names**, project ref, CLI link, Vercel vars) | files + `vercel env ls` | n/a | n/a | **VERIFIED present** (names only; values not read) |
| 19 | Migration history | `supabase_migrations.schema_migrations`, already 5/5 in sync | n/a | n/a | **VERIFIED in sync** |

---

## 3. Pre-transition checklist

Every item is **NOT EXECUTED**. Ordered so that each step's output is the next step's safety net.

### Phase A — record the baseline (30 min)

| # | Step | Exact action (NOT EXECUTED) | Evidence | Status |
|---|---|---|---|---|
| A-1 | Snapshot platform state | `npx supabase orgs list`, `npx supabase projects list`, `cat supabase/.temp/project-ref` | text output saved outside the repo | NOT EXECUTED |
| A-2 | Snapshot migration history | `npx supabase migration list --remote` | 5 rows, local = remote | NOT EXECUTED |
| A-3 | Snapshot schema surface | `GET /rest/v1/` → 20 definitions | count + names | NOT EXECUTED |
| A-4 | Snapshot auth users | Admin API list → count, ids, emails, `email_confirmed_at` | CSV outside repo (contains emails — do **not** commit) | NOT EXECUTED |
| A-5 | Snapshot auth **configuration** | Screenshot: Sign In/Providers, URL Configuration (Site URL + redirects), Email Templates, SMTP, JWT expiry, signup toggle | images outside repo | NOT EXECUTED |
| A-6 | Snapshot integrations/services | Screenshots: Integrations, Database → Webhooks, Cron, Realtime, Storage, Edge Functions | images outside repo | NOT EXECUTED |
| A-7 | Snapshot organization | Team members + roles, pending invitations, plan, billing email, usage restrictions | images outside repo | NOT EXECUTED |
| A-8 | Key fingerprints | `printf %s "$KEY" \| sha256sum` for anon + service_role | two hex strings | NOT EXECUTED |
| A-9 | Env **names** (never values) | `.env.local`/`.env.example` name list; `vercel env ls --environment preview` / `production` | name lists | NOT EXECUTED |

### Phase B — create the backup (15 min)

| # | Step | Exact action (NOT EXECUTED) | Notes |
|---|---|---|---|
| B-1 | Roles | `npx supabase db dump --role-only --remote -f backup/roles.sql` | `--remote` targets the linked project; the DB password is supplied via `SUPABASE_DB_PASSWORD` or `--password`, never in the repo |
| B-2 | Schema | `npx supabase db dump --schema public --remote -f backup/schema.sql` | includes tables, FKs, CHECKs, indexes, **RLS policies**, triggers, functions |
| B-3 | Data | `npx supabase db dump --data-only --schema public --remote -f backup/data.sql` | roles, payment methods, `user_account` |
| B-4 | Integrity | `grep -c 'CREATE TABLE' backup/schema.sql` → **20**; `grep -c 'CREATE POLICY' backup/schema.sql` → **31**; `grep -c 'CREATE FUNCTION'` → **9** | proves the dump is complete, not just non-empty |
| B-5 | Identity values | confirm `ALTER TABLE … RESTART WITH` / `setval` statements are present, or record `last_value` per table | otherwise a restore would reissue ids |
| B-6 | Store safely | outside the repo, e.g. an encrypted archive off-machine; **never commit**; delete when the transition is finished and verified | dumps contain data and emails |

### Phase C — handover or transfer

Follow `ORGANIZATION_HANDOVER_OPTIONS.md` §2 (Route A) or the runbook §3 (Route B). Not repeated here.

### Phase D — verify

Run `ORGANIZATION_HANDOVER_OPTIONS.md` §4 V-1…V-9. Also re-read §2 rows 1–2 of this file and compare against
the Phase A snapshots (same 20 tables, same 31 policies, same 4 auth users, same key fingerprints).

### Phase E — close out

| # | Step | Status |
|---|---|---|
| E-1 | Keep the old account dormant for an agreed period | NOT EXECUTED |
| E-2 | Delete the local backup once the transition is verified (it holds data) | NOT EXECUTED |
| E-3 | Record the handover date + who performed each step in the runbook's execution table | NOT EXECUTED |

---

## 4. Effect on the other two projects in the organization

| Project | Current state | Effect of Route A (org handover) | Effect of Route B (Stockwise transfer) |
|---|---|---|---|
| **Stockwise** `jeqjkmeqailzmqngqqln` | active, linked | none (ref/keys/region/data unchanged) | moves; Auth restarts; Free target may remove paid-only features |
| **Dashboard Project** `claeepcfpnmtxgfrgjuv` | active, Tokyo | ownership passes to the new Owner; project itself untouched | untouched, stays with the old organization |
| **StudyBud** `rrqnmuynchamexhnvgkz` | **paused**, Sydney | ownership passes; stays paused; a paused project does **not** count toward the Free 2-active-project limit | untouched |

Two consequences worth stating plainly:

1. **Route A gives the new Owner full control of all three projects.** If `Dashboard Project` or `StudyBud`
   hold anything you do not want to hand over, move them first or accept the handover knowingly.
2. **Pausing is not deletion.** `StudyBud` being paused does not protect it from being deleted by a wrong
   click by a new Owner — and on Free there is no backup for it either. Its own preservation is out of scope
   here, but it is the project with no recent attention.

---

## 5. Recovery paths (what to do if something goes wrong)

| Failure | Recovery | Limits |
|---|---|---|
| Data damaged | restore `backup/schema.sql` + `backup/data.sql` into the project (or a scratch project) | no PITR on Free; the dump is as fresh as its creation time |
| Wrong member promoted | an Owner demotes/removes them | requires another Owner to remain |
| Old Owner left too early | new Owner re-invites the old account | snippets/reports deleted on leaving are **gone** |
| Handover done on the wrong organization | nothing to undo; ownership simply moved — reverse it with another handover | both sides must still be reachable |
| Auth users lost (Route D or a mistaken reset) | re-create via `scripts/seed-test-users.mjs` for the 4 fixtures; real users would need password resets | **hashes cannot be restored from any export** |
| Keys leaked or rotated by mistake | rotate in Dashboard, then update Vercel Preview **and** Production and `.env.local`, redeploy | out of scope for this task; treat as a separate incident |
| Old account lost before handover | support escalation; Free orgs may be unrecoverable; fall back to Route D with the Phase B dump | days of delay, no guarantee |

---

## 6. What this plan explicitly does not claim

- It does **not** claim a backup exists. None was created; the brief forbids it in this task.
- It does **not** claim a restore has been tested. None was.
- It does **not** claim password hashes can be preserved by any means.
- It does **not** claim the live Edge Functions, webhooks, cron, Realtime or Auth settings are empty — those
  remain **REQUIRES DASHBOARD CONFIRMATION**.
- It does **not** treat the local `supabase/config.toml` as a backup of the cloud Auth configuration. That
  file is a local-stack description and already diverges from live (`SIGNUP_CONFIGURATION_REVIEW.md`).
