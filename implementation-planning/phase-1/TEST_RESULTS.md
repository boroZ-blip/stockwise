# Stockwise — Test Results

All results below are from runs on 2026-12-04 against this repository and the
Stockwise cloud project. Nothing is reported as passing that was not executed.

---

## 1. Static checks (local)

| Command | Result | Notes |
| --- | --- | --- |
| `npx tsc --noEmit` | **PASS** (exit 0) | `strict: true`; `connec/` and other unrelated workspace folders are excluded |
| `npx eslint .` | **PASS** (exit 0, no warnings in Stockwise code) | Next core-web-vitals + TypeScript rules |
| `npx next build` | **PASS** (exit 0) | Next.js 16.5.0 with Turbopack; routes `/`, `/dashboard`, `/login`, `/unauthorized`, `_not-found`; proxy compiled |

## 2. Unit tests (`npm run test`)

Vitest 5.1.2, 2 files, **17 tests passed**.

`tests/roles.test.ts` (10):
1. exactly the four roles from RDR Table 1.1 / ERD 4.15
2. the Figma-only "Admin" label is not a role
3. Owner and Manager hold every permission
4. price/cost change is Owner/Manager only (FR-015, BR-05)
5. approvals, refunds, corrections, user management, audit are Owner/Manager only
6. a missing role has no permissions
7. navigation only exposes destinations the role may use
8. the mobile bar never exceeds four destinations
9. every Phase 1 module is marked planned rather than shipped
10. Cashier has no reports or user-management entries

`tests/routes.test.ts` (7):
11–13. `isProtectedPath` protects `/dashboard` and children, leaves public pages open, and does not match a lookalike prefix
14–17. `safeRedirectPath` keeps internal paths, rejects absolute and protocol-relative URLs, never loops back to `/login`, and falls back for empty input

## 3. Live database and authorization checks

`node scripts/verify-phase1.mjs` — **32/32 passed** against project
`jeqjkmeqailzmqngqqln`.

**Schema (8 checks)**
- All 20 approved entities introspected; approved attributes present on
  `user_account` (7), `product` (9), `payment` (10), `stock_movement` (11),
  `count_line` (6), `correction` (7), `chat_message` (5).

**Authentication (7 checks)**
- Owner, Manager, Cashier and Inventory Staff all sign in.
- Three role/account visibility checks (Owner sees 4 accounts, Cashier sees 1,
  four roles present).

**Sensitive-table restrictions (3 checks)**
- Cashier sees 0 audit-log, 0 return/refund and 0 approval rows.

**Write posture (2 checks)**
- Cashier cannot insert `sale` or `product` directly (`42501`).

**Product maintenance (5 checks)**
- Inventory Staff can create a product and edit non-price fields.
- Inventory Staff cannot change `selling_price` (`42501`, trigger).
- Owner can change price; Manager can change cost.

**Chat ownership (5 checks)**
- Cashier cannot create a session for another user.
- Cashier can create its own session.
- Owner sees 0 sessions of another user.
- Owner cannot post into another user's session.
- Cashier still reads its own session.

**Anonymity and cleanup (2 checks)**
- Anonymous product read rejected (`42501`).
- Probe rows removed; 0 product rows remain.

## 4. Deployed-preview checks (browser)

Performed on `https://stockwise-j4bbyeg48-boro-z.vercel.app`:

| Check | Result |
| --- | --- |
| Login page renders | ✅ |
| Sign-in with a seeded Cashier account | ✅ reached `/dashboard` |
| Role chip and menu scoped to Cashier | ✅ (no Reports / Users / Audit entries) |
| Empty states instead of invented data | ✅ |
| Sign-out returns to `/login` | ✅ |
| Protected route after sign-out | ✅ redirect to `/login` |
| HTTP: `/login` 200, `/dashboard` 307 | ✅ |
| Assets (CSS/JS/font) | ✅ all 200 |
| Application console errors | ✅ none (only Vercel Toolbar third-party noise) |
| Mobile layout at 390×844 | ✅ rendered with bottom navigation |

The temporary password used for this browser sign-in was removed immediately
afterwards and the account restored to the seeded test password, so the suite in
§3 stays reproducible. No test password is recorded in this repository.

## 5. Not verified (and therefore not claimed)

| Item | Why |
| --- | --- |
| Deactivated-account behaviour | No deactivated account exists in Phase 1; the RLS helpers check `status = 'active'`, but the live transition was not exercised |
| Email/password reset flow | Not implemented (FR-007 deferred) |
| Password-confirmation email delivery | `auth.email.enabled = false`; no email provider configured |
| Figma fidelity | The Figma file is not reachable (no F-MCP plugin connected); the UI is a provisional foundation |
| Automated Vercel Git-integration deployment | GitHub repository is not connected to the Vercel project yet |
| Cross-browser testing | Only the packaged Chromium was used |
| Accessibility audit / Lighthouse | Not run; focus styles, labels and semantic roles are implemented but not audited |
| Load/performance testing | Out of scope for Phase 1 |
| Mobile visual review | Layout was checked structurally at 390×844, not screen-by-screen |
| Business flows (POS, stock, reports) | Not implemented by design |

## 6. Reproducing the checks

```bash
npm run typecheck && npm run lint && npm run test && npm run build
node scripts/verify-phase1.mjs      # needs .env.local with project values
```
