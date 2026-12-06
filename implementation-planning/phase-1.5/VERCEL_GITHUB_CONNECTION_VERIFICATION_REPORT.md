# Vercel GitHub Connection Verification Report

**Verification time:** 2026-12-05 16:31:03 (local system clock, UTC+08:00)
**Scope:** Read-only investigation. No account, repository, project, deployment, Git configuration, or application state was changed. This report is intentionally uncommitted.

## 1. Active Vercel account and team identity

- `vercel whoami` returned `boroz-blip`.
- `vercel teams ls` listed `boro-z` / `boroZ`, plan `hobby`.
- `vercel teams members --scope boro-z --json` returned one confirmed direct membership with role `OWNER`, username `boroz-blip`, and the team member record's GitHub login `boroZ-blip`.
- The Vercel dashboard browser page at `https://vercel.com/account/settings` was authenticated as username `boroz-blip` (`/api/www/user` returned that username). This matches the CLI's Vercel username. The browser did not expose a Vercel user ID in the readout, so equality is established by username, not by an independently compared immutable Vercel user ID.
- The team's one returned confirmed membership is `OWNER`; the CLI account is the team owner. This directly links the owner record to GitHub login `boroZ-blip`, but it does **not** independently prove the separate Login Connection authorization used by deployment checks.

## 2. GitHub Login Connection

- Opened Vercel Account Settings → Authentication at `https://vercel.com/account/settings/authentication` in the authenticated browser session.
- The page rendered the Authentication shell/sidebar, but its main panel did not expose a GitHub Login Connection status, GitHub username, or GitHub account ID. No claim is made from the username in the team member record or browser profile that the Login Connection is connected.
- **GitHub Login Connection: NOT VERIFIED.** Its username and account ID as shown by that dedicated setting could not be directly read. No disconnect/reconnect/reauthorization was attempted.

## 3. GitHub App installation and repository authorization

- `gh api user` returned GitHub login `boroZ-blip`, account ID `285332438`.
- `gh api repos/boroZ-blip/stockwise` returned `private: true` and permissions including `pull: true` and `push: true` for the authenticated GitHub API identity. This verifies that the current GitHub CLI identity can access the private repository; it does not prove that a Vercel GitHub App installation is authorized for it.
- `gh api user/installations` returned HTTP 403: the current token is not authorized to list app installations.
- `gh api repos/boroZ-blip/stockwise/installation` returned HTTP 401: “A JSON web token could not be decoded.” No installation record was obtained.
- **GitHub App installation/repository selection for Vercel: NOT VERIFIED.** Whether Stockwise is included in a Vercel GitHub App installation's authorized repository list could not be established using the current read-only credentials.

## 4. Vercel project-to-repository linkage

- `vercel project inspect stockwise --scope boro-z --json` returned project ID `prj_q22BSCbYQlonNFOved4AUD8EtS1I`, owner `boroZ` / slug `boro-z`, and `"repository": null`.
- The local `.vercel/project.json` contains project ID `prj_q22BSCbYQlonNFOved4AUD8EtS1I`, organization/team ID `team_9OzScx7a6r3oTnStXIfQhRIV`, and project name `stockwise`.
- **Project-to-repository linkage: FAILED / absent in current project metadata.** Vercel's project inspection explicitly reports no repository association. Therefore no current Vercel Git integration linkage to `boroZ-blip/stockwise` is demonstrated. This is distinct from the personal Login Connection and from App installation access.

## 5. Commit attribution

- Local `git rev-parse --short HEAD` returned `3b07734` (full SHA `3b07734b775e47b09b2e74ca56c0d010652d84ca`).
- Local branch was `phase-1.5-final-review` and `git rev-parse --verify origin/phase-1.5-final-review` returned the same full SHA. `git diff --quiet HEAD origin/phase-1.5-final-review` exited 0, confirming the refs match.
- GitHub `gh api repos/boroZ-blip/stockwise/branches/phase-1.5-final-review` returned the same full SHA.
- GitHub `gh api repos/boroZ-blip/stockwise/commits/3b07734b775e47b09b2e74ca56c0d010652d84ca` returned `author_login: boroZ-blip`, `author_id: 285332438`, author email `285332438+boroZ-blip@users.noreply.github.com`, and `committer_login: boroZ-blip`.
- **Commit attribution: VERIFIED.**

## 6. Vercel deployment ownership requirement evidence

- Read-only command: `vercel inspect dpl_AXAXsK43oz9jw4KSq7qrvFskYSML --scope boro-z --json`.
- Vercel returned deployment target `preview`, state `BLOCKED`, with `readyStateReason`: “The deployment was blocked because the commit author doesn’t have permission to create deployments for this project.” This supports that Vercel applies an author permission check for the project. It does not identify which GitHub identity Vercel used for the check, nor why that identity was not permitted.
- The earlier reported CLI error was `TEAM_ACCESS_REQUIRED — The commit author doesn't have access to this team.` The inspected deployment was blocked before useful compilation/build output; this report does not infer a root cause from the error text.
- The deployment block, project metadata's `repository: null`, the inaccessible Login Connection details, and unavailable App installation data do not prove which mechanism caused the author permission failure.

## 7. Status table

| Check | Status | Evidence / qualification |
|---|---|---|
| Active Vercel CLI account identified | VERIFIED | `vercel whoami` → `boroz-blip` |
| Active Vercel scope and plan identified | VERIFIED | `vercel teams ls` → `boro-z`, Hobby |
| CLI account is `boro-z` owner | VERIFIED | `vercel teams members --scope boro-z --json` → one confirmed `OWNER`, username `boroz-blip` |
| Browser account matches CLI identity | VERIFIED | Authenticated browser `/api/www/user` username `boroz-blip`, same as CLI; no immutable user ID comparison available |
| Vercel team owner record is associated with GitHub login `boroZ-blip` | VERIFIED | Team member record `github.login` is `boroZ-blip` |
| Dedicated GitHub Login Connection is connected | NOT VERIFIED | Authentication page did not expose the connection state/details |
| Login Connection GitHub username equals `boroZ-blip` | NOT VERIFIED | Dedicated Login Connection username was not exposed |
| Login Connection GitHub account ID equals `285332438` | NOT VERIFIED | Dedicated Login Connection account ID was not exposed |
| Current GitHub CLI identity has private repository access | VERIFIED | `gh api repos/boroZ-blip/stockwise` → private, pull and push permissions |
| Vercel GitHub App installation exists and includes Stockwise | NOT VERIFIED | Installation endpoints unavailable with current GitHub CLI authorization; no installation result |
| Vercel project is linked to `boroZ-blip/stockwise` | FAILED | `vercel project inspect` explicitly returned `repository: null` |
| Local HEAD is `3b07734` | VERIFIED | `git rev-parse --short HEAD` |
| Remote branch points to the same commit | VERIFIED | Local remote ref and GitHub branch API both resolve to full SHA `3b07734b775e47b09b2e74ca56c0d010652d84ca` |
| GitHub author login and ID match expected identity | VERIFIED | Commit API returns `boroZ-blip` / `285332438` |
| Author permission block exists for inspected Preview deployment | VERIFIED | Deployment inspection state `BLOCKED`, explicit author permission reason |
| Specific identity mismatch caused the block | NOT VERIFIED | Deployment metadata does not reveal which GitHub identity was used or the underlying permission association |

## 8. Evidence commands and dashboard locations

Read-only commands used:

```text
vercel whoami
vercel teams ls
vercel teams members --scope boro-z --json
vercel project inspect stockwise --scope boro-z --json
vercel inspect dpl_AXAXsK43oz9jw4KSq7qrvFskYSML --scope boro-z --json
git status --short --branch
git rev-parse --short HEAD
git rev-parse --verify origin/phase-1.5-final-review
git diff --quiet HEAD origin/phase-1.5-final-review
git show -s --format='commit=%H%nauthor_name=%an%nauthor_email=%ae%nauthor_date=%aI%ntitle=%s' HEAD
gh api user --jq '{login: .login, id: .id}'
gh api repos/boroZ-blip/stockwise --jq '{full_name: .full_name, private: .private, permissions: .permissions}'
gh api repos/boroZ-blip/stockwise/branches/phase-1.5-final-review --jq '{name: .name, sha: .commit.sha, protected: .protected}'
gh api repos/boroZ-blip/stockwise/commits/3b07734b775e47b09b2e74ca56c0d010652d84ca --jq '{sha: .sha, author_login: .author.login, author_id: .author.id, author_email: .commit.author.email, committer_login: .committer.login}'
gh api user/installations
 gh api repos/boroZ-blip/stockwise/installation
```

Dashboard locations inspected in the already authenticated browser:

- `https://vercel.com/account/settings` — browser `/api/www/user` showed username `boroz-blip`.
- `https://vercel.com/account/settings/authentication` — authentication page shell loaded but no GitHub connection details were exposed.

No credential, token, session cookie, or private key was printed or included in this report.

## 9. Remaining unknowns

1. Whether the dedicated Vercel GitHub Login Connection is currently connected, and the exact GitHub username/account ID recorded there.
2. Whether a Vercel GitHub App installation is present for the relevant GitHub account/organization, and whether its repository selection includes the private Stockwise repository.
3. Which GitHub identity Vercel resolved for the deployment author's Hobby team access check, and the specific reason the author was considered unauthorized.
4. The Vercel project currently has no repository linkage in its project inspection metadata, so repository-triggered integration behavior cannot be verified from this project record.

Resolving the first two unknowns through additional account permissions or state-changing reconnection/installation actions was outside the authorized read-only scope and was not attempted.

## 10. Conclusion

**Account mismatch hypothesis: STILL UNRESOLVED.**

The Vercel CLI user and authenticated dashboard user are both `boroz-blip`; the `boro-z` owner record associates with GitHub login `boroZ-blip`; and GitHub confirms the commit attribution to account ID `285332438`. These facts do not independently verify the dedicated Login Connection or Vercel GitHub App authorization. In addition, Vercel reports `repository: null` for the project, which means the project is not currently shown as linked to the expected repository. The available evidence therefore neither confirms nor rules out that an account mismatch caused `TEAM_ACCESS_REQUIRED`; it does verify that the inspected deployment was blocked by Vercel's author permission check.

No deployment retry, account connection change, repository permission change, project setting change, commit, or push was performed. The report remains uncommitted.
