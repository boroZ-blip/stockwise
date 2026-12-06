# STOCKWISE — Stage 2 Git Diff & Working-Tree Review

**Review date/time:** 2026-12-05 17:16 (local, UTC+08:00)
**Mode:** strictly read-only. The only file created is this report. Nothing was staged, committed, checked out, cleaned, formatted or deployed.

**Evidence basis:** every statement below is marked as **[verified]** (read from Git output, source code, or a live measurement), **[derived]** (follows deterministically from verified code/geometry), or **[assessment]** (my judgement/recommendation).

---

## 1. Repository, branch, HEAD, initial state

| Command | Output | Status |
|---|---|---|
| `git rev-parse --show-toplevel` | `C:/Users/iancr/Desktop/AppDev` | **[verified]** correct repository |
| `git rev-parse HEAD` | `3b07734b775e47b09b2e74ca56c0d010652d84ca` | **[verified]** matches expected baseline |
| Branch (`git status -sb`) | `## phase-1.5-final-review...origin/phase-1.5-final-review` | **[verified]** expected branch |
| `git diff --stat` | 6 files, 51 insertions, 11 deletions | **[verified]** |
| `git diff --check` | no output, exit 0 | **[verified]** no whitespace errors |
| `git diff --name-only` | the six expected source files | **[verified]** no extras |
| `git diff --cached --name-only` | empty | **[verified]** index clean, nothing staged |

**Conclusion:** the repository state matches the expected state exactly. No discrepancy to report.

The only warnings are Git's `LF will be replaced by CRLF` notices on the six files — the normal Windows checkout behaviour already documented for this project, not a content problem.

---

## 2. Tracked modifications and untracked files

### Tracked (modified, unstaged)

| File | +/− |
|---|---|
| `src/app/globals.css` | +9 / −0 |
| `src/app/more/page.tsx` | +1 / −1 |
| `src/components/app-nav.tsx` | +1 / −1 |
| `src/components/app-shell.tsx` | +9 / −3 |
| `src/components/ui/button.tsx` | +22 / −4 |
| `src/components/ui/submit-button.tsx` | +9 / −2 |

### Untracked (all `??`, nothing staged)

- `implementation-planning/phase-1.5/STAGE_2_VISUAL_CORRECTIONS_REPORT.md` — **exists**, untracked **[verified]**
- `implementation-planning/phase-1.5/STOCKWISE_VISUAL_QA_REPORT.md` — untracked
- `implementation-planning/phase-1.5/VERCEL_GITHUB_CONNECTION_VERIFICATION_REPORT.md` — untracked
- `implementation-planning/phase-1.5/VERCEL_PREVIEW_RECOVERY_REPORT.md` — untracked
- `implementation-planning/phase-1.5/screenshots/visual-qa/` — untracked directory, 27 PNGs
- `tests/button-geometry.test.ts` — untracked, new regression test

---

## 3. File-by-file diff review

### 3.1 `src/components/ui/button.tsx` — VQ-02

**What changed [verified]:** the hard-coded `min-h-[54px]` moved out of the shared class string into a `HEIGHTS` map (`default: min-h-[54px]`, `auth: min-h-[52px]`), with `ButtonHeight` exported and a third optional parameter `height: ButtonHeight = "default"` on `buttonClasses()`. The comment block now records the three conflicting source values.

**Corresponds to approval:** yes, exactly VQ-02 (auth 52 px, others unchanged).

**Unrelated changes:** none. Variants, radius, padding, typography, transitions and disabled styling are byte-identical apart from being reordered into a separate array element.

**Behaviour preserved:** default calls (`buttonClasses()`, `Button`) still produce `min-h-[54px]`, so `src/app/error.tsx` and `src/app/unauthorized/page.tsx` are untouched. No accessibility, auth or navigation logic is involved.

**Regression/edge analysis [derived]:**
- The new parameter is positional; a caller passing a fourth argument or a mistyped string is caught by TypeScript (`ButtonHeight` is a literal union). `tsc --noEmit` passes.
- `HEIGHTS[height]` cannot be `undefined` for any valid `ButtonHeight`, so no class can silently disappear.
- There is no `height` prop on the exported `Button` component, so nothing can accidentally create a 52 px non-auth button without changing that component deliberately.

**Complexity [assessment]:** the extra parameter is justified — it is the minimum change that isolates the auth geometry without resizing two unrelated screens. No duplicated style strings were introduced; both heights are single-line tokens in one map.

### 3.2 `src/components/ui/submit-button.tsx` — VQ-02 (wiring)

**What changed [verified]:** imports the `ButtonHeight` type, adds `height = "auth"` to the props with a matching type, and forwards it as the third argument to `buttonClasses`. A doc comment states the default.

**Corresponds to approval:** yes — this is what makes the two auth forms 52 px.

**Behaviour preserved [verified]:** `type="submit"`, `disabled={pending}`, `aria-busy={pending}`, `pendingLabel`, `variant` and `className` are unchanged. Only the class string changes.

**Call sites [verified]:** `src/app/login/login-form.tsx:50` and `src/app/access-recovery/recovery-form.tsx:61`, both `<SubmitButton pendingLabel=… className="w-full">` with no `height` prop, therefore both take `auth`. These are the only two `SubmitButton` usages in the repository.

**Edge [assessment]:** `SubmitButton` is now implicitly auth-shaped. If it is ever reused for a non-auth form, the author must pass `height="default"` explicitly. Acceptable for a two-call-site component, but worth remembering; the doc comment flags it.

### 3.3 `src/app/globals.css` — VQ-07

**What changed [verified]:** one new base-layer rule after the existing `:focus-visible`:

```css
[aria-invalid="true"]:focus-visible { outline-color: var(--color-danger); }
```

**Corresponds to approval:** yes, VQ-07 only.

**Behaviour preserved [verified]:** the global ring (`outline: 2px solid var(--color-brand); outline-offset: 2px`) is untouched, so valid fields and every other focusable element keep the brand treatment. Nothing sets `outline: none`.

**Specificity [derived]:** `[aria-invalid="true"]:focus-visible` (attribute + pseudo-class) outranks the bare `:focus-visible` rule, so `outline-color` wins while width and offset are inherited from the shorthand. Confirmed live during Stage 2: invalid focused field reported outline `rgb(220, 38, 38)`, valid focused field `rgb(37, 99, 235)`.

**Scope [verified]:** the selector only matches elements carrying `aria-invalid="true"`. `Input` sets `aria-invalid` to `true` or `undefined` (never `"false"`), so no valid field can match.

**Edge [assessment]:** a red outline on red text/border has lower visual contrast than blue, but the ring is a 2 px band on the white surface and the red is the approved error token; the field also carries a red border and an inline error message, so the focused-invalid state is still distinguishable. No weakening of the indicator.

### 3.4 `src/components/app-shell.tsx` + `src/components/app-nav.tsx` — VQ-05

**What changed [verified]:**

- Shell wrapper: `min-h-dvh` → `h-dvh`.
- Column: `min-h-dvh` → `h-full`, plus `overflow-hidden`.
- `<main>`: `flex-1` → `min-h-0 flex-1 overflow-y-auto`.
- Nav: `sticky bottom-0 z-20 mt-auto` → `z-20 shrink-0`. Height, border, background, safe-area padding, grid, icons, labels, `aria-current` and `aria-label="Main"` are untouched.
- Doc comment extended to explain the new scroll model.

**Corresponds to approval:** yes — the fix is at the responsible container, not a per-component margin or padding.

**Behaviour preserved [verified from source]:** the five tabs, ordering, active-state logic (`pathname === href || startsWith`), `aria-current="page"`, and the `NAV_TABS` source are unchanged. The 80 px height is unchanged (79 px link + 1 px top border), and `pb-[env(safe-area-inset-bottom)]` still applies, so on notched devices the bar grows by the inset and `<main>` shrinks by the same amount.

**Why the classes are correct [derived]:**
- `min-h-0` is required: without it a flex item refuses to shrink below its content height and `overflow-y-auto` would never produce a scrollbar.
- `shrink-0` on the nav prevents flex compression of the 80 px band.
- `overflow-hidden` on the column keeps the rounded/centred column edges clean if a child ever exceeds it.
- Because `main` is the scroll container, the nav is never painted over content; content is either visible above it or scrolled out of view.

**Verified live behaviour (Stage 2, still reproducible on the running dev server) [verified]:**
- 390 × 844: `main` 764 / content 764 — fits, no scrollbar, nav 764–844.
- 360 × 800 and 1280 × 800: `main` 720 / content 763 — a 43 px internal scroll; at maximum scroll the last quick-action tile bottoms out exactly at the nav's top edge.
- 1440 × 900: `main` 820 / content 820 — no scroll; nav at the viewport bottom.
- `documentElement.scrollHeight` equals the viewport height at every size — the document itself no longer scrolls.

**Findings introduced by this change [verified on the running dev server]:**

1. **Nav focus rings are clipped at the column edges.** With keyboard focus on the rightmost tab, the link box measured `x 288→360`, `bottom 800`, while the clipping column ends at `right 360` / `bottom 800`; the 2 px ring with 2 px offset reaches `x 364` / `y 804`, so `overflow-hidden` removes the outer right and bottom segments. `:focus-visible` still matches and the brand-colour ring is still drawn on the remaining sides. Before this change the column did not clip, so those segments painted outward. **Low severity**, purely visual, only noticeable at the outer two tabs and mainly on desktop where the column is centred.
2. **PageDown with focus on `<body>` no longer scrolls.** With focus on `body` and `main.scrollTop = 0`, pressing PageDown and ArrowDown left `main.scrollTop` at 0 and `window.scrollY` at 0. Focusing an element inside the content (e.g. the dashboard's "View" link) and pressing PageDown scrolled `main` to its 43 px maximum. Wheel/touch scrolling is unaffected. Today the overflow is 43 px, so impact is negligible; on a future long list a keyboard user who has not yet tabbed into the content would have to press Tab once before keyboard scrolling works. **Low severity**, real but narrow.

**Mobile/compatibility notes [assessment / partly derived]:**
- `h-dvh` follows the dynamic viewport, so iOS/Android URL-bar changes resize the column and `main` together; the nav stays pinned. This is the intended behaviour.
- Because the document no longer scrolls, mobile browsers will not collapse the URL bar while the user scrolls inside `main`. Cosmetic, but a genuine behaviour change worth one device check.
- `dvh` requires Safari 15.4+/Chrome 108+; older engines ignore the declaration and the column falls back to content height (nav at the end of content rather than pinned). The project already depended on `min-h-dvh` before this stage, so this is not a new compatibility floor.
- Visible scrollbars now render inside the 390 px column instead of at the window edge. Measured in Stage 2: the same 15 px was consumed either way (content 345 px wide in both models), so no width regression — only the scrollbar's position changed.
- Untested here: iOS/Android Safari, Firefox, 200 % zoom. These are **theoretical risks**, not verified defects.

---

## 4. Verification of the four corrections

### VQ-02 — auth button geometry
| Requirement | Result |
|---|---|
| Login submit uses 52 px | **[verified]** `SubmitButton` default `auth`; Stage 2 measured 52 px |
| Access Recovery submit uses 52 px | **[verified]** same component, measured 52 px |
| Other buttons unchanged | **[verified]** `Button` still resolves `default` → 54 px; `error.tsx`, `unauthorized/page.tsx` untouched by the diff |
| Height parameter cannot alter variants | **[verified]** heights and variants are separate maps in `buttonClasses` |
| No duplicated styling | **[verified]** one shared class list, one height token |

### VQ-03 — Sign Out
| Requirement | Result |
|---|---|
| 52 px high | **[verified]** `min-h-[52px]`; Stage 2 measured exactly 52 |
| Server action intact | **[verified]** `<form action={signOut}>` unchanged; action imported from `@/app/login/actions` |
| Submit behaviour intact | **[verified]** `type="submit"` unchanged |
| Wording / colour / placement intact | **[verified]** diff is a single class token; `text-danger`, `border-danger`, `bg-surface`, `hover:bg-danger-soft`, `mt-6`, `w-full` all unchanged |
| Accessibility intact | **[verified]** real `<button>` in a `<form>`, no aria changes |

### VQ-05 — navigation/content overlap
| Requirement | Result |
|---|---|
| Column bounded to viewport | **[verified]** `h-dvh` → `h-full` chain |
| Independent scroll behaviour | **[verified]** `min-h-0 flex-1 overflow-y-auto` on `<main>` |
| Nav keeps 80 px and safe-area | **[verified]** height from 79 px links + 1 px border; `pb-[env(safe-area-inset-bottom)]` retained |
| Nav cannot conceal the last item | **[verified]** nav is in flow; measured last tile bottom = nav top at maximum scroll |
| Short and tall viewports sensible | **[verified]** scrolls at 800 px tall, fits at 844/900 |
| No accidental loss of document scrolling | **[verified]** document scrolling is intentionally replaced by `main` scrolling; see the two findings in §3.4 |

### VQ-07 — invalid focus styling
| Requirement | Result |
|---|---|
| Invalid focused field visibly red | **[verified]** outline `rgb(220, 38, 38)`, border `rgb(220, 38, 38)` |
| Valid focused field keeps brand ring | **[verified]** outline `rgb(37, 99, 235)` |
| `aria-invalid` / validation unchanged | **[verified]** no change to `Input`, `login-form`, `recovery-form` or the actions; attribute still `true`/`undefined` |
| Global focus styling not weakened | **[verified]** base ring untouched, no `outline: none` anywhere in the repository |

---

## 5. Regression-test quality

`tests/button-geometry.test.ts` **[verified from source]:**

**What it does well [assessment]:**
- It imports and calls the **real** `buttonClasses()`; it does not re-declare an expected constant, so it fails if the implementation's branch logic changes.
- It asserts both directions (`auth` must contain 52 and not 54; `default` must contain 54 and not 52), which is the actual contract rather than a single happy path.
- It pins the shared geometry tokens (`rounded-xl`, `text-base`, `font-semibold`, `bg-brand`) for both heights, catching an accidental loss of the base class list when the height was extracted.
- It follows repository conventions: `tests/*.test.ts`, `describe`/`it`, `@/` alias, node environment, no new dependency.

**Limitations [assessment]:**
- Assertions are string-level. The suite cannot prove Tailwind emitted `min-h-[52px]` or that the rendered box is 52 px; a future `!important` global rule or a conflicting utility could pass the test while the UI regresses. Real height was verified manually in Stage 2, not by the test.
- It never mounts `SubmitButton`, so it does not prove the wiring (`height = "auth"`). Deleting that default would leave all three tests green while the auth buttons silently return to 54 px. **This is the most meaningful gap.**
- It does not cover the VQ-03, VQ-05 or VQ-07 corrections at all; those remain covered only by manual verification.

**Would it catch likely regressions?** Swapping the two `HEIGHTS` values, removing the parameter, or leaving both heights in one class string — yes. Removing the `SubmitButton` default — no.

Not rewritten, as instructed.

---

## 6. Stage 1 artifact preservation

All four expected entries remain untracked and intact **[verified]**:

| Artifact | mtime | Size | Stage 2 edit window |
|---|---|---|---|
| `STOCKWISE_VISUAL_QA_REPORT.md` | 16:57:24 | 15 710 B | before |
| `VERCEL_GITHUB_CONNECTION_VERIFICATION_REPORT.md` | 16:31:36 | 10 946 B | before |
| `VERCEL_PREVIEW_RECOVERY_REPORT.md` | 16:44:44 | 10 842 B | before |
| `screenshots/visual-qa/` (27 files) | 16:48–16:56 (Stage 1 group) | — | before |

The Stage 2 source edits are timestamped after 17:00 and the Stage 2 captures (`stage2-*.png`, 4 files) at 17:04–17:07, so the Stage 1 group predates them. The directory contains 23 Stage 1 captures plus the 4 Stage 2 captures the Stage 2 report describes. Nothing in this group is staged or modified by the diff, and this review changed none of them. **[verified]**

```text
STAGE_2_VISUAL_CORRECTIONS_REPORT.md   exists, untracked, 12 106 B, 17:09:12
```

---

## 7. Scope and security audit

`git diff` keyword scan for `supabase|service_role|anon_key|secret|token|password|process.env|DATABASE|migration|package.json|vercel.json|NEXT_PUBLIC` → **no matches** **[verified]**.

| Area | Finding |
|---|---|
| Supabase config / credentials | none touched **[verified]** |
| Auth or authorization logic | none touched; `signOut`/`signIn` actions, `requireAccount`, RLS untouched **[verified]** |
| Schema / migrations | none in the diff **[verified]** |
| Environment variables | none; no `.env*` file in the diff, none read or printed **[verified]** |
| RDR / ERD / UML / Figma assets | untouched; `design-reference/` not in the diff **[verified]** |
| Routes / server actions | no route or action file modified; the only action reference is the unchanged `form action={signOut}` **[verified]** |
| Dependencies / lockfiles | `package.json`, `package-lock.json` not in the diff **[verified]** |
| Deployment configuration | `vercel.json`, `.vercel/` untouched **[verified]** |
| Secrets exposed | none appeared in any diff hunk; nothing was printed **[verified]** |

The diff contains only class strings, a CSS rule, a TypeScript type/parameter and comments — no executable business logic.

---

## 8. Test results

```
$ git diff --check            → no output, exit 0
$ npm test                    → 3 files, 21 tests passed (roles 10, routes 8, button-geometry 3)
$ npm run typecheck           → tsc --noEmit, exit 0
$ npm run lint                → eslint, exit 0
```

All four checks pass **[verified]**. No dependency installation, lockfile change, migration or new dev server was performed; the pre-existing dev server on `127.0.0.1:49982` was only used for read-only measurements and left running.

---

## 9. Risks, limitations, unresolved concerns

**Verified, low severity (introduced by VQ-05):**
1. Focus rings on the outermost nav tabs are clipped by the column's `overflow-hidden` on their outer edge (measured: ring reaches 364/804 vs column edge 360/800).
2. PageDown/ArrowDown with focus on `<body>` no longer scrolls the app; scrolling works as soon as focus is inside the content.

**Verified, cosmetic:**
3. The scrollbar now renders inside the column rather than at the window edge (no width change: 15 px either way).
4. Mobile URL-bar collapse while scrolling may no longer occur, since the document is fixed.

**Structural, accepted:**
5. At 390 × 844 the dashboard fits with 0 px to spare (`main` 764 / content 764). Any 1–2 px growth starts a scrollbar at the reference viewport.

**Not verified / out of scope:**
6. iOS/Android Safari and Firefox behaviour, 200 % zoom, and screen-reader traversal.
7. The test suite cannot detect rendered-height regressions or the `SubmitButton` wiring gap described in §5.
8. The Stage 1 Preview (`dpl_C95tvQfU6Uxp8xHEJDjoAdbd6Qfx`) still serves the pre-correction build; these changes exist only in the working tree.

**Possible follow-ups, explicitly not implemented:** drop the now-redundant `overflow-hidden` (each child clips itself) or add a small `overflow-clip-margin`, and give `<main>` `tabIndex={-1}` plus focus-on-navigation so keyboard scrolling works without tabbing first. Both are optional polish and should not block this commit.

---

## 10. Recommendation

### READY FOR COMMIT WITH MINOR CONCERNS

Rationale [assessment]:
- The diff is exactly the four approved corrections — six source files, 51 insertions, 11 deletions — with no unrelated logic, configuration, dependency or document changes.
- All four checks pass, and the new test guards the 52/54 height contract at the class level.
- The two accessibility findings are real but small (partially clipped ring on the outer nav tabs; one extra Tab before keyboard scrolling), fully documented above, and independently fixable later without reworking this diff.
- Stage 1 evidence is untouched, so keeping the commit to the seven files above prevents it being swept in by accident.

**Suggested commit contents (for your explicit approval, not staged now):**

```text
src/app/globals.css
src/app/more/page.tsx
src/components/app-nav.tsx
src/components/app-shell.tsx
src/components/ui/button.tsx
src/components/ui/submit-button.tsx
tests/button-geometry.test.ts
```

Plus, at your discretion, `implementation-planning/phase-1.5/STAGE_2_VISUAL_CORRECTIONS_REPORT.md` and this review report. **Exclude** the four Stage 1 reports and `screenshots/visual-qa/` from this commit — they belong to a separate, explicitly authorized documentation commit.

---

### Final state at the end of this review

```
## phase-1.5-final-review...origin/phase-1.5-final-review
 M src/app/globals.css
 M src/app/more/page.tsx
 M src/components/app-nav.tsx
 M src/components/app-shell.tsx
 M src/components/ui/button.tsx
 M src/components/ui/submit-button.tsx
?? implementation-planning/phase-1.5/STAGE_2_GIT_DIFF_REVIEW_REPORT.md
?? implementation-planning/phase-1.5/STAGE_2_VISUAL_CORRECTIONS_REPORT.md
?? implementation-planning/phase-1.5/STOCKWISE_VISUAL_QA_REPORT.md
?? implementation-planning/phase-1.5/VERCEL_GITHUB_CONNECTION_VERIFICATION_REPORT.md
?? implementation-planning/phase-1.5/VERCEL_PREVIEW_RECOVERY_REPORT.md
?? implementation-planning/phase-1.5/screenshots/visual-qa/
?? tests/button-geometry.test.ts
```

HEAD is still `3b07734`; the index is empty; the only file this review created is this report.
