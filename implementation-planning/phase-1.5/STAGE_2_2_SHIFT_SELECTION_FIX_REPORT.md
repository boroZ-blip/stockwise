# STOCKWISE — Stage 2.2: F-1 Shift-Selection Fix

**Date/time:** 2026-12-05, 18:10–18:24 (local, UTC+08:00)
**Scope:** defect **F-1 only**, from `FINAL_STAGE_2_SOURCE_REVIEW_REPORT.md` §2.4 / §9. No other correction, requirement, report section or file was touched.

**Evidence labels:** **[verified]** = read from Git, source, tool output or a live measurement; **[derived]** = follows deterministically from verified code/geometry; **[assessment]** = my judgement; **[unverified]** = not tested here.

---

## 1. Starting Git state

Checked before any edit **[verified]**:

| Item | Value |
|---|---|
| `git rev-parse HEAD` | `3b07734b775e47b09b2e74ca56c0d010652d84ca` |
| Branch | `phase-1.5-final-review...origin/phase-1.5-final-review` |
| Tracked modifications | 6 files, +138 / −13 (`globals.css`, `more/page.tsx`, `app-nav.tsx`, `app-shell.tsx`, `ui/button.tsx`, `ui/submit-button.tsx`) |
| Staged | nothing |
| Untracked | `tests/button-geometry.test.ts`, the four Stage 2 / 2.1 / final-review reports, three Stage 1 reports, `screenshots/visual-qa/` |

This matches the brief's expected state exactly — same branch, same HEAD, six modified source files, nothing staged, the Stage 1/2/2.1 reports and screenshots intact and `FINAL_STAGE_2_SOURCE_REVIEW_REPORT.md` present — so the fix proceeded. Nothing was cleaned or reset.

---

## 2. The fix

### Defect being fixed [verified in the final review, re-read here]

`useDocumentScrollKeys` in `src/components/app-shell.tsx` filters keys with

```ts
if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
```

`shiftKey` was not in that test, so `Shift+ArrowUp/Down`, `Shift+Home/End` and `Shift+PageUp/Down` fell through to the scroll branches. A browser does not treat `Shift` as a scroll modifier — it extends the text selection from the current anchor — and after a double-click on text `document.activeElement` is `BODY`, which is precisely the state the hook acts on. The review's A/B proved the regression with real keypresses (selection 7 → 42 characters with no scroll on a build without the hook; selection stuck at 1 character and `<main>` +40 px on this build).

### Change applied [verified]

One guard, immediately after the existing modifier guard and before the focus test:

```ts
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;

      // Shift + an arrow/Home/End is how text selection is extended, so leave
      // those to the browser. Shift+Space (page up) is still forwarded below.
      if (event.shiftKey && event.key !== " ") return;

      // A control or editable field owns the keyboard; leave it alone.
      const focused = document.activeElement;
```

Four added lines (blank separator, two comment lines, one condition). Nothing else in the handler changed — not `SCROLL_KEYS`, not `LINE_SCROLL_PX` / `PAGE_SCROLL_RATIO`, not the document-scrollable or nothing-to-scroll guards, not the `switch`, not the listener registration or cleanup.

The `event.key !== " "` exemption is deliberate: `Shift+Space` is the only shift-modified key this hook owns, and the `page` branch's `event.shiftKey ||` direction test now only fires for it, which is the case it was written for **[derived]**.

### Resulting behaviour

| Key state | Behaviour |
|---|---|
| `Shift+ArrowUp` / `Shift+ArrowDown` | native text selection extends; `<main>` does not scroll |
| `Shift+Home` / `Shift+End` | native selection to the line start/end |
| `Shift+PageUp` / `Shift+PageDown` | native browser behaviour (no longer intercepted) |
| `Shift+Space` | existing custom page-up still applies |
| Unmodified Arrow/Page/Home/End | unchanged: 40 px line, 87.5 % page, start/end |
| `Ctrl` / `Alt` / `Meta` combinations | still not intercepted |
| Keys pressed with any control, link or input focused | still not intercepted (unchanged focus test) |

---

## 3. Report update

`implementation-planning/phase-1.5/STAGE_2_1_ACCESSIBILITY_REPORT.md` was updated in three minimal places and nowhere else **[verified]**:

1. **§3, modifier bullet** — now records that the hook also stands down when `Shift` is held with any key other than Space, pointing at the new §3.1.
2. **§3.1 — new subsection "Shift-modified keys — F-1 fix (Stage 2.2)"** — the finding, the one-line guard with its comment, the `Shift+Space` exemption, the measured gesture table, and the two environment notes about the double-click quirk.
3. **§5** — the `app-shell.tsx` row mentions the Shift guard, and the working-tree total is corrected from +138 / −13 to **+142 / −13**.

No prior finding, measurement, table or conclusion in §1–§10 was reworded, and no Stage 2 statement was changed. The other reports — including `FINAL_STAGE_2_SOURCE_REVIEW_REPORT.md` itself — were not edited; the defect record there stays as the historical finding this task acted on.

---

## 4. Browser checks

Environment **[verified]**: the existing dev server `http://localhost:49982` (pre-existing PID 33016, left running), Chromium via the Local browser panel at 360 × 800, signed in as the fixture Owner, `devicePixelRatio 1.25`. `/dashboard` has a scrollable `<main>` (763 px content in 720 px) and a non-scrolling document, so both the hook and native behaviour are observable.

Method: a `keydown` probe added in page memory recorded `key`, `shiftKey`/`ctrlKey` and `event.defaultPrevented` for each press; `window.getSelection()` and `main.scrollTop` were read after each press. Real key events went through `preview_press`, not synthetic dispatch.

**One setup note that matters [verified]:** the first attempt to test after the edit still showed the old behaviour (`Shift+ArrowDown` prevented, `<main>` +40 px), because React Fast Refresh re-rendered the component without re-running the effect — its dependency `[ref]` had not changed, so the first-generation listener was still attached. A page navigation reloaded the module and the new guard took effect; every result below is from that post-navigation run, i.e. the current working-tree source. Anyone re-checking this by hand should reload rather than trust the HMR state.

### Results [verified]

| Check | Gesture | Result |
|---|---|---|
| Double-click a word, then `Shift+ArrowDown` | real double-click on the subtitle, then Shift+ArrowDown | double-click selected `"business "` (9 chars) with `activeElement` `BODY`; `Shift+ArrowDown` extended it to 19 chars (`"business overview\n\n"`), `<main>` stayed `0`, keydown **not** prevented |
| `Shift+ArrowDown` from an explicit range anchor | selection `"Good"` (4 chars) | 4 → 22 chars, `<main>` `0 → 0`, not prevented |
| `Shift+ArrowUp` | from 22 chars | 22 → 4 chars, `<main>` `0 → 0`, not prevented |
| `Shift+End` | from 4 chars | extended to `"Good morning"` (12 chars), line end, `<main>` `0 → 0`, not prevented |
| `Shift+Home` | from 12 chars | collapsed to line start, `<main>` `0 → 0`, not prevented |
| `Shift+PageDown` | body focused | not prevented; the browser itself moved `<main>` `0 → 41.6` |
| `Shift+PageUp` | body focused | not prevented; `<main>` `41.6 → 0` |
| `Shift+Space` (must still page up) | `<main>` at its maximum `43.2` | `43.2 → 0`, **prevented: true** — existing custom page-up intact |
| `ArrowDown` | body focused | `0 → 40`, prevented — unchanged |
| `PageDown` | body focused | `40 → 43.2` (clamped), prevented — unchanged |
| `Home` / `End` | body focused | `43.2 → 0` / `0 → 43.2`, prevented — unchanged |
| `Ctrl+ArrowDown` | body focused | `<main>` unchanged at `43.2`, **not** prevented |
| Interactive element: link | `A` "View" (`/inventory`) focused, `ArrowDown` | not prevented, target `A`, `<main>` unchanged — the hook stood down |
| Interactive element: input | temporary `<input>` focused, typed `"abc"`, `ArrowDown` | value `"abc"` preserved, not prevented, target `INPUT`, `<main>` unchanged; the element was removed immediately afterwards |

`Shift+PageDown`/`PageUp` moving `<main>` is the engine's own scrolling of the nearest scrollable region once the key is no longer consumed; the selection gestures are the ones that matter and they are no longer stolen.

The console held only HMR and React DevTools notices — no errors, no hydration warnings **[verified]**.

**Not performed, deliberately:** no sale, stock transaction, sign-in/out, access-recovery email or any other state-changing action; nothing was clicked that navigates or submits. **Not verified here:** Firefox, Safari, iOS/Android, screen readers, 200 %/400 % zoom, forced-colours mode and a production build.

Two honest limitations **[verified]**: a synthetic double-click on the `<h1>` produced only a one-character selection both before and after the fix (a capture-environment quirk, not a regression), so the end-to-end gesture was reproduced on the subtitle line instead; and the input check used a temporary injected field, because none of the five shell screens contains a form input.

---

## 5. Tests, typecheck, lint, diff-check

Run on the final file contents **[verified]**:

```
$ npm test          → 3 files, 25 tests passed (routes 8, roles 10, button-geometry 7), exit 0
$ npm run typecheck → tsc --noEmit, exit 0
$ npm run lint      → eslint, exit 0
$ git diff --check  → no output, exit 0
```

Test counts are unchanged from Stage 2.1 — no test was added, removed, skipped or weakened, and the guard is behavioural (it only returns early), so the existing class-level and render tests are unaffected. `git diff --check` reports no whitespace errors; the only stderr output is Git's usual `LF will be replaced by CRLF` checkout notices for this Windows repo, not content problems.

---

## 6. Final Git status

`git rev-parse HEAD` is still `3b07734b775e47b09b2e74ca56c0d010652d84ca` **[verified]**.

```
## phase-1.5-final-review...origin/phase-1.5-final-review
 M src/app/globals.css
 M src/app/more/page.tsx
 M src/components/app-nav.tsx
 M src/components/app-shell.tsx
 M src/components/ui/button.tsx
 M src/components/ui/submit-button.tsx
?? implementation-planning/phase-1.5/FINAL_STAGE_2_SOURCE_REVIEW_REPORT.md
?? implementation-planning/phase-1.5/STAGE_2_1_ACCESSIBILITY_REPORT.md
?? implementation-planning/phase-1.5/STAGE_2_2_SHIFT_SELECTION_FIX_REPORT.md
?? implementation-planning/phase-1.5/STAGE_2_GIT_DIFF_REVIEW_REPORT.md
?? implementation-planning/phase-1.5/STAGE_2_VISUAL_CORRECTIONS_REPORT.md
?? implementation-planning/phase-1.5/STOCKWISE_VISUAL_QA_REPORT.md
?? implementation-planning/phase-1.5/VERCEL_GITHUB_CONNECTION_VERIFICATION_REPORT.md
?? implementation-planning/phase-1.5/VERCEL_PREVIEW_RECOVERY_REPORT.md
?? implementation-planning/phase-1.5/screenshots/visual-qa/
?? tests/button-geometry.test.ts
```

`git diff --stat` is now 6 files, **+142 / −13** (was +138 / −13; the four added lines are the guard).

**Files changed by this stage — exactly the two the brief allowed [verified]:**

| File | Change |
|---|---|
| `src/components/app-shell.tsx` | the Shift guard + its two-line comment |
| `implementation-planning/phase-1.5/STAGE_2_1_ACCESSIBILITY_REPORT.md` | §3 bullet, new §3.1, the `app-shell.tsx` row and total in §5 |

Plus this new report. **No other source file, test, report, screenshot, mockup, ERD/UML or Figma asset was edited**; the Stage 1 artifacts keep their original mtimes and `screenshots/visual-qa/` still holds its 31 files.

`git diff --cached` is empty — **nothing is staged, committed, pushed or deployed**, no branch or Git config was changed, and no dependency, lockfile, migration, environment variable or Supabase/Vercel/GitHub setting was touched. The dev server on `127.0.0.1:49982` was reused for read-only measurements and is still running (it was navigated, never restarted).

---

## 7. Status

**F-1 is fixed and verified in the running app:** shift-modified Arrow/Home/End/Page keys are no longer consumed, native selection extension works from the double-click state, `Shift+Space` still pages up, and unmodified keys, modifiers, links and inputs behave exactly as before. All four checks pass.

This task authorised the F-1 fix only. **No commit, stage, push or deploy has been performed; changes are left uncommitted, awaiting your approval.**
