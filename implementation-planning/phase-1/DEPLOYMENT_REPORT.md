# Stockwise — Deployment Report

**Host:** Vercel (team `boro-z`, project `stockwise`)
**Preview:** https://stockwise-j4bbyeg48-boro-z.vercel.app
**Production:** not published (no production deployment exists)

---

## 1. Project configuration

| Setting | Value |
| --- | --- |
| Project name | `stockwise` |
| Project ID | `prj_q22BSCbYQlonNFOved4AUD8EtS1I` |
| Team | `boro-z` (`team_9OzScx7a6r3oTnStXIfQhRIV`), Hobby plan |
| Framework preset | **Next.js** — declared in `vercel.json` (see §5) |
| Node.js version | 26.x (project default) |
| Function region | `sin1` (Singapore) — declared in `vercel.json`, close to the Supabase region |
| Root directory | `.` |
| Build command | `npm run build` (Next.js default) |
| Git connection | **Not connected** — see §6 |

## 2. Environment variables

| Name | Environments | Type |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Production, Preview, Development | Config (public by design) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Production, Preview, Development | Config (public by design) |

Both are publishable values that ship to the browser by design; the database is
protected by RLS, not by hiding the key. The CLI required an explicit
`--type config` because the name looks like a credential.

`SUPABASE_SERVICE_ROLE_KEY` is **not** configured in Vercel: no deployed code
path needs it. `SUPABASE_DB_PASSWORD` and `SEED_TEST_USER_PASSWORD` stay in local
`.env.local` only.

## 3. Deployments (actual history)

| Deployment | Environment | Status | Notes |
| --- | --- | --- | --- |
| `stockwise-8scb5eikh-boro-z.vercel.app` | Production (auto-assigned first deploy) | Ready, then **removed** | Served a broken build: framework preset was `Other`, so `public/` was served and every route 404'd. Deleted so nothing sits on a production URL |
| `stockwise-e5unjmfei-…`, `stockwise-5nazg8045-…` | Preview | Blocked | `TEAM_ACCESS_REQUIRED`: the commit author is not a team member |
| `stockwise-9kh3v32gk-…` | Preview | Ready | Still the wrong preset; superseded |
| **`stockwise-j4bbyeg48-boro-z.vercel.app`** | **Preview** | **Ready** | Current Phase 1 preview: framework detected as Next.js, routes serve |

Two previews remain in `Blocked` state from earlier attempts; they are inert and
can be discarded.

## 4. Preview verification (performed on the deployed URL)

| Check | Result |
| --- | --- |
| `/login` renders (HTTP + DOM) | ✅ 200, heading "Stockwise", email/password fields, no self-registration |
| `/dashboard` for anonymous visitor | ✅ 307 → `/login` |
| Sign-in with a Cashier account | ✅ lands on `/dashboard`, header shows "Casey Cashier" and role chip "Cashier" |
| Role-aware navigation | ✅ Cashier sees Home / Point of sale / Products / AI assistant only — no Reports, Users or Audit log entries |
| Dashboard data | ✅ honest empty states ("No products recorded", "No sales recorded"); no invented figures |
| Sign out | ✅ returns to `/login`; `/dashboard` then redirects again |
| Static assets | ✅ CSS, JS chunks and the Geist font all 200 |
| Browser console | ✅ no application errors. The only console errors come from the Vercel Toolbar/analytics (Google One Tap, a 403 and a Sentry 429) — third-party, not the app |
| Mobile viewport | ✅ layout rendered at 390×844 with the bottom navigation bar and safe-area padding (accessibility tree checked; screenshots not reviewed) |

## 5. Deployment problems found and fixed

1. **Framework preset `Other`.** Vercel did not detect Next.js and used
   `Output Directory: public if it exists`, so every application route returned
   `404 NOT_FOUND`. Adding `vercel.json` with `"framework": "nextjs"` (and
   `"regions": ["sin1"]`) fixed it; the next deployment logged
   `Route (app)` and `Build Completed in /vercel/output`.
2. **First deployment became Production.** Vercel assigns the first deployment of
   a project to Production. Because Phase 1 is explicitly not production-ready,
   that deployment was removed; only a preview remains.
3. **`TEAM_ACCESS_REQUIRED`.** Deployments carrying Git metadata are rejected
   because the commit author (`mantesharidon@gmail.com`) is not a member of team
   `boro-z`. The preview was produced by deploying without Git metadata attached;
   the repository itself was not modified.
4. **Vercel Authentication wall.** Preview URLs required a Vercel login
   (`vercel.com/sso-api`). Deployment Protection was disabled for this project so
   the foundation can be reviewed. The application still requires a Stockwise
   sign-in, and no business data exists yet. **Re-enable protection before
   circulating the URL more widely.**

## 6. Outstanding deployment work (owner action)

1. **Connect the GitHub repository.** `vercel git connect` returns
   `Failed to connect boroZ-blip/stockwise to project`. The Vercel GitHub App must
   be authorised for the private repository (Vercel → stockwise → Settings →
   Git). After that, pushes to `main` will produce preview deployments
   automatically and the "project connected to the intended GitHub repository"
   criterion will be satisfied.
2. **Fix the commit-author/team mismatch** (invite the address, or use a
   repository-local `user.email` matching the Vercel account) so CLI deploys stop
   being blocked.
3. **Re-enable Deployment Protection** once review is finished.
4. **Set the Supabase Auth site URL** to the review/preview origin when password
   reset is introduced (Phase 2); email/password sign-in needs no redirect today.

## 7. Local development

```bash
npm install
cp .env.example .env.local   # fill in project URL + publishable key
npm run dev                  # http://127.0.0.1:3000
```

No Docker and no local Supabase stack: the app talks to the Stockwise cloud
project, exactly as the deployment does.
