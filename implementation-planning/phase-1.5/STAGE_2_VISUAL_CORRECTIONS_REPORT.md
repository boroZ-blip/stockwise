# STOCKWISE — Stage 2: Approved Visual QA Corrections

**Date:** 2026-12-05 (local, UTC+08:00)
**Scope:** the four approved corrections (VQ-02, VQ-03, VQ-05, VQ-07) from `STOCKWISE_VISUAL_QA_REPORT.md`.
**Status:** implemented and verified locally. **Nothing committed, nothing deployed.**

---

## 1. Starting state

```
$ git rev-parse HEAD
3b07734b775e47b09b2e74ca56c0d010652d84ca

$ git status --short --branch
## phase-1.5-final-review...origin/phase-1.5-final-review
?? implementation-planning/phase-1.5/STOCKWISE_VISUAL_QA_REPORT.md
?? implementation-planning/phase-1.5/VERCEL_GITHUB_CONNECTION_VERIFICATION_REPORT.md
?? implementation-planning/phase-1.5/VERCEL_PREVIEW_RECOVERY_REPORT.md
?? implementation-planning/phase-1.5/screenshots/visual-qa/
```

HEAD matched the stated baseline; no tracked file was modified before this stage. The four untracked entries above are the Stage 1 artefacts and were preserved untouched.

---

## 2. Files modified

Tracked modifications (6):

| File | Change |
|---|---|
| `src/components/app-shell.tsx` | Column bounded to the viewport; `<main>` is now the scroll container |
| `src/components/app-nav.tsx` | Navigation no longer `sticky`/`mt-auto`; it is a fixed-height row in the column |
| `src/components/ui/button.tsx` | Button height split from variant: `default` 54 px, `auth` 52 px |
| `src/components/ui/submit-button.tsx` | Auth submit control defaults to the `auth` height |
| `src/app/more/page.tsx` | Sign Out height `min-h-14` (56 px) → `min-h-[52px]` |
| `src/app/globals.css` | Invalid fields keep a red focus ring while focused |

New file (1): `tests/button-geometry.test.ts`.

No other file was touched: no route, action, auth, permission, environment, migration or document change.

---

## 3. Corrections implemented

### VQ-02 — Auth primary button = 52 px

The shared `buttonClasses()` previously hard-coded `min-h-[54px]` for every variant. The auth stack (`SubmitButton` → login form, access recovery form) is the only path that needs 52 px, while `src/app/error.tsx` and `src/app/unauthorized/page.tsx` also use `Button`/`buttonClasses` and were never measured against a Figma frame. To avoid resizing unrelated controls, height became an explicit parameter:

```ts
const HEIGHTS = { default: "min-h-[54px]", auth: "min-h-[52px]" } as const;
export function buttonClasses(variant = "primary", extra = "", height: ButtonHeight = "default")
```

`SubmitButton` (used only by the two auth forms) defaults to `height="auth"`. `Button` keeps the default 54 px, so the error and unauthorized screens are unchanged.

**Source discrepancy (recorded, not rewritten):**

| Source | Value |
|---|---|
| A01/A02 2× PNG exports, measured per-pixel | **52 px** |
| `design-reference/figma/metadata/COMPONENT_INVENTORY.md` | 48 px |
| `implementation-planning/phase-1.5/FIGMA_VS_IMPLEMENTATION_REVIEW.md` | 54 px |
| **Adopted for this correction** | **52 px** |

The reference documents were not edited. `button.tsx` carries a comment naming all three values so the next reader does not have to rediscover the conflict.

### VQ-03 — Sign Out = 52 px

`src/app/more/page.tsx`: `min-h-14` (56 px) → `min-h-[52px]`. Colour, wording, `type="submit"`, the `signOut` server action, placement and focus behaviour are untouched.

### VQ-05 — Sticky navigation clearance

**Root cause:** the shell column was `min-h-dvh` with a `sticky bottom-0` navigation inside it. When content exceeded the viewport, the bar stayed pinned to the viewport bottom while the column's flow continued underneath, so the last 42 px of content sat behind the bar until the page was scrolled.

**Fix at the container, not the component:** the column is now exactly one viewport tall and `<main>` scrolls inside it, so the navigation always owns its own 80 px band:

```tsx
<div className="h-dvh bg-shell">
  <div className="mx-auto flex h-full w-full max-w-[390px] flex-col overflow-hidden ...">
    <main className="min-h-0 flex-1 overflow-y-auto">
```

`AppNav`: `sticky bottom-0 z-20 mt-auto` → `z-20 shrink-0`. The bar keeps its 80 px height, 1 px top border, safe-area padding and bottom position.

No padding or margin was added anywhere, so a viewport that already fits gains no blank space.

### VQ-07 — Invalid field focus styling

One base rule was added; the ring's thickness and offset are unchanged:

```css
[aria-invalid="true"]:focus-visible {
  outline-color: var(--color-danger);
}
```

The invalid state now reads red both at rest and while focused, the indicator is still a 2 px ring with a 2 px offset, and valid fields keep the brand-blue ring. `aria-invalid` and all validation logic are untouched.

---

## 4. Before / after measurements

Measured with `getBoundingClientRect()` / computed styles (devicePixelRatio 1.25, so 1 px borders report 0.8 px — a device-pixel artefact, unchanged by this stage).

### Buttons

| Control | Before | After |
|---|---|---|
| Login primary button | 54 px | **52 px** (390 × 844, 360 × 800, 1440 × 900) |
| Access Recovery primary button | 54 px | **52 px** (390 × 844, 360 × 800) |
| More → Sign Out | 56 px | **52 px** |
| Error / Unauthorized buttons | 54 px | 54 px (intentionally unchanged) |

### Layout

| Viewport | Before | After |
|---|---|---|
| 360 × 800 | document `scrollHeight` 842; bar pinned 720–800 over content ending at 762 | document 800 (no page scroll); `main` 720 with `scrollHeight` 763; bar 720–800 in flow; at max scroll (43 px) last tile bottom = 720 = bar top |
| 390 × 844 | document 844; bar 764; last tile 763 | document 844; `main` 764 with `scrollHeight` 764; bar 764–844; last tile 763 |
| 1280 × 800 | document 842; bar pinned 720–800 | document 800; `main` 720 with `scrollHeight` 763; bar 720–800; column centred at x = 445 |
| 1440 × 900 | document 900; bar 820–900 | document 900; `main` 820 with `scrollHeight` 820 (no scroll); bar 820–900; column 390 wide at x = 525 |

No horizontal overflow at any size (`documentElement.scrollWidth` equals the viewport width), and the navigation height stayed exactly 80 px in every measurement.

---

## 5. Test commands and results

```
$ npm test
 ✓ tests/routes.test.ts (8 tests)
 ✓ tests/roles.test.ts (10 tests)
 ✓ tests/button-geometry.test.ts (3 tests)
 Test Files  3 passed (3)
      Tests  21 passed (21)

$ npm run typecheck
(no output, exit 0)

$ npm run lint
(no output, exit 0)
```

`tests/button-geometry.test.ts` is the focused regression guard: it pins the auth height to 52 px, the default height to 54 px, and asserts neither leaks into the other, so a future edit to `buttonClasses` fails loudly instead of silently resizing the auth forms.

Local verification ran against the project's existing Next.js dev server (`http://127.0.0.1:49982`, PID 33016), which serves this working tree. A second dev server was not started (Next reported the existing one and exited). **No deployment was created.**

---

## 6. Viewports and screens tested

| Viewport | Screens measured |
|---|---|
| 390 × 844 | Login, Access Recovery, Dashboard, Inventory, POS, Reports, More |
| 360 × 800 | Login, Access Recovery, Dashboard (rest and fully scrolled), Inventory, POS, Reports, More |
| 1280 × 800 | Login, Dashboard |
| 1440 × 900 | Login (default and error), Dashboard |

Roles: anonymous (auth screens + validation) and Owner (all five shell screens). No business data was created, no sale completed, no inventory changed, and no recovery email requested.

Evidence captures (in `implementation-planning/phase-1.5/screenshots/visual-qa/`):

- `stage2-360-dashboard-scrolled.png` — 360 × 800, dashboard fully scrolled, all three quick actions above the bar
- `stage2-1440-dashboard.png` — 1440 × 900, centred column, bar at the viewport bottom
- `stage2-1440-login-error.png` — failed sign-in with 52 px submit button
- `stage2-access-recovery-invalid-focus.png` — red ring on the focused invalid field

---

## 7. Accessibility verification

| Check | Result |
|---|---|
| Invalid field focused → ring visible and red | **Verified**: `:focus-visible` matches, outline `rgb(220, 38, 38)` (was `rgb(37, 99, 235)`), border `rgb(220, 38, 38)` |
| Valid field focused → normal brand ring | **Verified**: outline `rgb(37, 99, 235)`, border `#E2E8F0` |
| Ring geometry unchanged | 2 px outline, 2 px offset (reported as 1.6 px at devicePixelRatio 1.25, as before) |
| Focus indicator never removed | No `outline: none` anywhere; only a colour substitution |
| `aria-invalid` behaviour | Unchanged: `true` after a failed submit/validation, absent otherwise |
| Keyboard operability of nav/logout | Unchanged: real `<nav>` with links, real submit button, focus rings intact |
| Empty login submission | **Verified**: "Enter your email address and password.", both fields `aria-invalid="true"` |
| Wrong password | **Verified**: "Invalid email or password.", email retained, password cleared, stays on `/login` |
| Access recovery empty submission | **Verified**: "Enter the email address associated with your account.", no request sent |
| Sign out | **Verified**: 303 → `/login`, session cleared, `/more` re-gated on Back |
| Nav to all five destinations | **Verified** while signed in |

---

## 8. Regressions and unresolved items

1. **Scrolling moved inside the column.** At viewports shorter than the content, scroll now happens in `<main>` rather than on the document. On Windows desktop the scrollbar therefore sits at the right edge of the 390 px column and consumes 15 px inside it — the same 15 px the document scrollbar consumed before (content measured 345 px wide in both cases). At 390 × 844 the dashboard still fits exactly, so no scrollbar appears at the reference size.
2. **Two controls intentionally left at 54 px.** The Access Recovery success-state "Back to sign in" link and the access-restricted card's "Back to Dashboard" are 54 px. Neither is part of the approved list, and the success state is not drawn in Figma. Flagged for a future decision rather than changed silently.
3. **390 × 844 is a 1 px fit.** `main` is 764 px and the content 764 px; a future 1–2 px increase in dashboard height would start a scroll at the reference viewport. Not a defect today.
4. **Not covered:** real iOS/Android Safari, Firefox, 200 % zoom, screen-reader traversal. Verification was Chromium only, as in Stage 1.
5. **Not deployed:** the corrected UI exists only in the working tree; the verified Preview still shows the Stage 1 build.

---

## 9. Preserved design decisions

Confirmed unchanged:

- **VQ-01** — `/more` still shows the account card, the single "Planned for Phase 2" notice and Sign Out. No M01/M07 rows, routes or behaviours were added.
- **VQ-04** — the account card still shows the `owner@stockwise.test` / `cashier@stockwise.test` email line.
- **VQ-06** — the label is still "Email address", the error is still "Invalid email or password.", and the password is still cleared after a failed attempt.
- Dashboard role chip, "—" placeholders, Phase 2 chips, permission-filtered quick actions, access-restriction card and the email-only auth flow all behave as before.
- No Figma asset, RDR, ERD, UML, migration, environment variable, Supabase setting or account was modified.

---

## 10. Final working-tree status

```
## phase-1.5-final-review...origin/phase-1.5-final-review
 M src/app/globals.css
 M src/app/more/page.tsx
 M src/components/app-nav.tsx
 M src/components/app-shell.tsx
 M src/components/ui/button.tsx
 M src/components/ui/submit-button.tsx
?? implementation-planning/phase-1.5/STOCKWISE_VISUAL_QA_REPORT.md
?? implementation-planning/phase-1.5/VERCEL_GITHUB_CONNECTION_VERIFICATION_REPORT.md
?? implementation-planning/phase-1.5/VERCEL_PREVIEW_RECOVERY_REPORT.md
?? implementation-planning/phase-1.5/screenshots/visual-qa/
?? tests/button-geometry.test.ts
```

Six tracked files modified (51 insertions, 11 deletions), one new test file, one new report. Everything is uncommitted, no branch has moved, and no deployment was created. The dev server that was already running on the machine was left running.
