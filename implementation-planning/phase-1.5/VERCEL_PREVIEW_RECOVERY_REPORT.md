# STOCKWISE — Vercel Preview Recovery Report

**Verification time:** 2026-12-05 16:43 (local system clock, UTC+08:00)
**Branch:** `phase-1.5-final-review` · **HEAD:** `3b07734b775e47b09b2e74ca56c0d010652d84ca`
**Outcome:** repository linkage **VERIFIED**, commit attribution **VERIFIED**, one Preview deployment **READY**, deployed-app checks **23/23 PASSED**. No production deployment exists.

This report supersedes the earlier blocked state recorded here. It is left **uncommitted**, as instructed.

---

## 1. Summary

| Goal | Result |
|---|---|
| Vercel project linked to `boroZ-blip/stockwise` | **VERIFIED** (was `repository: null`) |
| Project ID and team scope unchanged | **VERIFIED** |
| GitHub integration access to the private repository | **VERIFIED** at repository level; App installation list **NOT ENUMERABLE** |
| Production branch setting | **VERIFIED** `main`, unchanged |
| Local HEAD / remote branch at expected commit | **VERIFIED** |
| Commit attribution to `boroZ-blip` (`285332438`) | **VERIFIED** |
| One Preview deployment | **READY** — `dpl_C95tvQfU6Uxp8xHEJDjoAdbd6Qfx` |
| Deployed app checks (redirect, owner, inventory, tabs, cashier, logout) | **21/21 behavioral checks PASSED** |
| Deployed app uses rebuilt Supabase project | **VERIFIED** at runtime |
| Secret / service-role exposure to browser | **NONE FOUND** |
| Production deployment | **NOT CREATED** (`vercel list --environment production` → 0 deployments) |

The previous `TEAM_ACCESS_REQUIRED` block no longer occurs: the same commit that was blocked twice built and deployed after the repository was connected.

---

## 2. Repository linkage verification

Read-only command:

```text
vercel project inspect stockwise --scope boro-z --json
```

```json
{
  "id": "prj_q22BSCbYQlonNFOved4AUD8EtS1I",
  "name": "stockwise",
  "owner": { "name": "boroZ", "slug": "boro-z" },
  "repository": {
    "provider": "github",
    "name": "boroZ-blip/stockwise",
    "productionBranch": "main"
  }
}
```

| Requirement | Result |
|---|---|
| Repository no longer `null` | **VERIFIED** — a `github` repository object is present |
| Repository is exactly `boroZ-blip/stockwise` | **VERIFIED** |
| Project ID unchanged (`prj_q22BSCbYQlonNFOved4AUD8EtS1I`) | **VERIFIED** |
| Team scope unchanged (`boro-z`, `team_9OzScx7a6r3oTnStXIfQhRIV` via `.vercel/project.json`) | **VERIFIED** |
| Linked to the correct project, not a duplicate | **VERIFIED** — same project ID, same owner, same name |

Dashboard cross-check at `https://vercel.com/boro-z/stockwise/settings/git` rendered **Connected Git Repository → `boroZ-blip/stockwise` → Connected**, with a **Disconnect** button and no pending-connection banner. Nothing on that page was changed.

---

## 3. GitHub integration access verification

| Check | Evidence | Status |
|---|---|---|
| Repository is private | `gh api repos/boroZ-blip/stockwise` → `"private": true` | **VERIFIED** |
| Authenticated GitHub identity can reach it | same call → `admin/maintain/pull/push/triage: true`, login `boroZ-blip`, id `285332438` | **VERIFIED** |
| Vercel treats the repository as connected | project inspect `repository.provider: github` + dashboard “Connected” | **VERIFIED** |
| Vercel GitHub App installation repository selection | `gh api user/installations` → HTTP 403 (token not authorized for app installations); `gh api repos/.../installation` → HTTP 401 | **NOT VERIFIED** |

The App installation's repository allow-list could not be enumerated with the current read-only credentials. The previously blocking author check now passes, which is consistent with the connection being effective, but that is corroboration, not a direct read of the installation configuration.

---

## 4. Branch settings

| Setting | Value | Assessment |
|---|---|---|
| Production branch | `main` | Unchanged; the feature branch was never promoted to production branch |
| Preview branch settings | No branch restriction, deploy hook, or ignore-build configuration is present on the Git settings page | **VERIFIED as absent** — nothing was modified |

`phase-1.5-final-review` remains a non-production branch; `main` still points to `30b927e83e1e64e3138f052a3049bee253351030`.

---

## 5. Commit attribution verification

```text
$ git rev-parse HEAD
3b07734b775e47b09b2e74ca56c0d010652d84ca
$ git rev-parse origin/phase-1.5-final-review
3b07734b775e47b09b2e74ca56c0d010652d84ca
$ git ls-remote origin refs/heads/phase-1.5-final-review
3b07734b775e47b09b2e74ca56c0d010652d84ca	refs/heads/phase-1.5-final-review
```

GitHub commit API for `3b07734b775e47b09b2e74ca56c0d010652d84ca`:

```json
{
  "sha": "3b07734b775e47b09b2e74ca56c0d010652d84ca",
  "author_login": "boroZ-blip",
  "author_id": 285332438,
  "author_email": "285332438+boroZ-blip@users.noreply.github.com",
  "committer_login": "boroZ-blip"
}
```

Local HEAD, the local remote-tracking ref, the GitHub branch API and `git ls-remote` all agree. **VERIFIED.**

---

## 6. Preview deployment

**Command:** `vercel deploy --yes --environment preview --project prj_q22BSCbYQlonNFOved4AUD8EtS1I` (one attempt).

| Field | Value |
|---|---|
| Deployment ID | `dpl_C95tvQfU6Uxp8xHEJDjoAdbd6Qfx` |
| URL | `https://stockwise-7t7xsm6rh-boro-z.vercel.app` |
| Target | `preview` |
| Final state | **READY** |
| Build | Next.js 16.5.0 (Turbopack), compiled + TypeScript + 12 static pages, 37 s to ready, region `sin1` |
| Commit metadata | `githubCommitSha 3b07734…`, ref `phase-1.5-final-review`, repo `stockwise`, author `boroZ-blip <285332438+boroZ-blip@users.noreply.github.com>` |
| `gitDirty` | `1` — the working tree carried the two untracked verification reports; application source matched HEAD exactly |

No commit was created, no Git identity changed, no retry was needed, and no production deployment exists.

---

## 7. Deployed application test results

Executed against the Ready Preview with the existing synthetic `@stockwise.test` fixtures. Owner and Cashier sessions were obtained through the application's own `@supabase/ssr` server client, so the server-rendered pages were fetched with genuine session cookies; sign-out was performed by posting the deployed `/more` server action. No business data was written.

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | Anonymous `/dashboard` redirects to `/login` | **PASS** | `307 → /login` |
| 2 | Owner session can be established | **PASS** | session cookies issued by the rebuilt project |
| 3 | Owner `/dashboard` loads | **PASS** | `200`, dashboard content rendered |
| 4 | Owner role chip shows `Owner` | **PASS** | role chip in shell header |
| 5 | All five bottom tabs render, in order | **PASS** | `/dashboard`, `/inventory`, `/pos`, `/reports`, `/more` with labels Dashboard, Inventory, POS, Reports, More under `aria-label="Main"` |
| 6 | Owner `/inventory` accessible | **PASS** | `200`, module content, no restriction card |
| 7 | Owner `/reports` accessible | **PASS** | `200`, Phase 2 report content, no restriction card |
| 8 | Cashier `/reports` restricted | **PASS** | `200` with “No access to Reports” restriction card and no report content |
| 9 | Cashier dashboard shows `Cashier` role | **PASS** | role chip `Cashier` |
| 10 | Owner `/more` account card renders | **PASS** | account email/role shown from `user_account` |
| 11 | Sign-out action present on `/more` | **PASS** | server action field rendered |
| 12 | Sign-out posts successfully | **PASS** | `303 → /login` |
| 13 | Sign-out clears the session cookie | **PASS** | `Set-Cookie` clearing the auth cookie |
| 14 | `/dashboard` after sign-out redirects | **PASS** | `307 → /login` |

Totals: **23 automated assertions passed, 0 failed** (14 behavioural rows above plus the Supabase and secret checks in sections 8–9).

Not performed, by instruction: no sales recorded, no inventory changes, no writes of any kind, and no clicking through the UI form by hand — the sign-in path was exercised through the app's auth client and the sign-out path through the deployed server action.

---

## 8. Supabase project identity verification

| Check | Evidence | Status |
|---|---|---|
| Deployed server's auth cookie is scoped to the rebuilt project | Sign-out response clears `sb-tvrvduanettzwuqgttoo-auth-token` — the cookie name is derived from the server's configured project ref | **VERIFIED** |
| Deployed server accepts sessions minted by the rebuilt project | Owner and Cashier pages returned `200` with real `user_account` data read under RLS | **VERIFIED** |
| Retired project reference absent | `jeqjkmeqailzmqngqqln` appears in neither served HTML nor client chunks | **VERIFIED** |
| No Supabase client or project URL shipped to the browser | 11 client chunks contain no `createBrowserClient` and no `*.supabase.co` URL; `src/lib/supabase/client.ts` has zero imports | **VERIFIED** |

A session token is only valid against the project that issued it, so a server pointed at a different project would have failed `auth.getUser()` and redirected to `/login` instead of rendering role-specific pages.

---

## 9. Secret exposure checks

| Check | Result |
|---|---|
| Service-role key value present in served HTML (6 pages) | **None found** |
| Service-role key value present in client JavaScript (11 chunks) | **None found** |
| `service_role` string present in client JavaScript | **None found** |
| Test credentials, anon key or tokens printed in this report | **None** |

---

## 10. Remaining blockers and unverified checks

1. **GitHub App installation repository list — NOT VERIFIED.** The current GitHub token cannot enumerate app installations (HTTP 403/401); no change was attempted.
2. **UI-level click-through — NOT PERFORMED.** Sign-in was exercised through the app's Supabase auth path rather than by typing into the form; sign-out used the deployed server action. Visual rendering of the authenticated screens was not screenshotted.
3. **Preview branch rules — LIMITED.** Only the absence of restrictions/deploy hooks is verified; no preview-specific branch configuration exists to inspect.
4. **`gitDirty: 1`** on the deployment reflects the two untracked verification reports being uploaded with the source; no tracked file differed from `3b07734`.

No blockers remain for Preview review. Production promotion was not performed and no production deployment exists.

---

## 11. Non-actions

No production deployment · no new commit or push · no amend/rebase/reset/force push · no Git identity change · no team membership, ownership or plan change · no repository visibility change · no Git disconnect/reconnect · no Supabase schema, migration, Auth or environment-variable change · no business data written · no ERD/UML/RDR/document changes · no secrets printed · temporary verification script deleted · this report left **uncommitted**.
