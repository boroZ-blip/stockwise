# Stockwise — Authentication and RBAC

**Mechanism:** Supabase Auth (email + password) with `@supabase/ssr` cookie
sessions, plus PostgreSQL RLS as an independent enforcement layer.

---

## 1. Authentication flow

| Step | Where | Behaviour |
| --- | --- | --- |
| Request arrives | `src/proxy.ts` → `src/lib/supabase/proxy.ts` | Next.js 16 proxy (formerly middleware) refreshes the session cookie with `supabase.auth.getUser()`, which revalidates the token with the Auth server |
| Unauthenticated + protected path | `proxy.ts` | Redirect to `/login`, preserving the intended path in `?next=` for non-dashboard paths |
| Authenticated + `/login` | `proxy.ts` | Redirect to `/dashboard` |
| Sign-in | `src/app/login/actions.ts` (`signIn`) | Server Action validates input with zod, calls `signInWithPassword`, then redirects to a validated internal path |
| Failed sign-in | `signIn` | Generic message ("Those credentials were not accepted") — never reveals whether the account exists |
| Page render | `src/lib/auth/session.ts` | `requireAccount()` re-checks auth **and** loads the account row with its role; redirects to `/login` (no session) or `/unauthorized` (no account / deactivated) |
| Sign-out | `signIn`'s sibling `signOut` | Server Action calls `supabase.auth.signOut()` and redirects to `/login` |
| Session refresh failure | `src/lib/supabase/server.ts` | `setAll` swallows the read-only-cookie error in Server Components; the proxy keeps the cookie current |

Only the publishable/anon key reaches the browser. The service-role key is never
imported by application code and is not present in any Vercel environment.

## 2. Sessions and redirects — verified behaviour (deployed preview)

| Check | Result |
| --- | --- |
| `/login` renders for anonymous visitor | ✅ 200, "Sign in · Stockwise" |
| `/dashboard` for anonymous visitor | ✅ 307 → `/login` |
| Correct credentials | ✅ lands on `/dashboard`, title "Dashboard · Stockwise" |
| Wrong credentials | error message rendered in the form's alert region (code path in `signIn`) |
| Sign out | ✅ returns to `/login`; subsequent `/dashboard` redirects again |
| Account without a provisioned row | → `/unauthorized` |
| Deactivated account | → `/unauthorized` (also blocked by every RLS policy) |

## 3. Roles

The four approved roles are rows in `public.role` and are the only accepted
`role_name` values (CHECK constraint): **Owner, Manager, Cashier, Inventory
Staff**. The Figma-only "Admin" label is not a role (ERD conflict C1-2 resolved
in favour of the RDR).

Roles come from `user_account.role_id` — never from a client claim. A user cannot
select a role at sign-in, and no public registration flow exists.

## 4. Permission matrix (application layer)

`src/lib/auth/roles.ts` is the single source used by both the server gates and the
navigation. Each row cites the authoritative requirement.

| Permission | Owner | Manager | Cashier | Inventory Staff | Source |
| --- | :-: | :-: | :-: | :-: | --- |
| `product.view` | ✅ | ✅ | ✅ | ✅ | FR-013, Table 1.1 |
| `product.manage` (non-price fields) | ✅ | ✅ | — | ✅ | FR-013 |
| `product.price.change` | ✅ | ✅ | — | — | FR-015, BR-05 |
| `stock.record` | ✅ | ✅ | — | ✅ | FR-013, FR-043 |
| `stock.count` | ✅ | ✅ | — | ✅ | FR-033/FR-034 |
| `inventory.adjust` | ✅ | ✅ | — | — | FR-018, BR-05/BR-06 |
| `sale.record` | ✅ | ✅ | ✅ | — | FR-012 |
| `return.refund.record` | ✅ | ✅ | — | — | FR-019 |
| `transaction.correct` | ✅ | ✅ | — | — | FR-020 |
| `transaction.cancel` | ✅ | ✅ | — | — | FR-066, BR-12 |
| `report.view` | ✅ | ✅ | — | — | FR-047, Table 1.1 |
| `user.manage` | ✅ | ✅ | — | — | FR-022 |
| `audit.view` | ✅ | ✅ | — | — | FR-096, Table 1.1 |
| `ai.chat.use` | ✅ | ✅ | ✅ | ✅ | FR-105…114 (conversations are owner-only by RLS) |

Owner and Manager are intentionally identical: BR-06 gives both full access to
the controlled functions, and the Owner/Manager scope difference is open (Q-E).

## 5. Two enforcement layers

1. **Server application layer** — `requireAccount()` and
   `requirePermission(permission)` run inside every protected page/Server Action.
   `requireAccount` is cached per request via React `cache`, so a layout and its
   page resolve the account once.
2. **PostgreSQL RLS** — independent of the UI and of the application server. A
   forged request that skips the UI still meets the policies described in
   `RLS_POLICY_REPORT.md`.

Hiding a navigation entry is never treated as security: the same permission that
hides a link is checked again on the server, and the table is protected in the
database.

## 6. Test accounts

| Role | Email | Provisioning |
| --- | --- | --- |
| Owner | `owner@stockwise.test` | `scripts/seed-test-users.mjs` |
| Manager | `manager@stockwise.test` | same |
| Cashier | `cashier@stockwise.test` | same |
| Inventory Staff | `inventory@stockwise.test` | same |

- Fictional identities on the reserved `.test` domain; no real mailbox is reachable.
- Passwords are generated randomly, read from `SEED_TEST_USER_PASSWORD`, and are
  never written to Git, reports, logs or chat.
- Accounts are created through the Supabase **admin** API with the service-role
  key, used only by that script — never by the application.
- `--cleanup` removes the four auth users.
- No public registration: `auth.email.enabled = false` in `supabase/config.toml`
  and `enable_signup = false` for the auth service.

## 7. Role administration (FR-022)

- Accounts are provisioned by a trusted operation, not self-service.
- `user_account` has **no** client INSERT policy, so a browser cannot create an
  account or choose a role.
- Owner/Manager may UPDATE account rows (FR-022), but two triggers apply:
  an account cannot change its own role, and only an Owner may assign the Owner
  role.
- Deactivation (`status = 'deactivated'`) uses the same UPDATE path and
  immediately removes data access, because every RLS helper requires an active
  account.

## 8. Unresolved authorization questions

| Area | Status | Note |
| --- | --- | --- |
| Report access for Cashier / Inventory Staff | **Unresolved** | Table 1.1 ties reporting to Owner/Manager; whether staff may see any report is not defined |
| Cashier visibility of other cashiers' sales | **Unresolved** | FR-017 says staff see only what the task requires but names no scope. Phase 1 lets a Cashier read only sales they recorded |
| Owner vs Manager differences | **Unresolved (Q-E)** | Treated as identical approvers per BR-06 |
| Cancellation by "expressly authorized staff" | **Unresolved** | BR-12 allows delegation, but no mechanism to record it exists, so cancellations are Owner/Manager only |
| Password reset | **Deferred** | FR-007 requires a reset channel; no reset UI or email delivery in Phase 1 |
| Session lifetime / device binding | **Deferred** | UserDevice is modelled; enforcement (NFR-005) is not implemented |
