# STOCKWISE — Organization Handover Options

**Date:** 2026-12-04 · **Subject:** Route A (make the intended account Owner of `Dashboard DataBase`, then retire the old account's access) — evaluated against current official documentation.
**Mode:** evaluation only. **No member was invited, promoted, demoted or removed. No project was transferred. NOT EXECUTED.**

All rules below are quoted from Supabase documentation fetched during this review:
`/docs/guides/platform/access-control`, `/docs/guides/platform/project-transfer`,
`/…/project-transfer/requirements`, `/…/project-transfer/what-changes`, `/…/project-transfer/transfer-ownership`,
`/docs/guides/troubleshooting/change-email-associated-with-supabase-account`.

---

## 1. Documented rules that govern Route A

| # | Rule | Quote / source | Status |
|---|---|---|---|
| 1 | A Free-plan organization can have **member invitations** | *"To invite others to collaborate, visit your organization's team settings to send an invite link to another user's email."* | **VERIFIED** |
| 2 | Invitations **expire** | *"The invite is valid for 24 hours."* | **VERIFIED** |
| 3 | Roles on a Free organization | Owner, Administrator, Developer. *"Read-Only and No-access roles are only available on the Team and Enterprise plans."* Project-scoped roles are also Team/Enterprise only | **VERIFIED** |
| 4 | Several **Owners are allowed** | *"If your organization has other owners then you can relinquish ownership and leave the organization by clicking Leave team."* | **VERIFIED** |
| 5 | At least one Owner must remain | *"Each Supabase organization must have at least one owner."* | **VERIFIED** |
| 6 | Only an **Owner** may add or remove an Owner | Permission matrix: **Owner — Add ✅ / Remove ✅**; Administrator and Developer **❌** for Owner | **VERIFIED** |
| 7 | An Owner cannot simply be removed on the spot | *"you'll need to invite a user as Owner, **and they need to accept the invitation**, or promote an existing organization member to Owner **before you can leave**"* | **VERIFIED** |
| 8 | The invitation must carry the **Owner role explicitly** | Route described as *"invite the recipient as an Owner"* / *"promote a member to Owner"*; a default invite is not Owner | **VERIFIED** |
| 9 | Handover is possible **on the Free plan** through the Dashboard | *"To hand over the organization in the Supabase Dashboard … 1. In the organization's team settings, invite the recipient as an Owner, or promote a member to Owner."* Only the **Management API** promotion requires Team/Enterprise | **VERIFIED** |
| 10 | Organization settings are Owner-only | Administrator: *"full access … except updating organization settings, transferring projects outside of the organization, and adding new owners"* | **VERIFIED** |
| 11 | Billing email follows the Owner | *"If the organization's billing email is your address, it changes to a remaining Owner's address when you leave."* | **VERIFIED** |
| 12 | Leaving deletes personal org content | *"Leaving an organization permanently deletes the content you saved in its projects, such as SQL snippets, including shared ones, custom reports, and Log Explorer queries."* | **VERIFIED** |
| 13 | Ownership cannot be recovered by support on request | *"Supabase support can't transfer a project for you and doesn't decide ownership disputes."* For a Free org, restoring access *"usually relies on billing records"* — Free has none | **VERIFIED** |
| 14 | SSO quirk | An SSO account and a non-SSO account with the same email are **separate** accounts; invites from an SSO account can only be accepted by the same IdP | **VERIFIED** |

**The two assumptions the brief asked me not to make, checked:**

- *Does a standard member invitation grant Owner?* **No.** The role is chosen on the invite; the Owner role can only be conferred by an existing Owner, and only explicitly. A plain invite (Administrator/Developer) does **not** give Owner rights.
- *Can the old Owner be removed immediately after inviting the new account?* **No.** The invitation must first be **accepted**, and the organization must still have an Owner at the moment the old one leaves. Until acceptance, the old account remains the sole Owner and **cannot** leave.

---

## 2. Route A — exact supported sequence

Nothing below has been performed. Each step is a **Dashboard** action by a human, except where noted.

| # | Actor | Action | Precondition | Evidence to keep |
|---|---|---|---|---|
| 1 | Old account (must be **Owner**) | Sign in; confirm role on <…/org/_/team> | Owner role | screenshot of the member list |
| 2 | Old account | Save anything worth keeping: SQL snippets, custom reports, Log Explorer queries | — | note "copied" |
| 3 | Old account | Team settings → **Invite** intended account's email **with role = Owner** | intended email known | invite sent (note: **valid 24 h**) |
| 4 | Intended account | Sign in with that exact email and **accept** the invitation | invite not expired; same sign-in method as invited (SSO rule) | member list now shows **two Owners** |
| 5 | Intended account | Open the organization, open **Stockwise** → Settings/General, open **Authentication → Providers** | proves real administrative access, not just visibility | screenshots |
| 6 | Old account | Billing → set **billing email** to an address the intended account controls | — | billing page |
| 7 | — | If the org is on a **paid** plan: intended account adds its payment method and selects *Use this card*; old account then deletes its card. On **Free** there is no card, so this step is a no-op | plan known | billing page |
| 8 | Old account | Team settings → **Leave team** (do **not** delete the account yet) | another Owner exists (step 4) | member list shows the intended account only |
| 9 | Either | Run the verification gates (§4) | — | filled checklist |
| 10 | Old account | Only after verification: keep the account dormant, or delete it deliberately later | gates passed | decision recorded |

**Alternative to steps 3–4:** if the intended account is *already a member* of `Dashboard DataBase`, skip the
invitation and **promote** that member to Owner instead (same result, one fewer email step, and it is the
variant the single-organization evidence hints at).

**Exact manual Dashboard actions required** (nothing here can be scripted without the Management API, which
needs Team/Enterprise for Owner promotion):

- `https://supabase.com/dashboard/org/_/team` → invite / change role / leave team
- `https://supabase.com/dashboard/org/_/billing` → plan, billing email, payment method
- `https://supabase.com/dashboard/project/<ref>` → post-handover access proof

---

## 3. Effects of Route A

| Item | Effect | Status |
|---|---|---|
| `Dashboard DataBase` (organization) | Ownership shared, then transferred; no rename, no id change, **no plan change** | **VERIFIED** by docs semantics |
| **Stockwise** (`jeqjkmeqailzmqngqqln`) | **Nothing about the project changes**: ref, URL, anon/service_role keys, JWT secret, DB, auth users, region all stay | **VERIFIED** (`what-changes`: a handover is not a project operation at all) |
| **Dashboard Project** (`claeepcfpnmtxgfrgjuv`, active) | Ownership changes with the organization — the new Owner gains full admin over it | **VERIFIED** (org-level) |
| **StudyBud** (`rrqnmuynchamexhnvgkz`, paused) | Same — ownership changes; remains paused; a paused project does not count toward the Free active-project limit | **VERIFIED** |
| **Vercel / GitHub** | No change; no env var, no redeploy, no integration re-auth | **VERIFIED** (ref + keys unchanged) |
| **Supabase CLI** | Organization-scoped Management API tokens of the old account stop covering the org; a full-access ("Legacy") token keeps working **if** the account is still a member | **VERIFIED** (`what-changes` §Access and tokens) |
| **SQL snippets / custom reports / Log Explorer queries** | Deleted when the old account leaves | **VERIFIED** — copy first |

**Blast radius warning:** this is an **organization-level** arrangement, not a Stockwise-only change. If that
is not wanted, Route B (project transfer) is the only way to separate Stockwise from the other two projects.

---

## 4. Verification gates after Route A

| # | Gate | Pass condition |
|---|---|---|
| V-1 | Two Owners visible before the old one leaves | member list shows both |
| V-2 | Intended account can reach Owner-only screens | Organization settings + member management + **Authentication → Providers** open |
| V-3 | Intended account can see all three projects | organization project list complete |
| V-4 | CLI (re-logged-in as intended account) lists Stockwise | `supabase projects list` → linked/`ACTIVE_HEALTHY` |
| V-5 | Local link unchanged | `cat supabase/.temp/project-ref` → `jeqjkmeqailzmqngqqln` |
| V-6 | App still signs in | `owner@stockwise.test` reaches `/dashboard` |
| V-7 | Keys unchanged | `sha256` of anon + service_role keys identical to the pre-change fingerprints |
| V-8 | Migrations in sync | `supabase migration list --remote` → 5/5 |
| V-9 | Billing email is the intended account's | billing page |

Only V-1…V-9 passing justifies step 10 (retiring the old account).

---

## 5. Alternatives, with trade-offs

### Route C — Change the old account's primary email

- **What it does:** renames the identity on the existing account. Nothing about the organization or the
  project moves; if the account is already Owner, the outcome is "the right login email owns everything".
- **Supported path:** Account → Preferences → Account Identities → edit email; a confirmation goes to **both**
  the old and new address and the change completes only when both are clicked. OAuth accounts must change the
  primary email **at the provider** first.
- **Hard limit:** *"The email in the primary email value can only be linked to a single Supabase account."* If
  the intended email already belongs to the newly created account, this route **cannot** be used without
  deleting that account (destructive).
- **Note:** an account with no password cannot change its email until a password is added.
- **When it wins:** the "two accounts" problem is really a "two emails" problem and the old account is still
  yours. It is the cheapest possible outcome — no invitation, no promotion, no transfer.

### Route B — Transfer Stockwise into a new organization

- **What it does:** moves only Stockwise; `Dashboard Project` and `StudyBud` stay behind.
- **Requires:** **Owner of the source organization** (cannot be delegated to an Administrator), a whole-org
  role in the target, no GitHub connection, no project-scoped roles or pending invitations, no Free usage
  restriction, no overdue invoices, and passing the **Free project-limit** check (2 active Free projects per
  Owner/Administrator; already at 2 in `Dashboard DataBase`, though the check is skipped for members of both
  orgs).
- **Preserves:** everything (data, auth users, keys, ref, region). **Removes** on a Free target: PITR, backups
  listing, IPv4, custom domain, branching, some Auth features; **restarts Auth**.
- **When it wins:** you want Stockwise isolated from the other two projects. **Not needed** to consolidate
  accounts.

### Route D — Rebuild Stockwise (last resort)

- Only if ownership is unrecoverable. Loses password hashes (auth users must be recreated and re-mapped into
  `user_account.user_id`), requires new env values in Vercel Preview **and** Production, and re-verification of
  31 RLS policies. Highest risk; not a handover at all.

### Comparison

| Dimension | **A — org handover** | C — email change | B — project transfer | D — rebuild |
|---|---|---|---|---|
| Data movement | none | none | none | full migration |
| Needs Owner of source org | **yes** | no (needs the account itself) | yes | no |
| Needs second account | yes | maybe not | yes | yes |
| Free-plan viable | **yes** | yes | yes, with checks | yes, but costly |
| Env / keys / ref change | none | none | none | **all change** |
| Touches other two projects | **yes** (gains an Owner) | yes (same ownership) | no | no |
| Auth service restart | no | no | **yes** | yes |
| Reversible | yes, while an Owner remains | yes (both mailboxes) | yes, if checks still pass | no |
| Risk | low | low | medium | high |

---

## 6. Recommendation

1. **Route A is supported and eligible in principle — but eligibility is not established.** Everything the
   documentation requires is available on the Free plan; what is missing is proof that the human performing
   it is an **Owner** and that the intended account's email is reachable. Those are the two
   **REQUIRES USER CONFIRMATION** items (`ACCOUNT_AND_ORGANIZATION_ACCESS_REVIEW.md` §5).
2. **Recommend Route A**, optionally preceded by **Route C** if the real objective is "my email owns this".
   Do **not** choose Route B just to consolidate accounts — it adds transfer checks and an Auth restart for no
   benefit to Stockwise; choose it only if you deliberately want Stockwise in its own organization.
3. **Sequence matters:** invite/promote → **accept** → verify (V-1…V-9) → *then* leave from the old account.
   The old Owner can never leave first, and cannot be removed until another Owner exists.
4. **Do not delete the old account** in the same sitting as the handover. Keep it dormant until the app has
   been used successfully for a while.
5. **Pre-flight the irreversibles:** copy SQL snippets/reports/Log Explorer queries (deleted on leaving), and
   set the billing email before departure.
6. **If the old account cannot be signed into:** stop. Route A and B both require Owner access on the source
   side; support will not transfer it and may not be able to restore a Free organization. The plan then becomes
   Route D plus a support escalation — which is why the backup plan exists
   (`PRESERVATION_AND_RECOVERY_PLAN.md`).
