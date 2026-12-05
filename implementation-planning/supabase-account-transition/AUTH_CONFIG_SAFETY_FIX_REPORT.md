# STOCKWISE — Auth Configuration Safety Fix

**Date:** 2026-12-04 · **Branch:** `phase-1.5-final-review` · **Base commit:** `578f0c5`
**Scope:** one local configuration value. **Nothing was pushed to Supabase; no live project setting was changed.**

Status legend: **VERIFIED** · **NOT VERIFIED** · **NOT EXECUTED**.

---

## 1. Why this change was needed

The repository's `supabase/config.toml` declared the email provider as **disabled**, while the verified live
project (`tvrvduanettzwuqgttoo`) authenticates every user with email + password. The CLI itself warns about
exactly this combination:

> `Warning: auth.email.enabled = false turns off the email provider, so existing users can no longer sign in
> with email (password, magic link or OTP). To block new signups only, set auth.enable_signup = false and keep
> auth.email.enabled = true.`

The file was never the source of live truth (the rebuild applied Auth settings from a temporary config — see
`SUPABASE_REBUILD_REPORT.md` §6), so the risk was not immediate. The risk was latent: any future
`supabase config push` from the repository would have applied `enabled = false` and locked every user out.
Correcting it now removes that trap.

---

## 2. The change

| | Setting | Value |
|---|---|---|
| **Before** | `[auth.email] enabled` (line 29) | `false` |
| **After** | `[auth.email] enabled` (line 29) | `true` |

Nothing else in the file was touched — not `[auth] enabled`, `site_url`, `additional_redirect_urls`,
`jwt_expiry`, `enable_signup`, `enable_confirmations`, and not the `[api]`, `[db]`, `[db.seed]` sections or
`project_id`.

### 2.1 Files changed

| Path | Change |
|---|---|
| `supabase/config.toml` | 1 line: `enabled = false` → `enabled = true` under `[auth.email]` |
| `implementation-planning/supabase-account-transition/AUTH_CONFIG_SAFETY_FIX_REPORT.md` | new (this report) |

Left uncommitted for review, as instructed.

---

## 3. Diff verification

```
$ git diff -- supabase/config.toml
diff --git a/supabase/config.toml b/supabase/config.toml
index 2e6b9d6..369faab 100644
--- a/supabase/config.toml
+++ b/supabase/config.toml
@@ -26,5 +26,5 @@ jwt_expiry = 3600
 enable_signup = false

 [auth.email]
-enabled = false
+enabled = true
 enable_confirmations = false

$ git diff --stat
 supabase/config.toml | 2 +-
 1 file changed, 1 insertion(+), 1 deletion(-)

$ git status --porcelain
 M supabase/config.toml
```

**VERIFIED:** one hunk, one changed line, one modified file. No whitespace churn, no reordering, no other
section altered. (Git's LF→CRLF notice is the repository's normal line-ending behaviour on Windows and does
not alter this hunk.)

---

## 4. Validation

| Step | Command | Result | Status |
|---|---|---|---|
| CLI validation of the edited file | `npx --no-install supabase config validate` | `✓ supabase\config.toml is valid`, exit `0` | **VERIFIED** |

`config validate` is documented by the CLI as **local only** (`Validate the project config file  [local only]`),
so it performs no network write. `config diff`, `config pull` and `config push` were **not** used (the first
would only compare, the other two act on the remote).

---

## 5. Live configuration — read-only confirmation

Read-only `GET /auth/v1/settings` on the replacement project (anon key only, no writes):

```
HTTP 200 | host: tvrvduanettzwuqgttoo.supabase.co
disable_signup: true | external.email: true | mailer_autoconfirm: false
```

| Claim | Evidence | Status |
|---|---|---|
| Live project is `tvrvduanettzwuqgttoo` | request host | **VERIFIED** |
| Email/password authentication remains **enabled** | `external.email: true` | **VERIFIED** |
| Public sign-up remains **disabled** | `disable_signup: true` | **VERIFIED** |
| Email confirmations | `mailer_autoconfirm: false` | **VERIFIED** (unchanged) |
| Site URL / redirect URLs | not queried by this endpoint; unchanged because no push occurred | **NOT EXECUTED** (deliberately untouched) |

The new local value now **agrees** with live: email provider on, signup off.

---

## 6. Explicit non-actions

| Prohibited action | Performed? |
|---|---|
| `supabase config push` | **No** — not run |
| `supabase config pull` / `config diff` | **No** |
| `supabase db push` / migrations | **No** |
| Change any live Auth setting, Site URL or redirect URL | **No** |
| Change environment variables or keys | **No** — `.env.local` untouched |
| Modify application source (`src/`) | **No** |
| Modify schema, policies, functions, triggers, seed data | **No** — `supabase/migrations/`, `supabase/seed.sql` untouched |
| Deploy to Vercel | **No** |
| Amend or rewrite the six-report checkpoint `578f0c5` | **No** — history unchanged |

`git diff` across `src/`, `supabase/migrations/`, `vercel.json`, `.vercel/` and `design-reference/` is empty;
the only modified tracked file in the working tree is `supabase/config.toml`.

---

## 7. Follow-up (not part of this task)

- When a stable deployment origin exists, set the project's Site URL and redirect URLs (they currently point
  at `http://localhost:3000` plus a Vercel preview wildcard, applied during the rebuild).
- The command `supabase config diff` is now safe to run for a review of local-versus-live, because the local
  file no longer declares an email-provider shutdown. It will still report `api.schemas` and redirect
  differences; those are expected and should not be pushed blindly.
- Commit this change whenever you are satisfied with the diff.
