# STOCKWISE — Signup Configuration Review

**Date:** 2026-12-04 · **Scope:** investigation only — **no live Auth setting, no `supabase config push`, no local config edit was made.**
**Question:** the repository claims signup is disabled; the live project reports `disable_signup: false`. Which is correct for Stockwise, and does closing the gap break anything?

Status legend: **VERIFIED** (evidence quoted below) · **NOT VERIFIED** · **REQUIRES USER CONFIRMATION**.

---

## 1. The discrepancy, stated precisely

| Source | Setting | Value |
|---|---|---|
| `supabase/config.toml` (local) | `[auth] enable_signup` | `false` |
| `supabase/config.toml` (local) | `[auth.email] enabled` | `false` |
| `supabase/config.toml` (local) | `site_url` / `additional_redirect_urls` | `http://localhost:3000` only |
| Live project `GET /auth/v1/settings` | `disable_signup` | **`false`** → public signup **open** |
| Live project `GET /auth/v1/settings` | `external` providers | `email: true` |
| Live project `GET /auth/v1/settings` | `mailer_autoconfirm` | `false` |

All six rows are **VERIFIED** (file read + live settings endpoint, this session and the previous audit).

One important asymmetry the previous audit did not call out: the two local values point in **opposite
directions** for the deployed app. `enable_signup = false` is a *security posture* that was intended to
apply to the cloud project; `[auth.email] enabled = false` is a *local-stack* setting that would break
the deployed app if it were ever applied, because email/password sign-in **is** the live login method.
Any fix must change the first without touching the second (see §6).

---

## 2. What the repository actually does (evidence)

### 2.1 No registration surface exists

| Check | Result | Status |
|---|---|---|
| Route list under `src/app/` | `access-recovery`, `dashboard`, `inventory`, `login`, `more`, `pos`, `reports`, `unauthorized` (+ layout/error/loading/not-found) — **no** `signup`, `register`, `invite`, `onboarding` | **VERIFIED** |
| `supabase.auth.signUp` calls in `src/` | **none** (`grep -rIl 'signUp' src` → no files) | **VERIFIED** |
| Login form fields | email + password + hidden `next`; error text "Invalid email or password."; **no "Create account" link** | **VERIFIED** (`src/app/login/login-form.tsx`) |
| Only outbound link from login | "Forgot password?" → `/access-recovery` | **VERIFIED** (`src/app/login/page.tsx`) |
| Auth calls used by the app | `signInWithPassword`, `signOut` (`login/actions.ts`), `resetPasswordForEmail` (`access-recovery/actions.ts`) | **VERIFIED** |
| OAuth / magic-link / phone login | none — no `signInWithOAuth`, no `signInWithOtp` in `src/` | **VERIFIED** |

### 2.2 Accounts are provisioned by a trusted admin operation

`scripts/seed-test-users.mjs` (**VERIFIED**, read in full):

- uses `createClient(url, SUPABASE_SERVICE_ROLE_KEY)` — the **service-role** key, server-side only;
- calls `admin.auth.admin.createUser({ email, password, email_confirm: true, app_metadata: { stockwise_test_account: true } })`;
- then `upsert`s a matching `public.user_account` row (`full_name`, `username`, `email`, `status: "active"`, `role_id`) looked up from `public.role`;
- supports `--cleanup` to delete the four auth users;
- never prints the password (read from `SEED_TEST_USER_PASSWORD`).

This is an **administrator-controlled account-creation workflow**, executed out-of-band, not a
self-service one. `AUTHENTICATION_AND_RBAC.md` §6–7 states the same: *"Accounts are provisioned by a
trusted operation, not self-service"*, and *"No public registration"*.

### 2.3 The data model would reject a self-registered user anyway

| Fact | Consequence | Status |
|---|---|---|
| `user_account.user_id UUID PRIMARY KEY REFERENCES auth.users(id)` | a new `auth.users` row has **no** `user_account` row | **VERIFIED** (migration 1) |
| `user_account` has **no INSERT policy** and no INSERT grant to `authenticated` | a browser cannot create its own profile row or choose a role | **VERIFIED** (`rls_policies.sql`, grants) |
| Every RLS helper (`current_app_role()`, `is_active_account()`) returns NULL/false without an active `user_account` | a self-registered user sees **no data at all** | **VERIFIED** |
| App routing | "Account without a provisioned row → `/unauthorized`" | **VERIFIED** (`AUTHENTICATION_AND_RBAC.md` §routing) |

So even with signup open, a self-registered account is inert: it can authenticate and reach nothing.
That limits the *severity* of the gap but does not make it correct — it still creates rows in
`auth.users`, can consume email quota, and gives an attacker a foothold to probe.

### 2.4 Approved scope

| Evidence | Statement | Status |
|---|---|---|
| `AUTHENTICATION_AND_RBAC.md` §4 | `user.manage` (FR-022) is Owner/Manager only | **VERIFIED** |
| `AUTHENTICATION_AND_RBAC.md` §7 | "Role administration (FR-022): accounts are provisioned by a trusted operation, not self-service" | **VERIFIED** |
| `PHASE_1_IMPLEMENTATION_REPORT.md` §9 | "No email delivery, no password-reset UI, **no self-registration**, no user invitation flow (accounts are provisioned by a trusted script)" | **VERIFIED** |
| `FEATURE_IMPLEMENTATION_MATRIX.md` | "User account & role management (FR-022) — **Not implemented**" (no admin screen yet) | **VERIFIED** |
| Any approved requirement for public registration | **none found** in the audit, requirements or phase reports | **NOT VERIFIED (no such requirement exists in the documents read)** |

---

## 3. Answers to the six questions

### 3.1 Does Stockwise currently expose public self-registration?

**No — in the application. Yes — in the Supabase project.** There is no UI, route or `signUp` call
(**VERIFIED**), but `POST /auth/v1/signup` is currently accepted by the live project because
`disable_signup: false` (**VERIFIED**). A determined caller with the public anon key could create auth
users today, though they would be unable to read any data (§2.3).

### 3.2 Does the approved project scope require public registration?

**No — VERIFIED by absence of any such requirement** and by the documents that state accounts are
provisioned by a trusted operation. Stockwise is a single-shop POS whose staff accounts are created for
them by an Owner. The approved model has no self-service onboarding: `user.manage` (FR-022) is an
Owner/Manager administrative function, and the RLS design assumes someone deliberately assigns a role.

### 3.3 Is there an administrator-controlled account-creation workflow?

**Yes — VERIFIED**, but it is a **script**, not a UI:
`scripts/seed-test-users.mjs` (service-role Admin API + `user_account` upsert). There is **no admin
screen yet** (`FEATURE_IMPLEMENTATION_MATRIX.md`: FR-022 "Not implemented"), so today the "workflow" is
running that script (or an equivalent Admin API call) with the role chosen in code. A Phase 2 user-
management screen would use the same Admin API surface.

### 3.4 Would disabling public signup break any current approved workflow?

**No — VERIFIED**, because every current flow is unaffected by `disable_signup`:

| Flow | Uses | Affected by `disable_signup`? |
|---|---|---|
| Staff sign-in | `signInWithPassword` | **No** |
| Password recovery | `resetPasswordForEmail` (existing user) | **No** — it resets an existing account, it does not create one |
| Test-account provisioning | `admin.auth.admin.createUser` (service role) | **No** — Admin API bypasses the public signup switch |
| Future invitation flow (Phase 2) | `admin.inviteUserByEmail` / admin create + reset | **No** — also admin-gated |
| Sign-out, session refresh | GoTrue token endpoints | **No** |
| The four existing users | already in `auth.users`, all confirmed | **No** |

The one thing that *would* break if someone "fixed" the wrong value: turning off
`[auth.email] enabled` on the **live** project would disable email/password sign-in itself — i.e. the
whole app. That local value must stay local.

### 3.5 Does `disable_signup` control only new registration?

**Yes.** GoTrue's `disable_signup` gates the public signup endpoint (`POST /auth/v1/signup`) only. It
does not affect password sign-in, token refresh, password recovery, or Admin API user creation.
**Status: VERIFIED as documented GoTrue behaviour; deliberately NOT exercised end-to-end**, because
testing it would require an actual `signup` request that, while the flag is `false`, would **create a
user** — a write this task forbids.

### 3.6 Is the drift intentional or accidental?

**Accidental — by omission. VERIFIED reasoning:**

1. `supabase/config.toml` states its own purpose in a header comment: *"Cloud-only workflow: this config
   exists so the Supabase CLI knows the project layout for `link` / `db push`. Do not run `supabase start`
   (no local stack)."* It is a **local-stack description**, not an applied policy.
2. The Phase 1 workflow pushed **migrations only** (`supabase db push --remote` — recorded in
   `DATABASE_MIGRATION_REPORT.md`). `supabase config push` was never part of the sequence, and no report
   claims auth settings were applied to the cloud.
3. Therefore the cloud project kept its **default** (`disable_signup: false`) while the file recorded the
   intended posture (`enable_signup = false`).
4. The *intent* is unambiguous: the config file, `AUTHENTICATION_AND_RBAC.md` §6/§7 and the Phase 1 report
   §9 all state "no public registration" independently of each other.

Conclusion: **the file is right about intent, the project is wrong about state, and nothing was ever run to
reconcile them.** This is a documentation/configuration-process gap, not a deliberate decision to keep
signup open.

---

## 4. Confirmed behaviour summary

| # | Statement | Status |
|---|---|---|
| 1 | The app has no registration UI, route or auth call | **VERIFIED** |
| 2 | The live project accepts public signup today | **VERIFIED** |
| 3 | A self-registered user would obtain no data (no `user_account`, no INSERT policy, RLS helpers false) | **VERIFIED** |
| 4 | Accounts are created through the service-role Admin API by a script | **VERIFIED** |
| 5 | Disabling `disable_signup` (i.e. setting it `true`) breaks none of the current flows | **VERIFIED by flow analysis** |
| 6 | The email provider must stay **enabled** on the live project | **VERIFIED** (sign-in + recovery depend on it) |
| 7 | No approved requirement calls for public registration | **NOT VERIFIED as existing — none found** |
| 8 | Live redirect URL allow-list / Site URL / templates | **REQUIRES USER CONFIRMATION** (not exposed by `/auth/v1/settings`) |

---

## 5. Recommended configuration

| Setting | Live project (recommended) | Local `config.toml` | Rationale |
|---|---|---|---|
| Public signup (`disable_signup`) | **`true`** (signup off) | keep `enable_signup = false` | matches the approved "no self-registration" model; removes inert-account noise |
| Email provider | **keep enabled** | leave as-is (local-stack only) | it is the live login method |
| Email confirmations (`mailer_autoconfirm`) | keep `false` | `enable_confirmations = false` | moot while signup is off; harmless |
| Site URL / redirect URLs | confirm they point at the real deployment origin | `http://localhost:3000` locally | needed for password recovery links; **REQUIRES USER CONFIRMATION** today |

**Do not** run `supabase config push` to achieve this as part of the transition: it would also try to
apply `[auth.email] enabled = false`, the Site URL and the local redirect list to the cloud project —
exactly the settings that must **not** change. The single intended change is one toggle in
**Dashboard → Authentication → Sign In / Providers → Email → "Allow new users to sign up" = off**.

---

## 6. Potential impact

| Change | Impact | Mitigation |
|---|---|---|
| Signup off | A self-registered probe can no longer create `auth.users` rows; no current flow depends on signup | none needed |
| Signup off | If a future Phase 2 flow wanted self-service onboarding, it would have to be explicitly re-enabled | onboarding is admin-provisioned by design (FR-022) |
| Signup off | Nothing about the four test users, their sessions, RLS or the app changes | — |
| Doing nothing | Inert accounts can accumulate in `auth.users`; each probe consumes an email attempt when `mailer_autoconfirm` is false | low severity, but avoidable |
| Wrong fix (email provider off) | **App-wide sign-in outage** | never apply the local `[auth.email] enabled = false` to the cloud |

---

## 7. Required user decision

**D-SIGNUP — approve turning public signup off on the live Stockwise project?**

- **Recommended:** yes, as a **separate, deliberate** Dashboard change with a screenshot before/after, not
  bundled into the ownership transition (so a failed handover can never be confused with an auth change).
- **Not authorised in this task. NOT EXECUTED.**
- If approved later, the verification is: sign-in still works for `owner@stockwise.test`, password recovery
  still returns the neutral "sent" state, and a `signup` attempt is refused.

**D-SIGNUP-2 — how should Phase 2 create accounts?** (deferrable) Keep the service-role script, or build
the FR-022 admin screen that calls the Admin API from a server action. Both are unaffected by
`disable_signup`.
