# Stockwise — Phase 1.5 Implementation Report

**Phase:** 1.5 — Figma UI/UX alignment
**Date:** 2026-12-04
**Design authority:** `design-reference/figma/` (43 PNG frames at 2×, 31 SVG icons, four metadata documents)
**Baseline:** Phase 1 application, Supabase schema/RLS, and Vercel preview left intact

---

## 1. Result in one paragraph

The provisional green interface has been replaced with the approved Figma visual
language: Inter typography, the measured `sw/*` colour tokens, 16 px mobile
insets, 48 px inputs, 54 px auth primary buttons and the fixed five-tab bottom
navigation with the exported icon vectors. `A01 — Login`, `A02 — Access
Recovery` and `D01 — Dashboard` were rebuilt against their exported frames. All
five tabs are now visible for every role; the sections that are not implemented
render a clearly labelled Phase 2 placeholder or, when the role is not
authorised, an in-app restriction message. Authentication, session handling,
server-side permission checks and RLS were not changed. The application passes
typecheck, lint, 18 unit tests and a production build, and 16/16 browser checks
cover redirects, all four roles, direct-URL restriction and sign-out. The one
acceptance criterion not met is the deployed preview: the Phase 1.5 working tree
has not been committed, pushed or deployed, so the existing preview still serves
the Phase 1 build (see §8).

## 2. What was delivered

| Area | State | Evidence |
| --- | --- | --- |
| A01 Login | Rebuilt to the exported frame | `screenshots/a01-login-default.png`, `a01-login-error.png` |
| A02 Access Recovery | Rebuilt, wired to Supabase recovery request | `screenshots/a02-access-recovery.png`, `src/app/access-recovery/` |
| D01 Dashboard | Rebuilt with honest empty states | `screenshots/d01-dashboard-owner.png` |
| Five-tab navigation | Fixed five tabs for every role | `src/components/app-nav.tsx`, `src/lib/auth/roles.ts` |
| Section destinations | Inventory, POS, Reports, More | `src/app/{inventory,pos,reports,more}/page.tsx` |
| Unauthorised sections | In-app restriction message | `screenshots/access-restricted-*.png` |
| Common components | Tokens, buttons, fields, cards, chips | `src/components/ui/`, `src/app/globals.css` |
| Icons | Exported Figma vectors | `src/components/figma-icons.tsx` |
| Responsive behaviour | 390 px column, verified at 1280×900 | `screenshots/responsive-desktop-*.png` |

### 2.1 Files added

```
src/app/access-recovery/{page.tsx, recovery-form.tsx, actions.ts}
src/app/inventory/page.tsx
src/app/pos/page.tsx
src/app/reports/page.tsx
src/app/more/page.tsx
src/components/app-nav.tsx
src/components/app-shell.tsx        (rewritten)
src/components/access-restricted.tsx
src/components/module-planned.tsx
src/components/figma-icons.tsx
implementation-planning/phase-1.5/  (this report set + screenshots)
```

### 2.2 Files modified

```
src/app/globals.css                 Figma colour tokens, Inter, focus ring
src/app/layout.tsx                  Inter via next/font, theme colour #F8FAFC
src/app/login/{page.tsx, login-form.tsx, actions.ts}
src/app/dashboard/{page.tsx, loading.tsx}
src/app/{unauthorized,error,not-found}.tsx
src/components/ui/{button,input,card}.tsx
src/lib/auth/roles.ts               NAV_TABS + canAccessTab (role filtering removed)
src/lib/auth/routes.ts              protected prefixes for the four new sections
tests/roles.test.ts                 encodes the five-tab decision
tests/routes.test.ts                covers the new protected sections
```

### 2.3 Files removed (provisional components replaced by the aligned ones)

```
src/components/icons.tsx            provisional hand-drawn icon set
src/components/ui/badge.tsx         unused after the dashboard rebuild
src/components/ui/empty-state.tsx   unused after the dashboard rebuild
```

No file in `design-reference/figma/`, `supabase/`, `docs/`, or
`implementation-planning/phase-0-audit|phase-1/` was modified. `package.json`,
lockfile, `next.config.ts`, `vercel.json` and Vercel project settings are
unchanged.

## 3. Measured alignment

Reference values were measured from the exported PNGs at half scale (the files
are 2×). Implementation values were read from the running page with
`getBoundingClientRect()` at a 390 × 844 viewport.

| Property | Figma reference | Implementation |
| --- | --- | --- |
| Screen viewport | 390 × 844 | 390 × 844 |
| Page inset | 16 px | 16 px (`px-4`) |
| Font family | Inter only | Inter (variable) |
| Screen title | 24 Bold | 24 Bold (`text-2xl font-bold`) |
| Section heading | 18 SemiBold | 18 SemiBold (`text-lg font-semibold`) |
| Field label | 14 Medium `#475569` | 14 Medium `text-body` |
| Input box | 48 px high, radius 12, 1 px `#E2E8F0` | 48 px, radius 12, 1 px `border-line` |
| Invalid input border | 1 px `#DC2626` (measured 2 px at 2×) | 1 px `border-danger` |
| Auth primary button | 54 px high, radius 12 | 54 px, radius 12 |
| Quick action tile | 72 px high, radius 12 | 72 px, radius 12 |
| Bottom navigation | 80 px, five tabs, 1 px top border | 80 px (79 px items + border), five tabs |
| Nav label | Inter 10 Medium | 10 px Medium |
| Card | white, radius 12, 1 px border, no shadow | same |
| Colour tokens | 13 `sw/*` variables | mapped 1:1 in `globals.css` |
| Horizontal overflow | none | `scrollWidth === clientWidth` on every capture |
| D01 total height | 844 px (status bar included) | 844 px, no page scroll |

Measured card heights in D01: attention 73.5 px reference / 76 px
implementation; inventory summary 111.5 / 116; today's sales 117.5 / 114.

## 4. Screens aligned

### A01 — Login

- Centred wordmark, subtitle, email/password fields, 54 px primary button and
  the “Forgot password?” link in the position drawn in A01.
- Failed sign-in reproduces A01's drawn state: both fields red, an 18 px alert
  glyph, a 14 px red message, and the button still reading “Sign In”.
- The submitted email is retained after a failed attempt; the password is
  cleared deliberately (see §5).

### A02 — Access Recovery

- Back chevron in a 44 px touch target, centred 24 px title, left-aligned
  subtitle, 14 Medium “Account Email” label, 48 px field, hint below the field
  and a full-width 54 px “Continue” button.
- The form calls `supabase.auth.resetPasswordForEmail`. A confirmation state
  (not drawn in Figma) uses the approved success tint and type.

### D01 — Dashboard

- Same section order as the frame: header, Attention, Inventory, Today's Sales,
  Quick Actions, bottom navigation.
- Same shared dashboard for every role; content is not role-split.
- No invented figures: metrics show a muted “—” and the cards state that no data
  exists yet. No table is queried.
- Quick Actions are the three drawn actions, filtered to the role's approved
  permissions: Owner/Manager 3, Inventory Staff 2, Cashier 1.

### Navigation and sections

- Dashboard · Inventory · POS · Reports · More, identical for all four roles.
- Each tab is a real destination. Permitted Phase 2 sections show a “Phase 2”
  placeholder; unauthorised sections show the restriction message while keeping
  the tab visible.
- More shows real account data (M07 pattern), a planned-features notice and the
  working sign-out action.

## 5. Corrections made during the visual review

| Finding | Correction |
| --- | --- |
| `DESIGN_TOKENS.md` states a 44 px field, but A01/A02 pixels measure 48 px | Field set to 48 px after pixel measurement |
| Auth primary button measures 54 px in A01/A02 | Button set to 54 px |
| Quick action tiles measure 72 px in D01 | Tiles set to 72 px |
| React 19 reset the email field after a failed action | Action now returns and restores the submitted email |
| Receipt icon expanded to the card width | Explicit `size-4` retained |
| Navigation bar measured 81 px and clipped the last tile's radius | Bar reduced to 80 px total |
| D01 content overflowed 844 px and hid Quick Actions | Section rhythm and placeholder cards tightened; `scrollHeight` is now 844 |
| Password reveal eye appears in captures | Browser control, not application UI; documented, not removed |
| Preview-panel captures were 400 × 967 because of host display scaling | Evidence re-captured with headless Chrome at an explicit 390 × 844 metric |

## 6. Verification performed

| Check | Result |
| --- | --- |
| `npm run typecheck` | PASS (exit 0) |
| `npm run lint` | PASS (exit 0) |
| `npm run test` | PASS — 18/18 (2 files) |
| `npm run build` | PASS — 10 routes + proxy |
| Browser regression checks | 16/16 PASS (redirects, four roles, restrictions, sign-out) |
| Mobile screenshots | 12 at 390 × 844 |
| Desktop screenshots | 3 at 1280 × 900 |
| Horizontal overflow | none on any captured page |
| Figma folder unchanged | confirmed by `git status` |

Full evidence is in `FIGMA_VS_IMPLEMENTATION_REVIEW.md`,
`RESPONSIVE_DESIGN_REPORT.md` and `PHASE_1_5_TEST_RESULTS.md`.

## 7. Deliberate deviations

| Deviation | Why |
| --- | --- |
| Device status bar (9:41, signal, battery) not drawn | It is operating-system chrome, not application UI; faking it would misrepresent the app. Content therefore starts ~30 px higher than the frame |
| Login label “Email address”, not “Username or Email” | Supabase authenticates by email. Accepting a username would need a resolver over `user_account`, i.e. a backend/RLS change, which is out of scope |
| Error copy “Invalid email or password.” | Matches the email-only field and stays deliberately generic |
| Password cleared after failure | Avoids retaining a credential in the DOM; A01 draws it retained |
| D01 “Sync Complete” chip replaced by a neutral role chip | Offline sync does not exist; a sync state would be fabricated |
| D01 metrics are “—” placeholders, Low Stock pill reads “Phase 2” | Modules are not built; no invented statistics or records |
| Quick Actions filtered by permission | The dashboard may only offer actions the role is authorised to perform |
| More tab contains account + sign-out only | M01's management modules are Phase 2 work; they are not presented as working entries |

Details for each screen are in `FIGMA_VS_IMPLEMENTATION_REVIEW.md`.

## 8. Acceptance criteria

| Criterion | Status |
| --- | --- |
| Login visually follows A01 | **Met** (documented deviations above) |
| Access recovery visually follows A02 | **Met** visually; recovery email delivery unverified |
| Dashboard visually follows D01 | **Met** with labelled empty states |
| All five tabs visible for every role | **Met** — Owner, Manager, Cashier, Inventory Staff verified |
| Unauthorised sections show a restriction message | **Met** — Cashier/Reports, Inventory Staff/POS |
| Data protected server-side and by RLS | **Met** — server gates retained, RLS untouched, restricted pages query nothing |
| Exported Figma icons and tokens used | **Met** — vectors re-bound to `currentColor` (documented) |
| Mobile layout verified at 390 × 844 | **Met** — 12 captures |
| Existing authentication/session behaviour works | **Met** — sign-in for all four roles, sign-out, protected redirects |
| Project builds | **Met** |
| Preview deployment works | **Not met for Phase 1.5** — no commit/push/deploy was authorised, so the preview still serves the Phase 1 build |
| Comparison screenshots and reports available | **Met** |

## 9. Blockers and unverified items

1. **Deployed preview not updated.** The working tree is uncommitted and was not
   pushed or deployed. The known Phase 1 Vercel team-access issue
   (`TEAM_ACCESS_REQUIRED` for the commit author) still applies to Git-based
   deployments. A preview deployment needs explicit authorisation and, if the
   existing blocker recurs, the same metadata-free workaround.
2. **Password recovery is not verified end to end.** `resetPasswordForEmail` is
   wired, but no mailbox is reachable and no Supabase mail delivery was
   exercised. No “set new password” screen exists in the Figma reference, so one
   was not invented; the reset link targets the Supabase Site URL.
3. **No automated accessibility audit** (axe/Lighthouse) was run.
4. **Owner/Manager role difference** and Cashier report visibility remain the
   open decisions recorded in Phase 1; this milestone preserves them.
