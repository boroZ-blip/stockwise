# STOCKWISE — Supabase Transition Runbook

**Status: NOTHING IN THIS RUNBOOK HAS BEEN EXECUTED.** Every action below is written for the user (or a
later, explicitly authorised session) to perform. This audit only produced the plan.
**Project:** Stockwise `jeqjkmeqailzmqngqqln` · organization `Dashboard DataBase` (`alqjvzjoijoivswzlllm`).

Legend: **[DASHBOARD]** = done in the Supabase Dashboard UI · **[CLI]** = terminal · **[LOCAL]** = repo ·
**[VERCEL]** = Vercel Dashboard. Each step states what to record as evidence.

---

## 0. Pre-conditions (do not start until all are true)

| # | Condition | How to confirm |
|---|---|---|
| P-1 | You can sign in to the account that owns Stockwise today (the previous account) | Dashboard header shows that email |
| P-2 | You know the intended account's email and can receive mail there | — |
| P-3 | The intended account is **not** already the primary email of the old account, and vice versa (one email = one account) | Account Settings → Preferences |
| P-4 | A route is chosen: A (handover), B (transfer) or C (email change) — see `SUPABASE_TRANSFER_OPTIONS.md` | `SUPABASE_TRANSITION_DECISIONS.md` D-2 signed off |
| P-5 | A maintenance window is agreed if Route B is chosen (a Free→Free transfer has **no** downtime; a paid→Free transfer restarts compute ≈1 min; the Auth service restarts for Free targets) | docs `what-changes` §Downtime |

---

## 1. Pre-transition capture (do this before touching anything)

### 1.1 Backup — currently the only safety net on Free

Free organizations have **no backups and no PITR** (**VERIFIED** in docs), so a manual logical backup is
mandatory before any change.

| # | Action | Command (NOT EXECUTED) | Evidence |
|---|---|---|---|
| 1 | Dump roles/auth schema + public schema + data | `npx supabase db dump --db-url "$SUPABASE_DB_URL" -f backup/roles.sql --role-only` then `--schema public -f backup/schema.sql` then `-f backup/data.sql --data-only` | file sizes + `sha256sum` of each dump, stored outside the repo |
| 2 | Confirm the dump contains 20 tables and the 4 `user_account` rows | `grep -c '^CREATE TABLE' backup/schema.sql` | count = 20 |
| 3 | Note the auth-user count to compare later | Dashboard → Authentication → Users (`4`) | screenshot or note |

> A `--schema public` dump does **not** contain `auth.users` passwords. The only complete copy of auth
> users is the project itself — another reason to prefer Route A/B over Route D.
> Store dumps outside the repository (they contain data); never commit them.

### 1.2 Fingerprints — prove later that nothing changed

Record these **without printing any secret** (hash in place):

| # | What | Command (NOT EXECUTED) | Expected |
|---|---|---|---|
| 1 | anon key fingerprint | `printf %s "$NEXT_PUBLIC_SUPABASE_ANON_KEY" \| sha256sum` | same before/after |
| 2 | service_role key fingerprint | `printf %s "$SUPABASE_SERVICE_ROLE_KEY" \| sha256sum` | same before/after |
| 3 | project ref | `cat supabase/.temp/project-ref` | `jeqjkmeqailzmqngqqln` |
| 4 | migration history | `npx supabase migration list --remote` | 5 rows, local = remote |
| 5 | table count | `GET /rest/v1/` → 20 definitions | 20 |
| 6 | org id + role of both accounts | Dashboard → Organization → Team | written down |

Hashes are safe to store; compare them after the change and delete them when done.

---

## 2. Route A — Organisation handover (recommended)

> Goal: the intended account becomes an Owner of `Dashboard DataBase`; the project is never moved.

| # | Step | Surface | Detail | Evidence to record |
|---|---|---|---|---|
| A-1 | Sign in as the **current Owner** | [DASHBOARD] | Note the email shown — this also settles audit §2 | email + role |
| A-2 | Decide the fate of `Dashboard Project` (active) and `StudyBud` (paused) | [DASHBOARD] | Handover gives the new Owner control of **all three** projects; move them out first if that is not wanted | decision + screenshot |
| A-3 | Save anything you want to keep | [DASHBOARD] | Leaving an org **permanently deletes** SQL snippets (incl. shared), custom reports, Log Explorer queries | note "saved" |
| A-4 | Invite the intended account as **Owner** (or promote it, if already a member) | [DASHBOARD] → Organization → Team | Dashboard supports this on the **Free Plan**; the Management API promotion is not needed | member list screenshot showing two Owners |
| A-5 | Accept the invitation from the intended account's inbox | [DASHBOARD] | Sign in as the intended account | Org visible in its org switcher |
| A-6 | Verify the intended account sees Stockwise | [CLI] as intended account | `npx supabase logout` then `npx supabase login`, then `npx supabase projects list` | Stockwise listed, `ACTIVE_HEALTHY` |
| A-7 | Set the organization billing email to the intended account | [DASHBOARD] → Billing | Otherwise it flips to the remaining Owner when the old one leaves | billing page screenshot |
| A-8 | Leave the organization from the **old** account | [DASHBOARD] → Team → *Leave team* | Do **not** delete the old account yet | Team page shows only the intended account |
| A-9 | Re-run the §3 verification | all | — | filled checklist |
| A-10 | Only after verification: decide whether to keep or delete the old account | [DASHBOARD] | Irreversible | decision recorded |

---

## 3. Route B — Project transfer (only if Stockwise must live in a separate organization)

| # | Step | Surface | Detail | Evidence |
|---|---|---|---|---|
| B-1 | Create the target organization from the intended account | [DASHBOARD] | Free is fine | org id recorded |
| B-2 | Make the intended account an Owner/Administrator of it | [DASHBOARD] | — | role shown |
| B-3 | Invite the old Owner into the target org as **Developer** (needed if you want a single account on both sides) | [DASHBOARD] | *"The Developer role is enough"* for the target side; the transfer itself needs Owner on the **source** side | member list |
| B-4 | Remove blockers: GitHub connection, project-scoped roles and pending invitations | [DASHBOARD] → Integrations / Team | Both **block** a transfer | "no GitHub connection", "no project-scoped roles" |
| B-5 | Read the pre-transfer check panel | [DASHBOARD] → Project → Settings → General → **Transfer project** | Selecting the target org runs every check; the box lists blockers | screenshot of the check result (this is the authoritative answer for the Free-plan questions) |
| B-6 | If the **Free project limit** blocks it: pause/delete one other active Free project, or demote the affected member to **Developer**, or upgrade one org | [DASHBOARD] | The limit counts only Owners/Administrators, and skips members who belong to both orgs | check passes |
| B-7 | If a **Free usage restriction** blocks it: wait for the notice to clear, or upgrade the source org for the transfer window only | [DASHBOARD] → Billing | *"Supabase support can't lift a restriction to allow a transfer"* | restriction banner gone |
| B-8 | Confirm the transfer | [DASHBOARD] | Moves immediately; Auth restarts; compute may change to Nano | project appears under the target org |
| B-9 | Reconnect the GitHub integration if B-4 removed it | [DASHBOARD] | — | integration active |
| B-10 | Re-run §3 verification | all | — | filled checklist |

**Do not** use `POST /v2/projects/{ref}/transfers` unless you have an access token with
`organization_admin_write` and are comfortable with an irreversible API call. The Dashboard panel shows
the same checks **before** you commit, which the API does not.

---

## 4. Route C — Account email change (identity only)

| # | Step | Surface | Detail |
|---|---|---|---|
| C-1 | Confirm the intended email is free | [DASHBOARD] | One email can be primary on only one Supabase account |
| C-2 | Ensure the account has a password | [DASHBOARD] → Account → Security | An OAuth-only account cannot change its email until a password is added |
| C-3 | Change the email under Account Identities and save | [DASHBOARD] → Account → Preferences | — |
| C-4 | Click the confirmation links in **both** mailboxes within the expiry window | mail | Secure email change requires both |
| C-5 | Confirm the new address is the **Primary email** | [DASHBOARD] | If not, select it and save |
| C-6 | Sign in with the new email and re-run §3 | [DASHBOARD]/[CLI] | CLI session may need `logout`/`login` |

---

## 5. Post-transition verification (the acceptance gate)

Run all of these and keep the outputs. Any failure means stop and restore.

| # | Check | Command / action | Pass condition |
|---|---|---|---|
| V-1 | CLI sees the project | `npx supabase projects list` | Stockwise present, `ACTIVE_HEALTHY` |
| V-2 | Local ref unchanged | `cat supabase/.temp/project-ref` | `jeqjkmeqailzmqngqqln` |
| V-3 | Migrations still in sync | `npx supabase migration list --remote` | 5/5 local = remote |
| V-4 | Table surface intact | `GET /rest/v1/` | 20 definitions |
| V-5 | Auth users intact | Admin API count (as in this audit) | 4, all confirmed, none banned |
| V-6 | Storage intact | `GET /storage/v1/bucket` | 0 buckets (unchanged) |
| V-7 | **Keys unchanged** | compare `sha256` from §1.2 | identical fingerprints |
| V-8 | App sign-in works | local `npm run dev`, sign in as `owner@stockwise.test` | dashboard loads, role chip "Owner" |
| V-9 | RLS still enforced | sign in as `cashier@…`, open `/reports` | restriction card, not data |
| V-10 | Deployed preview works | redeploy the branch on Vercel **without** changing env vars | app boots, sign-in works |
| V-11 | Org members correct | Dashboard → Team | only the intended accounts, intended roles |
| V-12 | Plan/usage unchanged as expected | Dashboard → Billing | no surprise upgrade or restriction |

**Nothing about the application needs to change** for Routes A and B: ref, URL, anon key and
service_role key stay the same (**VERIFIED** in `what-changes`). If V-7 fails, the transfer did not go as
documented — stop and investigate before redeploying anything.

---

## 6. Rollback and recovery

| Situation | Recovery | Notes |
|---|---|---|
| Route A: wrong account promoted | Demote or remove that member from Team settings (an org must keep at least one Owner) | Reversible while you still control an Owner account |
| Route A: old account left the org too early | Ask the new Owner to re-invite it | Snippets/reports deleted on leaving do **not** come back |
| Route B: transferred to the wrong organization | Transfer it back — the same checks run again, so the source org must still satisfy them | Not a "one click" undo if a blocker has appeared |
| Route B: an add-on disappeared | Re-add it (IPv4, custom domain) after the fact; PITR/backups need Pro | Free target cannot have them |
| Route C: wrong email | Change it again from the same account (both mailboxes again) | If the old mailbox is lost, this is not reversible without support |
| Data damaged at any point | Restore from the §1.1 dump | Free has no managed backups — the dump is the only net |
| Old account wholly lost before any route | Support escalation (`supabase.help`); Free orgs may not be recoverable — docs state support cannot decide ownership disputes | This is why §1.1 and P-1 exist |

---

## 7. Explicit "do not" list for the executor

- Do not run `supabase link` with a different ref, and do not edit `supabase/config.toml` **or**
  `supabase/.temp/project-ref` by hand — the link is already correct.
- Do not run `db push`, `db reset`, `migration repair` or `gen types` as part of a transition; the
  remote migration history already matches.
- Do not rotate the anon/service_role keys or the database password during the transition. Rotating keys
  would force a Vercel env change in **two** environments and a redeploy — do that as a separate,
  deliberate task if it is ever wanted.
- Do not delete the previous Supabase account until V-1…V-12 pass **and** the new owner has signed in
  twice.
- Do not commit dumps, `.env*` values, access tokens or screenshots of the Team page containing emails
  into the repository.

---

## 8. Execution record (to be filled in by whoever performs it)

| Step | Date/time | Performed by | Result | Evidence link/path |
|---|---|---|---|---|
| P-1…P-5 | | | | |
| 1.1 backup | | | | |
| 1.2 fingerprints | | | | |
| Route ___ step 1 | | | | |
| … | | | | |
| V-1…V-12 | | | | |
