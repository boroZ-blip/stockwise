# STOCKWISE — Vercel Readiness

**Audit date:** 2026-12-04 · **Read-only.** Nothing was deployed, linked, promoted or configured.
No token or secret is reproduced in this document.

---

## 1. Verdict

**Not deployable today — because there is no application to deploy.** The Vercel CLI is installed, but
the session is **not authenticated** (the stored token is rejected), and there is **no Vercel project, no
`vercel.json`, no build script**, and **no git repository** in the workspace.

| Question | Answer |
|---|---|
| Vercel CLI installed? | **Yes** — 59.0.0, global npm install (`vercel`). Latest release is 68.6.0. |
| Authenticated? | **No.** `vercel whoami` → *"The specified token is not valid. Use `vercel login`…"* |
| Vercel project configuration? | **None.** No `vercel.json`, no `vercel.ts`, no `.vercel/` directory, no `project.json` link. |
| Repository connected to a Vercel project? | **No.** There is no git repository at all, so no Git integration can exist. (Safely verified: absence of `.vercel/project.json` + `vercel whoami` failure.) |
| Build scripts configured? | **None.** No `package.json` at root, therefore no `build` / `install` / `dev` scripts. |
| Environment variable names documented? | **None.** No `.env.example`, no README section, no `vercel.json` `env` block. |
| Can the current app be deployed? | **No.** Nothing to build; no framework preset would be detected. |

---

## 2. Evidence

```
$ vercel --version
Vercel CLI 59.0.0

$ vercel whoami
Vercel CLI 59.0.0 (Node.js 24.15.0)
Error: The specified token is not valid. Use `vercel login` to generate a new token.

$ ls ~/.vercel                     → No such file or directory
$ ls "$LOCALAPPDATA/com.vercel.cli" → only a Cache/ directory (no auth.json)
$ find . -name vercel.json -o -name .vercel   → nothing
```

The CLI writes project links to `.vercel/project.json`; that path does not exist, so no project can be
linked. No `vercel project ls`, `env ls`, or `deploy` command was run beyond the read-only identity check.

---

## 3. What a Vercel deployment of Stockwise will require

These are prerequisites for a working live deployment in Phase 1/2 — none of them exist yet:

1. **A git repository.** Vercel's primary (and recommended) model is Git-integration deploys with preview
   per branch. This workspace has no `.git`. Initialising the repository and adding a remote is the first
   deployment prerequisite.
2. **A committed Next.js app.** Vercel auto-detects Next.js; a `package.json` with `build`, `dev` and
   `start`/`next build` is sufficient — a `vercel.json` is *not* required for a standard Next.js App Router
   project. Add one only if overrides are genuinely needed (regions, headers, cron).
3. **A valid Vercel session** (`vercel login`) or a `VERCEL_TOKEN` in the CI environment for CLI deploys.
4. **Environment variables set per environment** (Preview / Production) in Vercel:
   - `NEXT_PUBLIC_SUPABASE_URL` — public, safe for the browser
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or publishable key) — public, protected by RLS
   - any server-only Supabase key (service role) **must not** be exposed with a `NEXT_PUBLIC_` prefix
   - `.env.example` should document the names with empty values.
5. **Supabase Auth redirect allow-list entries** for both the production domain and the Vercel preview
   domains (`https://<project>.vercel.app`, plus wildcard preview URLs if previews must sign in).
6. **A decision on preview vs. production data.** Preview deployments must not talk to the production
   database with service-role privileges. Recommended: a separate Supabase dev project (or Supabase
   branching) for previews.
7. **A minimal smoke check** after the first deploy: sign-in, one sale recorded end-to-end, RLS respected
   for a Cashier account.

---

## 4. Project-shape compatibility notes (for planning, not action)

- **Framework:** Next.js App Router on Vercel is fully supported (server components, server actions, route
  handlers, middleware for session refresh).
- **Offline requirements (FR-099..104)** cannot be satisfied by Vercel itself — the PWA/offline queue lives
  in the browser (service worker + IndexedDB) and syncs to Supabase. Vercel only serves the app. This is an
  architecture constraint, not a Vercel limitation.
- **NFR-020..028 (auto-save, daily backup, restore):** Vercel's serverless functions cannot own a scheduled
  backup process. Daily backups must be a Supabase-side concern (Supabase's own backups on paid plans, or a
  scheduled export), and the "restore" requirement must be answered explicitly rather than assumed.
- **Function timeouts / no long-running processes:** any heavy report must be a query, not a background job.

---

## 5. Blockers before the first deployment (owner action)

| # | Blocker | Notes |
|---|---|---|
| V-1 | `vercel login` (token invalid) | Deployment cannot start until the session is valid |
| V-2 | No git repository / remote | Required for Git-integration deploys and any rollback story |
| V-3 | No app / no build script | Produced by Phase 1 scaffolding |
| V-4 | Supabase env vars not defined | Names must be documented and values set in Vercel per environment |
| V-5 | Domain / preview URL allow-list in Supabase Auth | Needed before sign-in can work on the deployed origin |
| V-6 | CLI version (59.0.0 vs 68.6.0) | Cosmetic; upgrade before scripting deploys |

None of these were acted on during this audit.
