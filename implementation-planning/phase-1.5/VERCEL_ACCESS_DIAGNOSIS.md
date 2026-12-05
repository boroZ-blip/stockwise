# STOCKWISE — Vercel Preview Access Diagnosis

**Date:** 2026-12-05 · **Branch:** `phase-1.5-final-review` · **HEAD:** `578f0c5`
**Mode:** read-only. No deployment, commit, push, link, plan, membership, connection or Supabase change was made.

Status legend: **VERIFIED** (observed directly) · **NOT VERIFIED** (no access to that surface) · **HYPOTHESIS** (inference, not proven).

---

## 0. Headline

The block is **not** a Supabase problem, a token problem, a team-membership problem, an organization-repository problem, or a billing problem.

> **The commit author identity Vercel reads from the repository — `mantesharidon@gmail.com` — is not associated with the GitHub account that owns the repository (`boroZ-blip`), so Vercel cannot establish that the commit author is the owner of this Hobby scope, and blocks the private-repository deployment.**

GitHub itself proves the email is unlinked: its commit API returns `author_login: NULL` for the only commit that exists on GitHub. The previous report's assumption ("commit author is associated with the account") is therefore **incorrect**: the local Git configuration uses an email that the GitHub account does not own.

**No plan upgrade is required.** The repository is a *personal* private repository (`owner_type: User`), not an organization repository, so the Hobby "private org repositories cannot deploy at all" rule does not apply here.

---

## 1. Repository state protection

| Check | Result | Status |
|---|---|---|
| Repository root | `C:/Users/iancr/Desktop/AppDev` | **VERIFIED** |
| Branch | `phase-1.5-final-review` | **VERIFIED** |
| `git status --short` before/after investigation | ` M supabase/config.toml`, `?? .../AUTH_CONFIG_SAFETY_FIX_REPORT.md` — identical both times | **VERIFIED** |
| Six-report checkpoint present | `578f0c5 docs(supabase): record rebuild under the new account` (7 files, +1366) is HEAD | **VERIFIED** |
| Auth safety fix present and intact | `supabase/config.toml` still shows `[auth.email] enabled = true` as an uncommitted modification | **VERIFIED** |
| Any reset/amend/rebase/stash/stage/commit | none performed | **VERIFIED** |

---

## 2. Vercel CLI identity and scope

| Item | Value | Status |
|---|---|---|
| CLI version | 68.6.0 (native) | **VERIFIED** |
| Authenticated user (`vercel whoami`) | `boroz-blip` | **VERIFIED** |
| Scope / team | `boro-z` — **display name "boroZ"**, `id` shown by `vercel teams ls` | **VERIFIED** |
| **Plan** | **`hobby`** | **VERIFIED** |
| Membership role | single member scope (Hobby = 1 seat); the CLI offers no other scope, so the authenticated user is the owner | **VERIFIED** (owner-by-elimination) |

Only one scope is returned by `vercel teams ls`, so `boroz-blip` is not a member of any other team — there is no "wrong team" possibility.

## 3. Project linkage

`.vercel/project.json` (non-secret identifiers only):

```json
{"projectId":"prj_q22BSCbYQlonNFOved4AUD8EtS1I","orgId":"team_9OzScx7a6r3oTnStXIfQhRIV","projectName":"stockwise"}
```

`vercel project inspect` → `Found Project boro-z/stockwise`:

| Field | Value |
|---|---|
| ID | `prj_q22BSCbYQlonNFOved4AUD8EtS1I` (matches `project.json`) |
| Name / Owner | `stockwise` / `boroZ` |
| Created | 04 Dec 2026 21:42:36 |
| Root Directory / Node | `.` / 26.x |
| **Git Repository** | **Not connected** |

**VERIFIED:** the local linkage points at the *existing* Stockwise project under the *only* authenticated scope. There is **no linkage mismatch** — this rules out "project-scope or local-linkage mismatch" as a cause. `vercel link` was not run.

---

## 4. GitHub account and repository ownership

| Question | Answer | Status |
|---|---|---|
| Repository | `https://github.com/boroZ-blip/stockwise.git` (origin fetch/push) | **VERIFIED** |
| Visibility | **PRIVATE** | **VERIFIED** (GitHub API) |
| Owner | `boroZ-blip`, `owner_type: **User**` (personal account, not an organization) | **VERIFIED** |
| Owner account ID | `285332438` | **VERIFIED** |
| Default branch | `main` | **VERIFIED** |
| Repo created | 2026-12-04T13:41:12Z (≈ 21:41 local, i.e. with the first commit) | **VERIFIED** |
| Owner's verified email addresses | **NOT VERIFIED** — the `gh` token has scopes `admin:public_key, gist, read:org, repo` and lacks `user`, so `/user/emails` returns 404 | **NOT VERIFIED** |

---

## 5. Git identity findings

| Surface | Value | Status |
|---|---|---|
| `git config --local user.name` / `user.email` | unset / unset (no local override) | **VERIFIED** |
| `git config --global user.name` / `user.email` | `boroZ-blip` / **`mantesharidon@gmail.com`** | **VERIFIED** |
| Author **and** committer of all 5 most recent commits | `boroZ-blip <mantesharidon@gmail.com>` | **VERIFIED** |
| Author of the commit used in the failed deployment (`fc36233`, 2026-12-05 06:54:41 +0800 → deploy 06:55:04) | `mantesharidon@gmail.com` | **VERIFIED** |
| Committer of that commit | `mantesharidon@gmail.com` (same) | **VERIFIED** |
| **GitHub's own resolution of that email** | **`author_login: NULL`** — GitHub associates the email with no account; `verified: false` | **VERIFIED** (`gh api repos/boroZ-blip/stockwise/commits/b3e5b56`) |
| Local Git config matches the verified Vercel username? | Yes by *name* (`boroZ-blip`) — but names are not identity | **VERIFIED** |
| Local Git config matches the Vercel account *email*? | **NOT VERIFIED** — the CLI does not expose the account email | **NOT VERIFIED** |

Note: only `b3e5b56` exists on the remote; the newer commits (`eee6070`, `25620c2`, `9128062`, `578f0c5`, and `fc36233`) are **local only** — `main` is `ahead 1`, the working branch is unpushed. The GitHub API therefore only confirms the mapping for the pushed commit, which is the same email, so the conclusion holds for all of them.

**This is the crux:** `mantesharidon@gmail.com` is recorded as author *and* committer, and GitHub does not attribute it to `boroZ-blip`. Changing local Git configuration does not alter commits already created — a new commit is required.

---

## 6. GitHub Login Connection (Vercel side)

**NOT VERIFIED** — the CLI exposes no command for Account Settings → Login Connections, and the Dashboard was not driven during this read-only task.

What *is* verified and relevant: the **project** has no Git integration (`Git Repository: Not connected`), which is a different surface from the **account-level** Login Connection. Vercel's documented matching order is: resolve the commit author through the account's Login Connection (GitHub); **if no Git provider is connected, the Vercel account email must match the commit email**. Both halves of that fallback are unverified for this account.

## 7. GitHub App repository permission

**NOT APPLICABLE / NOT VERIFIED.** Because no Git integration is configured on the project, no GitHub App installation is being consulted for these deployments. All five deployments were created by the CLI (`Username: boroz-blip` column in `vercel ls`), not by a GitHub webhook. Granting the Vercel GitHub App access to the repository is therefore **not** the fix for this block, and was not needed to explain it.

---

## 8. Exact failed-deployment evidence

| Field | Value | Status |
|---|---|---|
| Deployment ID | `dpl_4Vqe9fY9usrkiZ8n62UQV6FWc3D7` | **VERIFIED** |
| URL | `https://stockwise-mc3ybwidp-boro-z.vercel.app` | **VERIFIED** |
| Created | Sat Dec 05 2026 06:55:04 +0800 (≈2h before inspection) | **VERIFIED** |
| Target | `preview` (not production) | **VERIFIED** |
| Status | `● Blocked` | **VERIFIED** |
| **Exact reason (verbatim)** | `The deployment was blocked because the commit author doesn't have permission to create deployments for this project.` | **VERIFIED** |
| Build machine | `basic`, 2 vCPU, 8192 MiB, `selection source plan-default` | **VERIFIED** |
| Build cache | `unavailable` | **VERIFIED** |
| Duration | none recorded (`?` in `vercel ls`) | **VERIFIED** |
| Failure point | **Before build execution** — no duration, no build cache, status is `Blocked`, i.e. rejected at the permission gate, not a compile failure | **VERIFIED** |

Full deployment list (`vercel ls`):

| Age | Deployment | Status | Duration |
|---|---|---|---|
| 2h | `stockwise-mc3ybwidp-boro-z.vercel.app` | **Blocked** | — |
| 10h | `stockwise-j4bbyeg48-boro-z.vercel.app` | Ready | 32s |
| 10h | `stockwise-9kh3v32gk-boro-z.vercel.app` | Ready | 21s |
| 10h | `stockwise-5nazg8045-boro-z.vercel.app` | **Blocked** | — |
| 10h | `stockwise-e5unjmfei-boro-z.vercel.app` | **Blocked** | — |

3 blocked, 2 ready. `vercel inspect` of a Ready deployment shows no Git author/commit/ref section at all, i.e. those deployments carried no author association to check. **HYPOTHESIS:** the two Ready deployments were created without usable Git metadata (for example before the branch/commit association existed), so the author gate had nothing to reject. The precise reason those two passed is **NOT VERIFIED** — the CLI does not expose per-deployment Git metadata for them.

No deployment was retried. No environment variable or secret was printed.

---

## 9. Applicable Vercel rules (current official documentation)

| Rule | Source | Applies here? |
|---|---|---|
| For private repos, a commit is deployed only if **the commit author also has access to the Vercel project** | [Deploying Git Repositories with Vercel](https://vercel.com/docs/git) | **Yes** — repo is private |
| **Hobby**: "the commit author must be the **owner** of the Hobby team containing the Vercel project… verified by comparing the Login Connections Hobby team's owner with the commit author"; if the account is not connected to its Git provider, "make sure your Vercel email address matches the commit's email" | [Troubleshoot project collaboration](https://vercel.com/docs/deployments/troubleshoot-project-collaboration) | **Yes** — scope plan is `hobby`, and this is exactly the failing check |
| Hobby does **not** support collaboration for private repositories (1 seat) | same + [pricing](https://vercel.com/pricing) | **Yes** — so adding a second member is not possible without Pro |
| "You cannot deploy to a Hobby team from a private repository **in a GitHub organization**, GitLab group or Bitbucket workspace" | [Vercel docs /git](https://vercel.com/docs/git) | **No** — owner is a personal `User` account, so this stricter rule does **not** bind |
| Public-repository behaviour / fork rules | same | **No** — repo is private and must stay private |

Community confirmation of the mechanism: Vercel staff state on the Vercel community forum that Hobby teams allow deployments only from the account owner, and that the *author* — not push access — is what is checked ([thread](https://community.vercel.com/t/vercel-hobby-plan-deployment-blocked-because-commit-author-lacks-access/35446)).

---

## 10. Root cause

**Most likely root cause (high confidence):** the commit author email is not an identity the Vercel Hobby owner owns.

1. Vercel reads the author from Git metadata: `mantesharidon@gmail.com` (**VERIFIED**).
2. For a private repository on a Hobby scope, Vercel requires that author to be the Hobby team owner, resolved via the account's Git Login Connection or, absent that, by matching the Vercel account email (**VERIFIED** from docs).
3. GitHub itself does not attribute that email to `boroZ-blip` (`author_login: NULL`, `verified: false`) (**VERIFIED**) — so it is not a verified address of the account that owns the repository, and cannot resolve through a GitHub Login Connection.
4. Vercel therefore concludes the author lacks permission and blocks **before** the build (**VERIFIED** by the Blocked status, the verbatim reason, and the absent duration).

The prior diagnosis that GitHub and Vercel simply use different accounts is **not supported**: the mismatch is narrower and inside one account — the *email string stored in the commits* is not the account's identity.

### Remaining possibilities (unverified)

| # | Possibility | Why it remains open | Status |
|---|---|---|---|
| A | The Vercel account email is also `mantesharidon@gmail.com`, and the sole problem is the missing GitHub Login Connection | Email never observable via CLI; Dashboard not driven | **NOT VERIFIED** |
| B | Vercel's Login Connection is present but points at a GitHub identity whose verified email differs from the commit email | Login Connections not inspectable read-only here | **NOT VERIFIED** |
| C | GitHub account has "keep my email private", so its canonical identity is the noreply address `285332438+boroZ-blip@users.noreply.github.com`, while commits use the Gmail address | Plausible given `author_login: NULL`; email list unreadable (token lacks `user` scope) | **HYPOTHESIS** |
| D | Why 2 of 5 deployments succeeded | No per-deployment Git metadata for Ready builds | **NOT VERIFIED** |

Neither plan, billing, team membership, project scope, linkage, nor the Supabase rebuild is implicated by any observed evidence.

---

## 11. Smallest safe corrective action

**Make the commit author a verified identity of `boroZ-blip`, then deploy a fresh commit.** No plan change, no visibility change, no ownership change, no link change.

Concretely, in order:

1. **Read-only, Dashboard:** confirm the GitHub identity Vercel knows — *Vercel → Account Settings → Login Connections* (is GitHub listed, and as `boroZ-blip`?). Also note the *account email* shown there.
2. **Read-only, GitHub:** *GitHub → Settings → Emails* — note the address marked **Primary** and verified. That is the only safe value for the Git author. (This step needs your eyes; the local token cannot read it.)
3. **Local Git identity adjustment (not a history rewrite):** set the *local* identity to that verified address, e.g. `git config --local user.email "<verified-address>"` and `git config --local user.name "boroZ-blip"`.
4. **One new commit** (e.g. the already-pending `supabase/config.toml` Auth fix + its report — no fabricated empty commit needed), pushed to `origin`.
5. **Preview deploy** from that commit (`vercel deploy`, preview only) and confirm the new deployment reaches `Ready`.

If step 1 shows GitHub **absent** from Login Connections, connect it there first (Dashboard, one click) — that is the documented resolution path and is what makes the author check resolvable by identity rather than by email string.

### 11.1 What kind of action this is

| Action | Needed? |
|---|---|
| Dashboard action | **Yes** — only to *read* Login Connections / account email (and optionally connect GitHub) |
| Git identity adjustment | **Yes** — local `user.email` must become the account's verified address |
| New commit | **Yes** — existing commits keep the old author; history must not be rewritten |
| Project-link change | **No** — linkage already correct (`boro-z/stockwise`) |
| Plan change | **No** — personal private repo on Hobby is permitted for the owner's own commits |
| Repository visibility change | **No** — private stays private |
| GitHub App permission change | **No** — no Git integration is configured or required for CLI previews |

### 11.2 Exact navigation / commands for the fix (not executed)

Dashboard (read-only):
- `vercel.com` → avatar → **Account Settings** → **Login Connections** → check GitHub row.
- `github.com/settings/emails` → note Primary verified address.

Local (only after step 1–2 confirm the address):
```bash
git config --local user.email "<verified-address>"
git config --local user.name  "boroZ-blip"
git commit -am "chore(supabase): enable email auth provider in local config"   # the pending auth fix
git push origin phase-1.5-final-review
vercel deploy            # preview only — not --prod
```

Note: pushing is not required for a CLI preview deployment (the CLI uploads the local tree), but the *author* still comes from the local HEAD commit, which is why a new commit is unavoidable.

---

## 12. Verified facts vs hypotheses (summary)

**Verified:** CLI 68.6.0 · user `boroz-blip` · single scope `boro-z`, plan `hobby` · project `boro-z/stockwise`, id `prj_q22BSCbYQlonNFOved4AUD8EtS1I`, Git not connected · repo `boroZ-blip/stockwise`, **private**, owner type **User**, id `285332438` · all commits authored+committed by `mantesharidon@gmail.com` · GitHub resolves that email to **no account** (`author_login: NULL`, `verified: false`) · blocked deployment `dpl_4Vqe9fY9usrkiZ8n62UQV6FWc3D7`, preview, 2026-12-05 06:55:04 +0800, reason quoted above, blocked before any build · 3 blocked / 2 ready deployments · local state untouched.

**Unverified:** the Vercel account's email · Login Connections contents · the GitHub account's verified email list · why two deployments succeeded.

---

## 13. Non-actions taken (this task)

No deploy (preview or production) · no push · no new Vercel project · no scope/ownership/team/membership change · no GitHub connection or App permission change · no Git config change · no amend/rebase · no visibility change · no plan upgrade · no domain/env/build-setting change · no Supabase, application, schema or database change · report left **uncommitted**.
