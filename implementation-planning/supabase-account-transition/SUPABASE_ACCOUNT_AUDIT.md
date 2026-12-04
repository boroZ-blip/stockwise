# STOCKWISE — Supabase Account Audit

**Audit date:** 2026-12-04 · **Mode:** read-only · **Project:** Stockwise `jeqjkmeqailzmqngqqln`
**Auditor:** coding agent session, on the user's machine, inside the Stockwise workspace only.

---

## 0. Verdict in one paragraph

The Supabase CLI **is authenticated and the session works** (three independent read operations
succeeded, including a database connection). That session **can see the Stockwise project** and it
belongs to **exactly one organization**, `Dashboard DataBase` (`alqjvzjoijoivswzlllm`), which is the
organization that owns Stockwise. What the session **cannot** be made to reveal is *which human
account it belongs to*: the CLI has no `whoami` command, and the stored credential was not present in
any documented filesystem location, so reading the identity would have required printing or decoding
the session credential — which this brief forbids. **Therefore "the CLI is signed in as the new,
intended account" is NOT VERIFIED**, and **ownership/administrative rights over the project are NOT
VERIFIED**. Project visibility is not ownership; the Developer role also lists projects.

Status legend used throughout: **VERIFIED** (observed in this audit) · **NOT VERIFIED** (not
observed; may still be true) · **REQUIRES DASHBOARD CONFIRMATION** (no read-only CLI surface exists).

---

## 1. Method — exactly what was executed

Every command below is a read. No state was created, changed or deleted. No credential value was
printed, decoded, hashed into output, or written to a file.

| # | Operation | Class | Purpose |
|---|---|---|---|
| 1 | `npx --no-install supabase --version` | read | CLI generation |
| 2 | `supabase projects list` and `--output json` | read | project visibility per account |
| 3 | `supabase orgs list` | read | organization visibility per account |
| 4 | `supabase migration list --remote` (CLI printed a `--linked` deprecation notice) | read | whether the 5 local migrations are applied remotely |
| 5 | `GET /auth/v1/settings` | read | live auth provider / signup configuration |
| 6 | `GET /auth/v1/admin/users?per_page=200` | read | user **count** and test-account presence only; emails were compared in memory, no user record was printed |
| 7 | `GET /storage/v1/bucket` | read | bucket count and names |
| 8 | `GET /rest/v1/` (OpenAPI description) | read | live table surface exposed by PostgREST |
| 9 | Local file reads: `supabase/config.toml`, `supabase/.temp/*`, `supabase/migrations/*`, `.env.local` **variable names only**, `.env.example` names | read | local configuration inventory |
| 10 | Search for the CLI credential file across `~/.supabase`, `%APPDATA%\supabase`, `%LOCALAPPDATA%\supabase`, `~/.config/supabase`, and the `SUPABASE_ACCESS_TOKEN` env var | read | feasibility of identifying the account safely |

**Not executed (deliberately):** `login`, `logout`, `link`, `unlink`, `db push`, `db reset`, `db dump`,
`migration repair`, `gen types`, `secrets set`, project create/transfer/pause/delete, organization
invite/promote/remove, API-key or password rotation, any `.env*` edit, any `supabase/config.toml` edit,
any Vercel or GitHub write.

---

## 2. CLI identity

| Question | Answer | Status |
|---|---|---|
| Is the CLI installed in the project? | Yes — `supabase ^3.5.0` in `devDependencies`; `supabase --version` → **3.5.0** (Phase 0 recorded 2.117.0, so the toolchain moved to v3) | **VERIFIED** |
| Is the authentication valid? | Yes. `projects list`, `orgs list` and `migration list --remote` all returned real platform/database data; an invalid session returns an auth error instead | **VERIFIED** |
| Is the account identity available? | **No.** No `whoami` exists, and the credential was not found on disk (see §2.1) | **NOT VERIFIED** |
| Is it the intended *new* account? | Cannot be determined from the CLI | **REQUIRES DASHBOARD CONFIRMATION** |
| Does the session have access to Stockwise? | Yes — it is listed and locally linked | **VERIFIED** |
| Does it *own / administer* Stockwise? | Not established. No read-only CLI command exposes the caller's organization role, and the Developer role also lists projects | **NOT VERIFIED** |

### 2.1 Why the identity could not be read

The CLI was authenticated in this very shell, yet the access token was absent from every documented
location:

- `~/.supabase/` contains only `cli-latest`, `telemetry.json` and `traces/` — **no `access-token`**;
- `%APPDATA%\supabase` and `%LOCALAPPDATA%\supabase` do not exist;
- `~/.config/supabase` does not exist;
- `SUPABASE_ACCESS_TOKEN` is **not set** in the environment.

The credential is therefore held somewhere the CLI reaches without a plain file in those paths (an OS
credential store is the likely holder). Extracting the account email from it would mean reading or
decoding a live session credential. The brief forbids exposing access tokens, so this audit **stopped
at that boundary** rather than take the shortcut. This is a limitation of the audit, not a finding
about the account.

> Note for the reader: the Phase 0 environment audit already recorded that "an access token exists in
> user-level config, outside the repository". That statement remains true; what changed is that the
> file is no longer at the path that audit assumed.

### 2.2 What a valid login proves — and what it does not

A working `supabase projects list` proves **a valid session with at least project-read scope**. It
does **not** prove:

- which person owns the session;
- that the session belongs to the account the user intends to standardise on;
- that it is an Owner of the organization (transfer requires Owner of the **source** organization);
- that it may change organization settings, billing, or project configuration.

---

## 3. Organization visibility

| Field | Value | Status |
|---|---|---|
| Organizations visible to the session | **exactly one** | **VERIFIED** |
| Organization ID | `alqjvzjoijoivswzlllm` | **VERIFIED** |
| Organization name | `Dashboard DataBase` | **VERIFIED** |
| Is this the organization that owns Stockwise? | Yes — `supabase/.temp/linked-project.json` records `organization_id: alqjvzjoijoivswzlllm` for Stockwise, and the project appears under this org in `projects list` | **VERIFIED** (ownership *of the project by this org* is confirmed; the caller's *role in* the org is not) |
| Plan of the organization (Free / Pro) | Not exposed by any read-only CLI command | **REQUIRES DASHBOARD CONFIRMATION** |
| Members and roles in the organization | Not exposed by any read-only CLI command | **REQUIRES DASHBOARD CONFIRMATION** |
| Does the *new* account have its own organization? | A session sees only organizations it belongs to. This session sees one organization and no personal/other org, so **either** the intended account is already a member of `Dashboard DataBase`, **or** this session is still the previous account and the intended account has no organization yet | **REQUIRES DASHBOARD CONFIRMATION** |

That last row is the single most consequential unknown in the whole audit — it decides which
transition route is even available (see `SUPABASE_TRANSFER_OPTIONS.md`).

---

## 4. Project visibility

`supabase projects list` returned three projects, all under `alqjvzjoijoivswzlllm`:

| Name | Ref | Region | Status | Linked locally | Note |
|---|---|---|---|---|---|
| **Stockwise** | `jeqjkmeqailzmqngqqln` | Southeast Asia (Singapore), `ap-southeast-1` | `ACTIVE_HEALTHY` | **yes** (●) | created 2026-12-04 12:01:28 UTC |
| Dashboard Project | `claeepcfpnmtxgfrgjuv` | Northeast Asia (Tokyo), `ap-northeast-1` | `ACTIVE_HEALTHY` | no | pre-existing, unrelated to Stockwise |
| StudyBud | `rrqnmuynchamexhnvgkz` | Oceania (Sydney), `ap-southeast-2` | `INACTIVE` (paused) | no | pre-existing, unrelated to Stockwise |

**Stockwise is visible: VERIFIED.** It is also the linked project of this workspace, and the live
database answered queries under that ref (§5), so the local reference and the remote project agree.

**Administrative access: NOT VERIFIED.** Nothing read in this audit distinguishes "Owner" from
"Developer". Only the Dashboard team page states the role.

---

## 5. Access classification (the brief's four states)

| State | Applies? | Evidence |
|---|---|---|
| Project **not visible** | No | It is listed, linked, `ACTIVE_HEALTHY` |
| Project **visible but insufficient permissions** | **Undetermined** | No command asserted *insufficient* permission. The role could be Owner, Administrator or Developer — all three can list and read projects |
| Project **visible with administrative access** | **Undetermined** | No read-only CLI surface exposes the org role. Deliberately not probed with a write/administrative call, because that would violate read-only scope |
| **Organization ownership not independently verified** | **Yes** | The organization is identified, but who holds Owner in it is only visible in the Dashboard |

Because the fourth state is the true one, **no transfer, promotion or ownership change may be planned
as though administrative rights were already held.**

---

## 6. Evidence summary

**Proven by this audit**

- The CLI session is valid and the toolchain is v3.5.0.
- The session sees one organization, `Dashboard DataBase`, and Stockwise lives in it.
- The workspace points at Stockwise `jeqjkmeqailzmqngqqln` and the database is reachable and healthy.
- All five migrations are applied remotely, in order, matching the local files exactly.
- The live surface is 20 tables, email-only auth, 4 confirmed test users, 0 storage buckets.

**Not proven (and must not be assumed)**

- Which account the CLI is signed in as.
- Whether that account is the intended new account.
- Whether the account is Owner of `Dashboard DataBase`.
- Whether the organization is on the Free or Pro plan.
- Whether any other members or pending invitations exist.
- Whether the project has a custom domain, IPv4 add-on, GitHub connection, branches, log drains,
  MFA settings, pipelines or cron jobs.

---

## 7. The decisive test (read-only, Dashboard, ~2 minutes)

Sign in at <https://supabase.com/dashboard> and record three facts:

1. **Account settings → Preferences / Security:** the **email** shown as primary for the signed-in
   account. This settles §2 and tells you whether the CLI session is the new account.
2. **Organization → Team** for `Dashboard DataBase`: your row's **role** (Owner / Administrator /
   Developer), plus the full member list and any pending invitation. This settles §5 and §3.
3. **Organization → Billing:** the current **plan** (Free / Pro) and whether any usage restriction or
   overdue invoice banner is shown. This settles the Free-plan constraints in
   `SUPABASE_TRANSFER_OPTIONS.md`.

Those three answers are the only inputs still missing from a fully decided transition plan.

---

## 8. Findings and limitations

1. **Visibility ≠ ownership.** The project is visible and the session is authenticated, but neither
   fact authorises a transfer, a role change, or a claim that the new account administers Stockwise.
2. **One organization holds three projects.** Consolidation must consider `Dashboard Project` (active)
   and `StudyBud` (paused) too: they share the organization with Stockwise, so "hand over the
   organization" and "hand over the project" have different blast radii.
3. **Free-plan project limit is counted per member, not per organization.** `Dashboard DataBase`
   already holds two *active* Free projects (Stockwise + Dashboard Project; StudyBud is paused and does
   not count). Anyone who becomes Owner/Administrator of a *different* Free organization while owning
   or administering two active Free projects is at the documented default limit of two — a transfer
   into such an organization is the scenario the project-limit check exists for.
4. **Free organizations have weak recovery.** Supabase's own documentation states that support may be
   unable to restore Owner access to a Free organization because there are no billing records to verify
   against. If the previous account cannot be signed into, the safe routes shrink sharply (§3 of
   `SUPABASE_TRANSFER_OPTIONS.md`).
5. **The audit could not read the account email** without exposing a credential (§2.1). This is the
   only material gap, and the Dashboard closes it in seconds.
6. **Repository configuration is not the cloud configuration.** `supabase/config.toml` sets
   `enable_signup = false` and disables the email provider locally, while the live project reports
   `disable_signup: false` with the email provider enabled. The file is a local-stack description, not
   an applied policy — see the drift row in `STOCKWISE_SUPABASE_PRESERVATION_INVENTORY.md` §4.

---

## 9. Non-modification statement

No project, organization, database object, policy, credential, environment variable, Vercel setting or
Git reference was changed by this audit. The only writes made in this task are the five Markdown
documents in `implementation-planning/supabase-account-transition/`. The CLI's own `--linked`
deprecation notice was informational and changed nothing.
