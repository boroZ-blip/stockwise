# Stockwise — Phase 1.5 Test Results

All results below were produced on 2026-12-04 against the working tree described
in `PHASE_1_5_IMPLEMENTATION_REPORT.md`. Nothing is reported as passing that was
not executed.

---

## 1. Static checks

| Command | Result | Notes |
| --- | --- | --- |
| `npm run typecheck` (`tsc --noEmit`) | **PASS** (exit 0) | Final tree, with the temporary helper removed |
| `npm run lint` (`eslint`) | **PASS** (exit 0) | No warnings |
| `npm run test` (`vitest run`) | **PASS** — 18/18 | 2 files |
| `npm run build` (`next build`) | **PASS** (exit 0) | Compiled in 2.6 s; 10 routes + proxy |

Build route list:

```
ƒ /            ○ /_not-found    ○ /access-recovery   ƒ /dashboard
ƒ /inventory   ƒ /login         ƒ /more              ƒ /pos
ƒ /reports     ƒ /unauthorized
ƒ Proxy (Middleware)
```

## 2. Unit tests (18)

`tests/roles.test.ts` — 10 tests:

1. exactly the four approved roles
2. the Figma-only “Admin” label is not a role
3. Owner and Manager hold every permission
4. price/cost changes are Owner/Manager only
5. approvals, refunds, corrections, user management and audit are Owner/Manager
   only
6. a missing role has no permissions
7. the bottom navigation uses the approved five tabs in order
8. no tab is filtered, hidden or reordered by role; Dashboard/More/Inventory are
   reachable for every role
9. POS is restricted to roles with `sale.record` (Inventory Staff excluded)
10. Reports is restricted to roles with `report.view` (Cashier and Inventory
    Staff excluded)

`tests/routes.test.ts` — 8 tests:

11–13. `/dashboard` and its children are protected; every new section route
(`/inventory`, `/pos`, `/reports`, `/more`) is protected; `/login`,
`/access-recovery`, `/unauthorized` and `/` stay public
14–16. lookalike prefixes (`/dashboardish`, `/inventoryish`, `/moreish`) are not
treated as protected
17–18. `safeRedirectPath` keeps internal paths and rejects absolute,
protocol-relative and `/login` destinations

The navigation tests were rewritten because the approved requirement changed:
the previous “at most four destinations, filtered by role” assertions were
replaced by stricter assertions for the fixed five-tab decision and the
section-permission mapping. No test was skipped or weakened.

## 3. Browser regression checks — 16/16 passed

Run in a real headless Chrome session against `http://localhost:3000` with
Supabase sessions created for the seeded test accounts. The temporary
local-only sign-in helper used to establish sessions was deleted before the final
build; no password or token is recorded here.

| # | Check | Result | Detail |
| --- | --- | --- | --- |
| 1 | Anonymous `/dashboard` redirects to `/login` | PASS | `/login` |
| 2 | Anonymous `/pos` redirects preserving `next` | PASS | `/login?next=%2Fpos` |
| 3 | Manager sign-in lands on `/dashboard` | PASS | `/dashboard` |
| 4 | Manager sees the five approved tabs | PASS | Dashboard, Inventory, POS, Reports, More |
| 5 | Manager role chip renders | PASS | “Manager” |
| 6 | Manager may open `/reports` | PASS | 200, Phase 2 card |
| 7 | Reports page states Phase 2 | PASS | Copy present |
| 8 | More page renders for Manager | PASS | `/more` |
| 9 | Sign out returns to `/login` | PASS | `/login` |
| 10 | `/dashboard` after sign-out redirects | PASS | `/login` |
| 11 | Inventory Staff direct URL `/reports` renders in place | PASS | No redirect, restriction message |
| 12 | Inventory Staff sees “No access to Reports” | PASS | Copy present |
| 13 | Restriction page keeps all five tabs | PASS | 5 links |
| 14 | Inventory Staff sees POS restriction | PASS | “No access to Point of Sale” |
| 15 | Cashier may open `/pos` | PASS | `/pos` |
| 16 | Cashier sees Reports restriction | PASS | “No access to Reports” |

Additionally, every authenticated capture logged the same five tabs and the
correct active tab, and every page reported `scrollWidth === clientWidth`.

## 4. Visual verification evidence

All mobile images are exactly **390 × 844**; desktop images are **1280 × 900**.
Dimensions were verified from the PNG files, not inferred.

| File | Viewport | Purpose |
| --- | --- | --- |
| `screenshots/a01-login-default.png` | 390 × 844 | Login default state |
| `screenshots/a01-login-error.png` | 390 × 844 | Failed sign-in, matching A01's drawn state |
| `screenshots/a02-access-recovery.png` | 390 × 844 | Access recovery |
| `screenshots/d01-dashboard-owner.png` | 390 × 844 | Shared dashboard, all quick actions |
| `screenshots/d01-dashboard-cashier.png` | 390 × 844 | Cashier quick actions (New Sale only) |
| `screenshots/d01-dashboard-inventory-staff.png` | 390 × 844 | Inventory Staff quick actions |
| `screenshots/more-owner.png` | 390 × 844 | Account card and sign out |
| `screenshots/more-cashier.png` | 390 × 844 | Same screen, different role |
| `screenshots/reports-planned-owner.png` | 390 × 844 | Permitted Phase 2 placeholder |
| `screenshots/inventory-planned-inventory-staff.png` | 390 × 844 | Inventory placeholder |
| `screenshots/access-restricted-reports-cashier.png` | 390 × 844 | Restriction message, tab visible |
| `screenshots/access-restricted-pos-inventory-staff.png` | 390 × 844 | Restriction message, POS tab visible |
| `screenshots/responsive-desktop-login.png` | 1280 × 900 | Centred column on desktop |
| `screenshots/responsive-desktop-dashboard.png` | 1280 × 900 | Authenticated shell on desktop |
| `screenshots/responsive-desktop-reports.png` | 1280 × 900 | Section page on desktop |

Comparison findings and the correction list are in
`FIGMA_VS_IMPLEMENTATION_REVIEW.md`. Overflow measurements are in
`RESPONSIVE_DESIGN_REPORT.md`.

## 5. Authentication regression

| Check | Result |
| --- | --- |
| Invalid credentials show the A01 error treatment | PASS — both fields red, alert row, button re-enabled |
| Submitted email retained after failure | PASS |
| Password cleared after failure | PASS (deliberate) |
| Owner sign-in and dashboard render | PASS |
| Manager sign-in and dashboard render | PASS |
| Cashier sign-in and dashboard render | PASS |
| Inventory Staff sign-in and dashboard render | PASS |
| Session survives navigation between sections | PASS — five-tab sessions captured |
| Sign out | PASS — returns to `/login` |
| Protected route after sign out | PASS — redirects to `/login` |
| Deactivated / unprovisioned account handling | Not exercised (no such account created; Phase 1 logic unchanged) |

No database writes were made. No email was sent.

## 6. Not verified (not claimed)

| Item | Why |
| --- | --- |
| Password recovery end to end | No mailbox/provider test was possible and no message was sent. The request is wired to `resetPasswordForEmail`, but delivery and the reset link were not observed |
| “Set a new password” screen | Not present in the Figma reference; deliberately not invented |
| Deployed Vercel preview of Phase 1.5 | Changes are uncommitted and were not pushed or deployed. The existing preview still serves the Phase 1 build |
| Production | Explicitly out of scope |
| Git-connected Vercel deployment | The Phase 1 team-access blocker for the commit author is unresolved |
| Cross-browser testing | Only the installed Chromium engine was used |
| Automated accessibility audit (axe/Lighthouse) | Not run; semantic checks and contrast were reviewed manually |
| Tablet / desktop design fidelity | The Figma file has no tablet or desktop frames |
| Large-text / browser-zoom behaviour | Not tested |
| Real-device safe-area insets | `env(safe-area-inset-bottom)` is present but was not exercised on a notched device |
| Module workflows (POS, stock, reports, AI) | Out of scope for Phase 1.5 |

## 7. Reproduce

```bash
npm run typecheck && npm run lint && npm run test && npm run build
npm run dev -- --hostname 127.0.0.1 --port 3000
```

Then open `http://127.0.0.1:3000` at a 390 × 844 viewport. Sign in with a seeded
test account to reach the dashboard and the section routes.
