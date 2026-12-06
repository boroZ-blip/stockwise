# STOCKWISE — Stage 2.1: Accessibility and Regression-Test Corrections

**Date/time:** 2026-12-05, 17:18–17:52 (local, UTC+08:00)
**Scope:** the three corrections requested from the Stage 2 git-diff review. The four Stage 2 corrections (VQ-02, VQ-03, VQ-05, VQ-07) were not redesigned or reworked.

**Evidence labels:** **[verified]** = read from Git, source, tool output or a live measurement; **[derived]** = follows deterministically from verified code/geometry; **[assessment]** = my judgement; **[assumption]** = unverified belief.

---

## 1. Starting Git state

Checked before any edit **[verified]**:

| Item | Value |
|---|---|
| `git rev-parse HEAD` | `3b07734b775e47b09b2e74ca56c0d010652d84ca` |
| Branch | `phase-1.5-final-review...origin/phase-1.5-final-review` |
| Tracked modifications | 6 files, +51 / −11 (`globals.css`, `more/page.tsx`, `app-nav.tsx`, `app-shell.tsx`, `ui/button.tsx`, `ui/submit-button.tsx`) |
| Staged | nothing (`git status` shows no staged entries) |
| Untracked | `tests/button-geometry.test.ts`, the Stage 2 report, the Stage 2.1 review report, three Stage 1 reports, `screenshots/visual-qa/` |

This matches the expected state exactly, so work continued. Git's `LF will be replaced by CRLF` notices on every diff command are the usual Windows checkout warnings for this repo, not content problems.

---

## 2. Focus-ring clipping — root cause and fix

### Root cause [verified]

The five tabs are equal grid cells (`grid-cols-5`) inside the 390 px-max column, each 72 px × 79 px, flush with the column's left and right edges. The global focus indicator is `outline: 2px solid var(--color-brand); outline-offset: 2px`, i.e. a ring drawn **outside** the element box, reaching 4 px beyond it.

At 360 × 800 the dashboard tab box is `x 0 → 72` and the More tab box is `x 288 → 360`, with the column spanning `0 → 360`. Stage 2 measured the More ring reaching `x 363.2` / `y 803.2` against a column ending at `360` / `800`, so the column's `overflow-hidden` removed the outer right and bottom segments.

Two things matter here:

1. The column's `overflow-hidden` is **not** what kept the layout contained — `<main>` is its own scroll container (`overflow-y-auto`) and the nav is `shrink-0`, and the column has no rounded corners, so nothing overflows it by design.
2. Removing it would not fix the defect at either tested width anyway **[derived]**: at 360 px and at 390 px the column is exactly viewport-wide, so a ring drawn outside the tab box still falls outside the viewport, which the browser clips regardless.

### Fix [verified]

One utility on the nav links only, in `src/components/app-nav.tsx`:

```tsx
"flex h-[79px] flex-col items-center justify-center gap-1 focus-visible:outline-offset-[-2px]"
```

`outline-offset: -2px` places the ring **inside** the tab box, so all four of its edges are within the column and within the viewport. Nothing else changed: no margins, no padding, no size, no colour, no tab order, no grid change. The `overflow-hidden` column, the `<main>` scroll model, the 80 px nav band (79 px link + 1 px border), the safe-area padding, the background, the border and the 5-column grid are untouched.

Why inset the ring rather than inset the tabs **[assessment]**: giving the tabs side padding or margins would shift the approved five-tab geometry to buy space for an indicator; drawing the indicator inside the existing box costs no layout at all and is the usual treatment for edge-flush controls. WCAG 2.4.11 focus-appearance is satisfied — the ring is still 2 px, brand-coloured, and now fully visible.

### Measurements after the fix [verified]

All values are CSS px from `getBoundingClientRect` + computed styles, with `:focus-visible` genuinely active (real `Tab` traversal, not scripted focus).

**360 × 800** — column `x 0 → 360`:

| Tab | Box | Ring (outer boundary) | Fully in viewport | Inside column |
|---|---|---|---|---|
| Dashboard (first) | `0 → 72` vertical `721 → 800` | `1.6 → 70.4`, `722.6 → 798.4` | yes | yes |
| More (last) | `288 → 360` | `289.6 → 358.4`, `722.6 → 798.4` | yes | yes |

**390 × 844** — column `x 0.2 → 390.2`:

| Tab | Box | Ring | Fully in viewport | Inside column |
|---|---|---|---|---|
| Dashboard | `0.2 → 78.2` vertical `765 → 844` | `1.8 → 76.6`, `766.6 → 842.4` | yes | yes |
| More | `312.2 → 390.2` | `313.8 → 388.6`, `766.6 → 842.4` | yes | yes |

Before the fix the same More ring ended at `363.2` horizontally; it now ends at `358.4`, i.e. inside the 360 px column. Development-environment note **[verified]**: at `devicePixelRatio 1.25` Chromium snaps the 2 px outline to 1.6 CSS px, as the Stage 2 report already documented; the offset reports `-1.6px` for the same reason, and the sign is what matters.

Screenshots (dev server, dashboard scrolled to its end so the nav is in its real position):

![360×800, first tab focused](implementation-planning/phase-1.5/screenshots/visual-qa/stage2-1-360-first-tab.png)

![360×800, last tab focused](implementation-planning/phase-1.5/screenshots/visual-qa/stage2-1-360-last-tab.png)

![390×844, first tab focused](implementation-planning/phase-1.5/screenshots/visual-qa/stage2-1-390-first-tab.png)

![390×844, last tab focused](implementation-planning/phase-1.5/screenshots/visual-qa/stage2-1-390-last-tab.png)

Both captured rings are unbroken rectangles with visible left, top, right and bottom edges; the last-tab shots show the previously clipped right edge inside the column. The dark circular badge at the bottom-left is the Next.js dev-tools indicator (development only) **[assumption: absent from a production build — not built or deployed here]**.

Keyboard operability of all five tabs is unchanged **[verified]**: Tab reaches the nav links in order, and pressing Enter on the Dashboard tab performed a client-side navigation to `/dashboard`.

---

## 3. PageDown with document focus — root cause and fix

### Root cause [verified]

Since VQ-05 the column is exactly one viewport tall (`h-dvh` → `h-full`) and `<main>` is the scroller. The document therefore has **no scrollable overflow**: `documentElement.scrollHeight` = `clientHeight` (800 at 360 × 800), and `window.scrollY` stayed 0 throughout.

Keyboard scrolling keys act on the nearest scrollable ancestor of the **focused** element. With focus on `<body>`, that ancestor chain is the document, which cannot scroll, so PageDown was a no-op (Stage 2 measured 0 px). Wheel and touch act on the element under the pointer — inside `<main>` — which is why they kept working, and why pressing Tab (moving focus into the content) was the only way to restore keyboard scrolling.

### Fix [verified]

`src/components/app-shell.tsx` gained a small hook, `useDocumentScrollKeys`, attached to the shell with a ref to `<main>`:

- It listens for `keydown` on `window` (the only place a body-focused key event reaches) and **returns immediately for any key not scroll-related**: only ArrowUp/ArrowDown, PageUp/PageDown, Space, Home and End are considered.
- It returns when `event.defaultPrevented` is set, or when Alt/Ctrl/Meta is held (so browser and OS shortcuts such as Ctrl+PageUp are never touched), or when Shift is held with any key other than Space (so Shift+Arrow/Home/End keep extending the text selection — the F-1 fix in §3.1).
- **It returns unless `document.activeElement` is `<body>` or `<html>`.** A focused link, button, input, textarea, select or any other control keeps its native behaviour; nothing is re-implemented for it and nothing is `preventDefault`ed.
- It returns when the document itself can scroll (defensive: the hook never competes with native document scrolling) or when `<main>` has nothing to scroll.
- Only then does it scroll `<main>`: 40 px for an arrow key, 87.5 % of `main.clientHeight` for PageUp/PageDown/Space (Shift+Space reverses), `0` for Home and `scrollHeight` for End, via `main.scrollTo()`, followed by `preventDefault()`.

No global shortcut is created, no key is captured outside that one state, and the existing key handlers (form fields, links, buttons) are untouched. Making the shell a client component is the only structural consequence; its `children` are still server-rendered components passed through from the pages, so no data fetching moved to the client **[verified by the app rendering identically and no hydration warnings in the console]**.

Alternative considered and rejected **[assessment]**: giving `<main>` `tabIndex` and focusing it on load/route change. It fixes the state after navigation but not the state the requirement names (fresh load, focus on body), and adding a tab stop to a landmark changes the tab order — a bigger behavioural change than the guarded listener.

### Verification [verified, at 360 × 800]

| Check | Result |
|---|---|
| Body focused, PageDown | `main.scrollTop 0 → 43.2` (its maximum) |
| Body focused, ArrowDown | `0 → 40` (line delta, distinct from PageDown) |
| Body focused, End | `43.2` |
| Body focused, Home | `0` |
| Link focused **inside** `<main>`, PageDown | `0 → 43.2` via the browser's own behaviour — the hook stood down (active element `A`) |
| Input focused, PageDown | keydown arrived with `defaultPrevented: false`, target `INPUT`, and the typed value `"abc"` was preserved; scrolling was the browser's own |
| Wheel over the content | `0 → 43.2` |
| After a client-side navigation (Enter on the Dashboard tab) with focus back on body | PageDown `0 → 43.2` — the hook is live again after the shell remounts |
| Last content reachable above the nav | at maximum scroll the last quick-action tile bottomed at `719.6`, nav top `720.2` |

The input check used a temporary `<input>` injected into the page for the duration of the test and removed immediately afterwards, because none of the five shell screens contains a form field (the real auth fields live outside `AppShell`); the probe listener and element were discarded. It is an instrumented check, not a normal user flow.

### 3.1 Shift-modified keys — F-1 fix (Stage 2.2)

The final read-only source review (`FINAL_STAGE_2_SOURCE_REVIEW_REPORT.md` §2.4) found one real defect in this hook, and it was this: the modifier guard tested `altKey`, `ctrlKey` and `metaKey` but not `shiftKey`, so `Shift`+Arrow/Home/End/PageUp/PageDown reached the scroll branches. In a browser `Shift` is not a scrolling modifier — it extends the text selection from the current anchor — and after a double-click on text `document.activeElement` is still `<body>`, which is exactly the state this hook acts on. The review proved it by A/B with real keypresses: the same `Shift+ArrowDown` grew a selection from 7 to 42 characters on a build without the hook, and on this build left the selection at 1 character while `<main>` moved 40 px.

The fix is one guard, placed immediately after the existing modifier guard and before the focus test **[verified]**:

```ts
// Shift + an arrow/Home/End is how text selection is extended, so leave
// those to the browser. Shift+Space (page up) is still forwarded below.
if (event.shiftKey && event.key !== " ") return;
```

The `event.key !== " "` exemption is what keeps `Shift+Space` — the only shift gesture this hook owns — working. The `page` branch still reads `event.shiftKey` to pick its direction; after the guard that is reachable only for `Shift+Space`, i.e. the case it was written for. Nothing else changed: not the constants, not the focus test, not the effect, not the cleanup.

Measured at 360 × 800 on `/dashboard` after a fresh navigation, with a `keydown` probe reading `event.defaultPrevented` and `document.activeElement` on `BODY` **[verified]**:

| Gesture (body focused) | Selection | `<main>` scrollTop | `preventDefault` |
|---|---|---|---|
| double-click a word, then `Shift+ArrowDown` | 9 → 19 chars | `0 → 0` | no |
| `Shift+ArrowDown` (range anchor over the title) | 4 → 22 chars | `0 → 0` | no |
| `Shift+ArrowUp` | 22 → 4 chars | `0 → 0` | no |
| `Shift+End` | → 12 chars, end of line | `0 → 0` | no |
| `Shift+Home` | collapses to line start | `0 → 0` | no |
| `Shift+PageDown` / `Shift+PageUp` | native | `0 → 41.6` / `41.6 → 0` | no |
| `Shift+Space` | — | `43.2 → 0` (page up) | **yes** |
| `ArrowDown` | — | `0 → 40` | yes |
| `PageDown` | — | `40 → 43.2` | yes |
| `Home` / `End` | — | `43.2 → 0` / `0 → 43.2` | yes |
| `Ctrl+ArrowDown` | — | unchanged | no |
| `ArrowDown` with a link focused (`A` "View" → `/inventory`) | — | unchanged | no |
| `ArrowDown` inside a focused input | typed value `"abc"` kept | unchanged | no |

The `Shift+PageDown`/`PageUp` rows show the browser itself moving `<main>`; that is native scrolling by the engine, not the hook — the point is only that the key is no longer consumed, so no selection gesture is stolen. Two environment notes **[verified]**: the synthetic double-click on the `<h1>` selected a single character here both before and after the fix (so it is a quirk of the capture environment, not a regression), and the end-to-end gesture was therefore reproduced on the subtitle line, where a double-click selected "business " and `Shift+ArrowDown` extended it. The console stayed free of errors and hydration warnings throughout, and unmodified `Shift`-free scrolling, modifier keys, inputs and links behave exactly as in §3.

All four checks were rerun on this final content (§7).

---

## 4. SubmitButton regression coverage

### What was missing [verified]

The Stage 2 test called `buttonClasses()` directly, so it could not see which height any component *asks for*. The review flagged this: deleting `height = "auth"` from `SubmitButton` would leave every existing assertion green while both auth forms silently returned to 54 px.

### What was added [verified]

`tests/button-geometry.test.ts` keeps its three original class-level tests untouched and gains a second block, `SubmitButton height wiring`, which renders the **real components** with `renderToStaticMarkup` from `react-dom/server` and reads the `class` attribute that would reach the browser:

| Test | Asserts |
|---|---|
| defaults to the 52 px auth height | rendered `<SubmitButton>` carries `min-h-[52px]` and not `min-h-[54px]` |
| submits its form and keeps the caller's classes | `type="submit"`, `w-full` passed through, label rendered |
| still accepts the default height explicitly | `<SubmitButton height="default">` carries `min-h-[54px]`, not `min-h-[52px]` |
| leaves ordinary Button controls at 54 px | rendered `<Button>` carries `min-h-[54px]`, not `min-h-[52px]` |

Environment notes **[verified]**:

- No dependency was added. The project has no jsdom or testing-library, and `react-dom/server` renders the client component fine in the existing `node` test environment, so a component-level test was feasible without touching `package.json`, the lockfile or `vitest.config.mts`.
- The test file stays `.ts` (matching the configured `tests/**/*.test.ts` include) and builds elements with `createElement`, so no JSX transform or config change was needed.
- `SubmitButton` types its label as a required child, which `createElement` then demands inside the props object while the repo's lint rules forbid passing children as a prop. The block therefore declares a small typed local view of the component (`{ height?: "default" | "auth"; className?: string }`) so the children argument stays and prop typos are still caught by TypeScript. This is a test-only typing aid; application code is unchanged.

### Proof that the new test closes the gap [verified]

Mutation check: the default was temporarily changed to `height = "default"`, the file run, then restored byte-identically (`cmp` confirmed).

```
✓ button heights (3)                      ← all original assertions still green
× defaults to the 52 px auth height       ← the new test fails
  Expected: "min-h-[52px]"  Received: "…font-semibold min-h-[54px] transition-colors…"
Tests  1 failed | 6 passed (7)
```

That is exactly the regression the review described, now caught.

**Remaining limitation [assessment]:** the new assertions are still class-string assertions — they prove which tokens the component requests, not the painted box. A global CSS override or a conflicting utility could pass the test while the UI regressed. The rendered heights were therefore verified in the browser (§6), and there is still no automated coverage of VQ-03, VQ-05 or VQ-07.

---

## 5. Files modified and why

| File | Change | Why |
|---|---|---|
| `src/components/app-nav.tsx` | one utility (`focus-visible:outline-offset-[-2px]`) + comment on the nav link | §2 — draw the ring inside the tab box so it cannot be clipped by the column/viewport edge |
| `src/components/app-shell.tsx` | `"use client"`; `useRef` on `<main>`; `useDocumentScrollKeys` hook; comment on the scroll model; Shift guard in §3.1 | §3 — forward scroll keys to `<main>` only when the document itself is focused, and never consume a selection-extending `Shift` gesture |
| `tests/button-geometry.test.ts` | new `SubmitButton height wiring` block (4 tests); original 3 tests unchanged | §4 — cover the real component's default height |

Four screenshots were added to `implementation-planning/phase-1.5/screenshots/visual-qa/` (`stage2-1-360-first-tab.png`, `stage2-1-360-last-tab.png`, `stage2-1-390-first-tab.png`, `stage2-1-390-last-tab.png`) and this report is new. No other file was edited: `globals.css`, `more/page.tsx`, `ui/button.tsx` and `ui/submit-button.tsx` still hold only their Stage 2 changes **[verified by `git diff`]**.

Working-tree totals now **[verified]**: 6 files, **+142 / −13** (Stage 2's +51/−11, the two 2.1 source changes, and the four-line Shift guard of §3.1).

---

## 6. Browser measurements and screenshots

Environment **[verified]**: existing dev server `http://localhost:49982` (pre-existing, left running), signed in as the fixture Owner, Chromium via the Local browser panel, `devicePixelRatio 1.25`.

**Focus rings** — §2 tables and four screenshots. Both outer tabs, both viewports, ring fully inside viewport and column.

**Keyboard behaviour at 360 × 800** — §3 table: body-focus PageDown 0 → 43.2, ArrowDown → 40, Home/End, in-content PageDown, editable field not intercepted, wheel, post-navigation PageDown, last-tile reachability.

**Heights [verified]:**

| Control | Height | Evidence |
|---|---|---|
| Login submit | **52** | `min-h-[52px]`, measured 52 on `/login` (fresh incognito session, so the signed-in redirect could not mask it) |
| Access Recovery submit | **52** | `min-h-[52px]`, measured 52 on `/access-recovery` |
| More → Sign Out | **52** | `min-h-[52px]`, measured 52; still a `type="submit"` button inside its form |
| Ordinary `Button` | **54** | asserted by the new render test (`min-h-[54px]`); not re-measured in the browser because `/login` and `/access-recovery` are reachable only when signed out and the error/unauthorized screens were outside this stage's surface |

**Layout at both widths [verified]:** horizontal overflow `0` (`scrollWidth − clientWidth`) at 360 × 800 and 390 × 844; nav measured `79.8` px (79 px link + 1 px border at dpr 1.25) and stayed in its own band; the document itself still does not scroll at 360 × 800 (`scrollHeight` 800 = `clientHeight`), confirming VQ-05's model is intact rather than replaced by document scrolling.

**Preserved content [verified]:** the More screen still shows the account card with the email line, the "Planned for Phase 2" notice and the Sign Out action; the auth form still labels its fields "Email address" / "Password" (email-only wording) and Access Recovery keeps its hint text.

**Not performed, deliberately:** no access-recovery email sent, no sale or stock transaction created, no sign-in or sign-out submitted.

---

## 7. Test, typecheck, lint, diff-check results

Final run on the final file contents **[verified]**:

```
$ npm test          → 3 files, 25 tests passed (routes 8, roles 10, button-geometry 7)
$ npm run typecheck → tsc --noEmit, exit 0
$ npm run lint      → eslint, exit 0
$ git diff --check  → no output, exit 0
```

An earlier lint failure (`react/no-children-prop`, from passing children inside the props object to satisfy `createElement`) was fixed in the test itself rather than suppressed — the children argument stayed and the typed local view keeps prop checking. No lint rule was disabled, no test weakened.

---

## 8. Remaining risks and limitations

1. **The scroll behaviour depends on JavaScript.** Before hydration (or with JS disabled) PageDown from body focus is inert again. The hook only adds behaviour; nothing that worked before is lost **[assessment]**.
2. **The key deltas are ours, not the browser's.** 40 px per arrow and 87.5 % of the scroll area per page approximate the common defaults and are only applied where native scrolling is already a no-op, but they are not byte-identical to Chrome/Firefox internals and could differ slightly from another engine's paging **[assessment]**.
3. **`AppShell` is now a client component.** Page content remains server-rendered, but the shell's own markup is now in the client bundle. No hydration warning appeared in the console; the production bundle effect was not built or measured here **[verified for dev, assumption for build size]**.
4. **Unverified environments:** iOS/Android Safari, Firefox, 200 % zoom, screen readers, and real touch scrolling. The screen-reader risk is low because the listener only acts when `<body>` itself has focus, which is not the state an AT virtual cursor puts the page in **[assessment]**.
5. **The nav ring now sits inside the tab.** It is still 2 px and brand-coloured, but the indicator no longer paints into the gutter. This is an intentional visual change limited to the five nav tabs; every other focus ring (including the VQ-07 red) is unchanged **[verified]**.
6. **Test coverage is still string-level.** It proves the requested tokens, not the painted box (§4), and VQ-03/05/07 remain manually verified only.
7. **Dev-only overlay.** The Next.js dev-tools indicator overlaps the first tab's lower-left corner in development and can intercept a click there; keyboard operation and measurements were unaffected. A production build was not produced in this stage **[verified in dev / assumption for production]**.

---

## 9. Stage 2 corrections remain intact

| Correction | Status | Evidence |
|---|---|---|
| VQ-02 auth submit 52 px | intact | measured 52 on `/login` and `/access-recovery`; render test pins 52 |
| VQ-02 default 54 px | intact | render test pins `min-h-[54px]` for `<Button>`; `ui/button.tsx` unchanged in 2.1 |
| VQ-02 error/unauthorized buttons | unchanged | `ui/button.tsx` and those pages are untouched by the 2.1 diff |
| VQ-03 Sign Out 52 px, wording, colour, placement, form action, submit | intact | measured 52; same `<form>`-wrapped `type="submit"` button with `text-danger` / `border-danger`; `more/page.tsx` unchanged in 2.1 |
| VQ-05 independent `<main>` scrolling, own nav band, nothing concealed | intact | document still non-scrolling; body-focus PageDown now scrolls `<main>`; last tile bottoms at 719.6 against nav top 720.2 |
| VQ-05 no horizontal overflow | intact | 0 px at 360 × 800 and 390 × 844 |
| VQ-07 red ring on invalid focus | intact | focused field with `aria-invalid="true"` → `rgb(220, 38, 38)`; shown by toggling the attribute on a focused field rather than by a failed sign-in |
| VQ-07 brand-blue ring on valid focus | intact | `rgb(37, 99, 235)`, same ring width and offset before and after the toggle |
| VQ-07 `aria-invalid`/validation unchanged | intact | `globals.css`, `ui/input.tsx` and both auth forms untouched in 2.1 |
| More: account card, Phase 2 notice, Sign Out | intact | all present on `/more` |
| Email line, email-only wording, password clearing | intact | email line and "Email address" label verified; password clearing lives in `login-form.tsx`, untouched by this stage's diff |
| Routes, permissions, Supabase, schema, migrations, Figma assets, RDR/ERD/UML | untouched | no such file appears in the diff; no schema, migration, environment or deployment setting was run or changed |

---

## 10. Final Git status

```
## phase-1.5-final-review...origin/phase-1.5-final-review
 M src/app/globals.css
 M src/app/more/page.tsx
 M src/components/app-nav.tsx
 M src/components/app-shell.tsx
 M src/components/ui/button.tsx
 M src/components/ui/submit-button.tsx
?? implementation-planning/phase-1.5/STAGE_2_1_ACCESSIBILITY_REPORT.md
?? implementation-planning/phase-1.5/STAGE_2_GIT_DIFF_REVIEW_REPORT.md
?? implementation-planning/phase-1.5/STAGE_2_VISUAL_CORRECTIONS_REPORT.md
?? implementation-planning/phase-1.5/STOCKWISE_VISUAL_QA_REPORT.md
?? implementation-planning/phase-1.5/VERCEL_GITHUB_CONNECTION_VERIFICATION_REPORT.md
?? implementation-planning/phase-1.5/VERCEL_PREVIEW_RECOVERY_REPORT.md
?? implementation-planning/phase-1.5/screenshots/visual-qa/
?? tests/button-geometry.test.ts
```

HEAD is still `3b07734b775e47b09b2e74ca56c0d010652d84ca`; nothing is staged, committed, pushed or deployed; no branch or Git config was changed; no dependency, lockfile, migration, environment variable or Supabase/Vercel setting was touched.

Stage 1 artifacts are untouched **[verified]**: their mtimes are still `16:31:36`, `16:44:44`, `16:57:24` for the three reports and 16:48–16:56 for the Stage 1 screenshots, and `screenshots/visual-qa/` now holds 31 files (27 Stage 1/Stage 2 captures plus the four 2.1 captures). The dev server on `127.0.0.1:49982` was reused for read-only measurements and is still running.

**Changes are left uncommitted, awaiting your approval.**
