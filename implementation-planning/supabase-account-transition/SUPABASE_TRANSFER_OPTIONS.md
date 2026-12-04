# STOCKWISE — Supabase Transfer Options

**Date:** 2026-12-04 · **Project:** Stockwise `jeqjkmeqailzmqngqqln` · **Mode:** analysis only — nothing below was executed.
**Current situation:** the project lives in organization `Dashboard DataBase` (`alqjvzjoijoivswzlllm`), the session that can see it cannot be identified from the CLI, and the user wants the same GitHub / Vercel / Supabase account to administer it **without** a Pro subscription.

Status legend: **VERIFIED** · **NOT VERIFIED** · **REQUIRES DASHBOARD CONFIRMATION**.
All Supabase rules below are quoted from the current official documentation (fetched during this audit):
`/docs/guides/platform/project-transfer`, `/…/requirements`, `/…/what-changes`, `/…/transfer-ownership`, `/docs/guides/platform/access-control`, `/docs/guides/troubleshooting/change-email-associated-with-supabase-account`.

---

## 0. The one fact that decides everything

Every route below depends on a question the CLI could not answer:

> **Can you still sign in to the Supabase account that created Stockwise (the previous account)?**

- **If yes** → Route A (handover) is available, cheapest and safest. No transfer, no data movement, no Pro.
- **If no** → you are not an Owner of the source organization, and Supabase's own documentation is blunt about the consequence: *"Supabase support can't transfer a project for you and doesn't decide ownership disputes"*, and for a **Free** organization *"support might not be able to restore access"* because there are no billing records to verify against. In that case Routes A–C close and only Route D remains.

This is the first decision in `SUPABASE_TRANSITION_DECISIONS.md` (D-1).

---

## 1. Route A — Hand over the existing organization (recommended)

**Idea:** keep the project exactly where it is; make the intended account an **Owner** of
`Dashboard DataBase`, optionally move the two unrelated projects out of the way, then retire the old
account. No project transfer, no database migration, no new keys, no Vercel change.

**Why it is the safest route**

- A transfer is not needed at all, so none of the transfer checks (Free usage restriction, overdue
  invoices, project limit, GitHub connection, project-scoped roles) can block it.
- The project ref, URL, keys, JWT secret, auth users and connection strings never change
  (**VERIFIED** in `what-changes` §"What stays the same"), so the deployed app and Vercel env vars are
  untouched.
- It is explicitly supported on the **Free Plan**, through the Dashboard: *"In the organization's team
  settings, invite the recipient as an Owner, or promote a member to Owner."* Only the **Management API**
  promotion path requires Team/Enterprise; the Dashboard path does not.

**Prerequisites**

| # | Prerequisite | Status |
|---|---|---|
| A-1 | You can sign in to the account that is **Owner** of `Dashboard DataBase` | **REQUIRES DASHBOARD CONFIRMATION** |
| A-2 | The intended account's email is known and can receive an invitation | **REQUIRES DASHBOARD CONFIRMATION** |
| A-3 | Intended account is either already a member (promote) or not (invite as Owner) | **REQUIRES DASHBOARD CONFIRMATION** — the single-org evidence suggests it may already be a member |
| A-4 | Decision about `Dashboard Project` (active) and `StudyBud` (paused), which share the organization | user decision |

**Risks**

| Risk | Detail | Mitigation |
|---|---|---|
| Blast radius is the whole organization | Handing over `Dashboard DataBase` also hands over `Dashboard Project` and `StudyBud` | Move those two projects to another org first, or accept the handover and keep them |
| Leaving an organization deletes scratch content | Supabase warns that **SQL snippets (incl. shared), custom reports and Log Explorer queries** are permanently deleted when a member leaves | Copy anything needed before the old account leaves |
| Billing email | If the org's billing email is the old account's address, it switches to the remaining Owner on departure | Set the billing email to the new account first |
| Two Owners at once | Both accounts can administer during the overlap | Keep the overlap short; verify the new account signs in and sees the project before the old one leaves |
| Old account deletion | Deleting the old account is irreversible | Leave the organization rather than delete the account until everything is verified |

**Prerequisite-free variant:** if the intended account is **already** an Owner (possible, and worth
checking first — see audit §7), Route A requires **no action at all** beyond removing the old account
later. That is the outcome the single-organization evidence is consistent with.

---

## 2. Route B — Transfer the project into a new organization owned by the intended account

**Idea:** the intended account creates its own organization and Stockwise is transferred into it.

**Current documented rules (all quoted from `/project-transfer/requirements`)**

| Rule | What it says | Applies here |
|---|---|---|
| Source role | *"You're an Owner of the source organization. An Administrator can't transfer projects."* | **REQUIRES DASHBOARD CONFIRMATION** |
| Target role | *"You're a member of the target organization with a role for the whole organization: Owner, Administrator, or Developer."* (Read-only only qualifies on Team/Enterprise) | Satisfied by creating the org yourself |
| Same account both sides | *"You use the same account in both organizations."* SSO and non-SSO accounts with the same email count as **separate** accounts | Must be checked if either account uses GitHub/SSO sign-in |
| GitHub connection | *"The project has no GitHub connection."* | **NOT VERIFIED** — disconnect first if present |
| Project-scoped roles | *"No member and no pending invitation has a project-scoped role on the project."* | **REQUIRES DASHBOARD CONFIRMATION**; re-assignment needs Team/Enterprise afterwards |
| Free→Free usage restriction | A Free org that exceeded quota and is in an **active grace period / service restriction** blocks a Free→Free transfer, and the block *persists* after usage drops | **REQUIRES DASHBOARD CONFIRMATION** (org is ~1 day old, so unlikely) |
| Overdue invoices | Blocks transfer when the source is Free/Pro and any Free/Pro org where you are Owner/Admin has overdue invoices | **REQUIRES DASHBOARD CONFIRMATION** (Free orgs have no invoices) |
| Free project limit | *"Every Owner and Administrator of the target organization can have … two by default, counted across all Free Plan organizations they own or administer. Paused projects don't count."* **Skipped** for target owners/admins who are *also members of the source organization* when both are Free | `Dashboard DataBase` already has **2 active** Free projects (Stockwise + Dashboard Project; StudyBud is paused), so this is the check most likely to fire — the "member of both orgs" exemption is what would save it |
| Features the target lacks | Branches, log drains, advanced MFA, pipelines, PrivateLink, vector buckets block a Free target | **NOT VERIFIED** (none expected on a 1-day-old project) |

**What a transfer preserves (VERIFIED, `what-changes`):** database, **auth users and sessions**, storage
buckets and files, Edge Functions and secrets, cron jobs, Realtime, **project ref and API URL, the anon
and service_role keys, the JWT secret, database connection strings and pooler host**, and the region.

**What a transfer to Free removes:** compute above Nano (restart ≈1 min), PITR, backups listing, read
replicas, custom domain/vanity subdomain, IPv4 add-on, branching, SAML/session time-boxing/inactivity
timeout/leaked-password protection, some email templates, Realtime settings above Free limits, storage
image transformations/CDN purge.

**When Pro becomes necessary for Route B:** only if (a) the source org is under a Free usage
restriction, (b) the target owner exceeds the Free project limit and cannot be moved to the Developer
role, or (c) you insist on doing the Owner promotion through the Management API. None of these is
*inherent* to consolidating accounts.

**Execution surface:** Dashboard → project → Settings → General → *Transfer project*, or
`POST /v2/projects/{ref}/transfers` (needs `organization_admin_write`). **NOT EXECUTED.**

---

## 3. Route C — Change the email on the existing account (no organization or project operation)

**Idea:** if the goal is really "one identity", the account itself can be renamed to the intended email
address. Nothing moves; the project, org, ref and keys are untouched.

**Documented mechanics**

- Email/password accounts: *Account Settings → Preferences*, edit the email under **Account Identities**;
  a confirmation is sent to **both** the old and the new address and the change completes only when both
  links are clicked (secure email change).
- OAuth (GitHub/Vercel) accounts: change the primary email at the provider, sign out and back in, then
  confirm the address under Account Settings.
- *"The email in the primary email value can only be linked to a single Supabase account."*

**When it works:** you control both mailboxes, and the intended email is **not already the primary email
of the new Supabase account**.
**When it fails:** the intended email already belongs to the account you just created — then either that
new account must be deleted (destructive, and it may own an organization) or Route A/B must be used.

**Risk:** this route changes *identity labelling* only. If the old account belongs to an address you no
longer control, you must be able to receive the confirmation at the new address **and** still sign in —
and per the docs an account without a password cannot change its email until a password is added.

---

## 4. Route D — Rebuild in a new project (last resort)

Only if ownership of the existing project is unrecoverable **and** the data must live under the new
account. It is the only route that requires a database migration, and it is strictly worse than A–C:

1. `pg_dump` schema + data (public only) — **auth password hashes are not included**.
2. Create the new project, apply the 5 migrations, restore data.
3. Recreate the 4 `auth.users` through the Admin API → **every `user_account.user_id` must be re-mapped**
   to the new UUIDs (all FKs point at it).
4. Change `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in **Vercel Preview, Vercel
   Production and `.env.local`**, then redeploy.
5. Re-verify RLS behaviour end-to-end, because the whole security model is re-created from scratch.

Estimated risk: high (identity re-mapping, env rotation in two environments, full RLS re-verification).
**Not recommended while Routes A or B remain open.**

---

## 5. Free-plan constraints that actually bear on this decision

| Constraint | Effect on this consolidation | Status |
|---|---|---|
| Project **sharing** (inviting members) is not a Pro feature — org members can be invited/promoted on Free through the Dashboard; only the Management API promotion is Team/Enterprise | **Pro is not required to add the intended account as Owner** | **VERIFIED** (docs) |
| Project **transfer** between two Free organizations is supported | **Pro is not required to transfer** | **VERIFIED** (docs) |
| Free→Free transfer blocks when the source org is under a usage restriction | Only relevant to Route B | **REQUIRES DASHBOARD CONFIRMATION** |
| Free project limit: 2 active projects per Owner/Administrator, across all their Free orgs; paused don't count; exemption when the member belongs to both orgs | Could block Route B; irrelevant to Route A | **VERIFIED** rule, applicability **REQUIRES DASHBOARD CONFIRMATION** |
| Free organizations have **no backups** (Backups page empty) and **no PITR** | A manual dump is the only safety net before any change | **VERIFIED** (docs) |
| Free projects can be paused for inactivity | A paused project is still transferable/administrable, but the app would be down | **VERIFIED** that pausing exists; exact window **NOT VERIFIED** |
| Support recovery for a Free org is weak (no billing records to verify ownership) | Raises the cost of losing the old account | **VERIFIED** (docs) |
| Region cannot be changed by a transfer | Stockwise stays in Singapore | **VERIFIED** (docs) |

---

## 6. Recommendation

1. **Do not pay for Pro to solve this.** Nothing in the account-consolidation requirement needs it.
2. **Route A first.** Confirm in the Dashboard who is signed in and what role they hold. If the intended
   account can be made Owner of `Dashboard DataBase` (invite or promote, on Free, through the Dashboard),
   that is the whole task — the project never moves, and no environment variable, key or migration is
   touched.
3. **Route C** is a valid complement if the *goal* is that your day-to-day email is on the account (it can
   be applied to whichever account ends up holding ownership).
4. **Route B** only if you specifically want Stockwise in a *separate* organization (for example to keep
   `StudyBud` / `Dashboard Project` isolated). Then run the Free-plan checks first, because the two active
   Free projects in `Dashboard DataBase` make the project-limit check the likely blocker.
5. **Route D** only if the previous account is lost *and* the data cannot be recovered any other way.

**No database migration is required** for Routes A, B or C. That is a documented property of a project
transfer, not an assumption: the transfer moves no data at all.
