# STOCKWISE — Final Read-Only Source Review: Stage 2 + Stage 2.1

**Scope:** independent, read-only review of the combined Stage 2 visual corrections and Stage 2.1 accessibility corrections, performed against the actual working-tree source, not against earlier reports.

**Review date:** 2026-12-05
**Reviewed state:** branch `phase-1.5-final-review`, HEAD `3b07734b775e47b09b2e74ca56c0d010652d84ca`, changes uncommitted.
**Method:** `git` inspection, direct source reading, one live browser session against the already-running local dev server (`http://localhost:49982`), and four non-mutating checks (`npm test`, `npm run typecheck`, `npm run lint`, `git diff --check`). No source file was edited, formatted, staged, or committed. The only file written is this report.

**Finding labels used throughout**

| Label | Meaning |
| --- | --- |
| **Verified** | Directly established by source, Git output, a test run, or a measurement taken in this review |
| **Derived** | Follows deterministically from verified facts (CSS cascade, specificity, arithmetic) |
| **Assessment** | Reasoned engineering judgement, not mechanically provable |
| **Unverified** | Not tested or not established here |

---

## 1. Repository and Git state

**Verified** — the required commands returned:

| Command | Result |
| --- | --- |
| `git rev-parse --show-toplevel` | `C:/Users/iancr/Desktop/AppDev` (the Stockwise repository root) |
| `git rev-parse HEAD` | `3b07734b775e47b09b2e74ca56c0d010652d84ca` — matches the expected HEAD exactly |
| `git status --short --branch` | `## phase-1.5-final-review...origin/phase-1.5-final-review` with no ahead/behind markers, 6 modified tracked files, 8 untracked entries |
| `git diff --stat` | 6 files changed, **+138 / −13** |
| `git diff --check` | no output, exit 0 |
| `git diff --name-only` | the 6 expected source files only |
| `git diff --cached --stat` | empty, exit 0 — **nothing staged** |
| `git ls-files --others --exclude-standard` | 8 entries (3 Stage 2 family reports, 3 Stage 1 reports, `screenshots/visual-qa/` with 31 files, `tests/button-geometry.test.ts`) |

Modified tracked files (exactly the expected set, no extras, no deletions, no renames):

```text
src/app/globals.css
src/app/more/page.tsx
src/components/app-nav.tsx
src/components/app-shell.tsx
src/components/ui/button.tsx
src/components/ui/submit-button.tsx
```

Untracked entries:

```text
implementation-planning/phase-1.5/STAGE_2_1_ACCESSIBILITY_REPORT.md      (276 lines)
implementation-planning/phase-1.5/STAGE_2_GIT_DIFF_REVIEW_REPORT.md     (321 lines)
implementation-planning/phase-1.5/STAGE_2_VISUAL_CORRECTIONS_REPORT.md  (230 lines)
implementation-planning/phase-1.5/STOCKWISE_VISUAL_QA_REPORT.md         (Stage 1, 16:57:24)
implementation-planning/phase-1.5/VERCEL_GITHUB_CONNECTION_VERIFICATION_REPORT.md (Stage 1, 16:31:36)
implementation-planning/phase-1.5/VERCEL_PREVIEW_RECOVERY_REPORT.md     (Stage 1, 16:44:44)
implementation-planning/phase-1.5/screenshots/visual-qa/                (31 PNG files)
tests/button-geometry.test.ts
```

**Verified:** the three Stage 1 reports still carry their original modification times (`16:31:36`, `16:44:44`, `16:57:24`) and are untouched; the screenshots directory holds 31 files (27 Stage 1/Stage 2 captures plus the 4 `stage2-1-*.png` captures).

**Assessment:** `git` prints "LF will be replaced by CRLF" warnings for all six modified files. These are `core.autocrlf` normalisation notices from this Windows checkout, not whitespace errors — `git diff --check` is clean and the committed blobs stay LF.

**Verdict:** the working tree matches the expected starting state exactly. No material discrepancy; the review proceeds.

---

## 2. `AppShell` keyboard-handler source review

Reviewed in full: `src/components/app-shell.tsx` (139 lines) and `src/components/app-nav.tsx` (64 lines), plus `src/app/layout.tsx`, `src/components/ui/input.tsx`, and every page that mounts the shell.

### 2.1 Handler mechanics

**Verified** — the hook is registered as:

```ts
useEffect(() => {
  const main = ref.current;
  if (!main) return;
  function handleKeyDown(event: KeyboardEvent) { ... }
  window.addEventListener("keydown", handleKeyDown);
  return () => window.removeEventListener("keydown", handleKeyDown);
}, [ref]);
```

| Question | Finding |
| --- | --- |
| Correctly registered and cleaned up? | **Verified** — one `window` keydown listener added in the effect and removed in the matching cleanup. |
| Duplicate listeners after rerenders or remounts? | **Verified** — the dependency array is `[ref]`, and `mainRef` comes from `useRef`, whose object identity is stable for the component's lifetime. The effect therefore runs once per mount. A remount removes the previous listener before adding a new one. |
| Correct `<main>` element reference? | **Verified** — `useRef<HTMLElement>(null)` is attached to the single `<main>` in the shell; `<main>` is rendered unconditionally, so `ref.current` is populated before the effect runs. |
| Missing or detached ref handled safely? | **Verified / Assessment** — a null ref short-circuits the effect (`if (!main) return;`). The node is captured once at mount; if `<main>` were ever detached while the shell stayed mounted, `scrollTo` on a detached node is a no-op, so there is no crash. That stale-node case is unreachable in the current tree (one unconditional `<main>`, no keyed remount), so it is a latent sharp edge rather than a defect. The redundant `if (!main …)` inside the handler is dead code of no consequence. |
| `preventDefault()` only when standing down is wrong? | **Verified** — `preventDefault()` is the last statement, reached only after every guard has passed and `scrollTo` has been issued. |
| Ctrl / Alt / Meta preserved? | **Verified** — `event.altKey \|\| event.ctrlKey \|\| event.metaKey` returns before any scrolling. Live probe: `Ctrl+ArrowDown` → `defaultPrevented: false`, zero scroll delta. |
| `defaultPrevented` respected? | **Verified** — checked first among the guards, so a component or browser that already consumed the key wins. |
| Body / document-element focus? | **Verified** — the handler proceeds only when `document.activeElement` is `document.body` or `document.documentElement`; live probe confirmed `activeElement === BODY`. |
| Interactive-element focus? | **Verified** — any other active element causes an immediate return. Live (earlier session, carried as the mechanism being reviewed): typing into an input with the shell mounted produced `defaultPrevented: false` and preserved the typed value. |
| Exactly one handler in the app? | **Verified** — `grep` finds a single `addEventListener("keydown")` and a single `scrollTo(` in `src/`. No component-level `onKeyDown` exists that could double-handle keys. |

### 2.2 Key coverage and deltas

**Verified** — `SCROLL_KEYS` maps exactly seven keys, and no other key is touched:

| Key | Intent | Behaviour | Live delta measured at 360×800 |
| --- | --- | --- | --- |
| `ArrowDown` | line | `scrollTop + 40` | +40 |
| `ArrowUp` | line | `scrollTop − 40` | −40 (clamped at 0) |
| `PageDown` | page | `scrollTop + round(0.875 × clientHeight)` | +43.2 (clamped at max 43) |
| `PageUp` | page | `scrollTop − page` | −page |
| `Space` | page | `scrollTop + page` | +page |
| `Shift+Space` | page | `scrollTop − page` | page up |
| `Home` | start | `0` | 0 |
| `End` | end | `scrollHeight`, clamped by the platform to `scrollHeight − clientHeight` | 43.2 = max |

**Derived:** `preventDefault()` is called *after* `scrollTo`, and the browser's default scroll action happens only after `keydown` completes un-prevented, so `main` can never be scrolled twice for one keypress. This also protects against browsers that would otherwise fall back to scrolling the largest scrollable region on the page.

**Assessment:** 40 px per arrow key matches Chromium's own line step; 87.5 % per page key reproduces the customary one-eighth overlap. Neither is bit-identical to every engine (Firefox and Safari step differently), but the deviation is a few pixels per press and imperceptible in use.

**Verified:** at the top and bottom the handler cannot overshoot — `scrollTo` clamps, and `End` deliberately passes `scrollHeight` to rely on that clamp.

### 2.3 `document.activeElement` versus `event.target`

**Assessment:** the handler keys off `document.activeElement` and ignores `event.target`. In this application the two cannot diverge in a way that matters:

- there is no shadow DOM and no `<iframe>` that could retarget key events;
- a `keydown` is dispatched to the focused element (or to `body` when nothing is focused), so `target` is the same node the guard inspects;
- no component calls `stopPropagation()` on `keydown`, so `defaultPrevented`-style cooperation stays available to future code through `preventDefault` only.

Checking `activeElement` is also the *more* conservative of the two tests: it stands down whenever anything at all is focused, not merely when an editable control is focused. If a future component adds `stopPropagation` for its own keys, the shell silently stops receiving keys — a safe failure mode.

### 2.4 Defect F-1 — Shift-modified scroll keys are consumed (minor, real)

**Verified** — the modifier guard excludes `shiftKey` entirely, so `Shift+ArrowDown`, `Shift+ArrowUp`, `Shift+Home`, `Shift+End`, `Shift+PageDown` and `Shift+PageUp` reach the scroll branches. `shiftKey` is only consulted inside the `page` branch, to choose the direction.

This matters because `shiftKey` does not merely change scroll direction in a browser — it extends the text selection from the current selection anchor. `Shift+ArrowDown` and `Shift+End` are the ordinary keyboard gestures for extending a selection, and after a double-click on text `document.activeElement` is `BODY`, which is exactly the state the handler acts on.

A/B measurement in this review, same Chromium, same gesture (double-click text, then one real `Shift+ArrowDown`):

| Page | Handler present | Selection before → after | Scroll |
| --- | --- | --- | --- |
| `https://…vercel.app/login` (deployed build, no shell) | no | 7 chars ("Stockwise") → **42 chars** | 0 |
| `http://localhost:49982/dashboard` (current tree) | yes | 1 char → **1 char (unchanged)** | `<main>` 0 → **40 px** |

Synthetic dispatch against the current tree confirms the same decision path (`defaultPrevented` true, scroll applied) for `Shift+ArrowDown`, `Shift+End` and `Shift+Home`, while `Ctrl+ArrowDown` and the letter `a` are untouched:

```text
ArrowDown            prevented=true   delta=+40
ArrowDown + Shift    prevented=true   delta=+3.2  (clamped at max)
End + Shift          prevented=true   delta=0
Home + Shift         prevented=true   delta=-43.2
ArrowDown + Ctrl     prevented=false  delta=0
a                    prevented=false  delta=0
```

**Impact:** keyboard users can no longer extend a text selection with the Shift key on any of the five authenticated screens while nothing is focused. Nothing else is affected; mouse selection, `Ctrl+A`, `Ctrl+C` and `Ctrl+Shift+End` (excluded by the `ctrlKey` guard) all still work.

**Severity:** minor. It is a genuine behavioural regression introduced by Stage 2.1, but it does not affect any of the four approved corrections, does not block keyboard navigation, and has a one-line fix.

**Recommended correction (not applied — awaiting approval):** keep `Shift+Space` as page-up, which is native, and stand down for every other shift-modified key:

```ts
// Shift+Arrow/Home/End extend the text selection; only Shift+Space is a scroll key.
if (event.shiftKey && event.key !== " ") return;
```

placed immediately after the existing modifier guard. This is the minimal change and leaves all verified behaviour in §2.2 intact apart from restoring native selection extension.

### 2.5 Remaining handler trade-offs

- **F-2 — no `isComposing` guard (Assessment, minor).** An IME composition keydown while `body` is focused could theoretically be intercepted. In practice a composing session implies a focused editable, which the `activeElement` guard already excludes, so no reachable path exists today.
- **Prototype-key lookup (Assessment, not a defect).** `SCROLL_KEYS[event.key]` reads through the prototype chain (`"constructor"`, `"toString"`), but no real keyboard event carries such a `key`, and the `switch` would leave `top` undefined only for those. `Object.create(null)` would be defensive polish, not a fix.
- **No `preventDefault` when standing down (Verified).** When the shell cannot scroll (`main.scrollHeight <= main.clientHeight`) the handler returns without preventing the default, so a page that fits keeps 100 % native key behaviour.
- **Focus inside `<main>` (Assessment).** Because the handler stands down for *any* focused element, `PageDown` with a link focused relies on Chromium's native fallback to the page's scrollable region (measured at 43.2 px in the Stage 2.1 session). Other engines were not measured (`Unverified`).
- **After client-side navigation (Unverified this session).** Navigation mounts a fresh `<main>` at `scrollTop 0` and leaves focus on the nav link, where the handler stands down, so no jump is expected; the Stage 2.1 record measured 43.2 px after a nav, and it was not re-measured here.
- **Assistive technology, zoom, OS shortcuts (Assessment).** Only seven unmodified keys are read; browser zoom uses `Ctrl`/`Cmd`, which bail out. Screen-reader virtual cursors consume keys before the page sees them, so the handler is inert there.
- **No automated coverage of the hook (Verified gap).** The test environment is `node` with no DOM, so no test exercises `useDocumentScrollKeys`. Its behaviour rests on the live checks recorded here and in Stage 2.1.

---

## 3. Client/server boundary

**Verified** — `src/components/app-shell.tsx` begins with `"use client"` and exports a plain function component that receives `title`, `subtitle`, `action` and `children`.

| Question | Finding |
| --- | --- |
| Are server-rendered children still passed through? | **Verified** — all five pages that mount the shell (`dashboard`, `inventory`, `more`, `pos`, `reports`) are server components: each `page.tsx` starts with `import type { Metadata } from "next"` and none carries `"use client"`. Server components import the client shell and pass server-rendered children, which travel in the RSC payload and are not re-rendered on the client. `dashboard/page.tsx` does its own server-side data work and passes the result as children. |
| Unnecessary client fetching or duplicated rendering? | **Verified** — the shell performs no data fetching, holds no state, and renders no data of its own. `<AppNav>` was already a client component (`usePathname`) before Stage 2.1; the shell conversion does not add any new client-side data path. |
| Hydration warnings or unsafe browser-global access during render? | **Verified** — `window` and `document` appear only inside `useEffect` and the event handler, never in the render body. The running app's console shows only HMR and React DevTools informational messages, with no hydration warnings or errors. |
| Browser APIs confined to client mount / callbacks? | **Verified** — the effect body is the only place the DOM is touched, and it runs after mount. |
| Avoidable bundle or architectural complexity? | **Assessment** — the conversion adds one small module to the client boundary and one `useEffect`. It introduces no dependency, no context provider, and no extra render pass. The alternative (a separate client-only scroll wrapper) would not avoid the boundary either. Converting back to a server component would make the PageDown correction impossible, so no such recommendation is made. |

**Assessment — progressive-enhancement gap:** scrolling `<main>` from body focus now requires JavaScript. With JS disabled, wheel and touch scrolling still work because they are native, but keyboard page scrolling on an authenticated screen does not. This is inherent to the approved correction, was documented in `STAGE_2_1_ACCESSIBILITY_REPORT.md` §8, and is not a blocker.

---

## 4. Navigation focus-ring review

**Verified** — the only focus change in `src/components/app-nav.tsx` is one utility on the shared link class list plus an explanatory comment:

```ts
"flex h-[79px] flex-col items-center justify-center gap-1 focus-visible:outline-offset-[-2px]"
```

**Derived — scope:** the string is built once inside the `NAV_TABS.map` body, so all five tabs (Dashboard, Inventory, POS, Reports, More) receive it identically. No other file sets `outline-offset`; `globals.css` keeps the global `2px solid var(--color-brand)` ring with `outline-offset: 2px`. The utilities layer outranks the `@layer base` rule, so the nav override wins locally and nowhere else.

**Verified — measurements in this review** (`devicePixelRatio` 1.25, so a 2 px CSS outline reports as 1.6 px):

| Viewport | Tab | Box (l, r, t, b) | Computed outline | Ring bounds (inset 2 px) |
| --- | --- | --- | --- | --- |
| 360×800 | Dashboard | 0, 72, 721, 800 | `1.6px solid rgb(37,99,235)`, offset `-1.6px` | x 2→70, y 723→798 — inside the viewport |
| 360×800 | More | 288, 360, 721, 800 | same | x 290→358, y 723→798 — inside |
| 390×844 | Dashboard | 0.2, 78.2, 765, 844 | same | x 2.2→76.2, y 767→842 — inside |
| 390×844 | More | 312.2, 390.2, 765, 844 | same | x 314.2→388.2, y 767→842 — inside |

`:focus-visible` was genuinely matched (`element.matches(':focus-visible') === true` via `focus({focusVisible: true})`), not inferred from a scripted `.focus()`.

| Question | Finding |
| --- | --- |
| Negative offset on navigation links only? | **Verified** — one occurrence in `src/`, on the nav link class string. |
| Ring visible for all five tabs? | **Derived** — identical classes and geometry for all five; the two edge tabs (the worst cases) were measured at both viewports. |
| Thickness or contrast reduced? | **Verified / Derived** — width is still 2 px (`outlineWidth` 1.6 px at 1.25 dpr) and the colour is unchanged brand `rgb(37,99,235)`. Brand on white is 5.17:1, above the 3:1 that WCAG 2.2 SC 1.4.11 asks of a focus indicator. Only the offset moved. |
| Overlaps text or icons? | **Derived** — the tab is 79 px tall holding a 24 px icon, 4 px gap and 10 px label (~38 px), centred; the ring occupies only the outer 2–4 px, leaving ≥20 px clearance. Horizontally the icon and label are centred in a 72 px cell. |
| Clipping at 360 px or 390 px? | **Verified at both** — the ring's outermost edge sits 2 px inside the tab box on every side, and the box is flush with the column/viewport edge, so the ring is fully inside the viewport at both widths. This is the mechanism that removes the Stage 2.1 clipping. |
| Understandable at increased zoom? | **Unverified** — 200 % zoom, forced-colors mode and 400 % reflow were not exercised. |
| Keyboard order and Enter activation preserved? | **Verified** — the diff changes only the wrapper `<nav>` classes (sticky/mt-auto → `shrink-0`) and the link `className`; DOM order, `href`s, `key`, `aria-current` and the `next/link` element are untouched. |

### 4.1 Screenshot evidence — provenance caveat

**Verified** — all four files report the same PNG header size, **540×968**, and the same capture window:

```text
stage2-1-360-first-tab.png   540x968   17:42:51
stage2-1-360-last-tab.png    540x968   17:43:23
stage2-1-390-first-tab.png   540x968   17:44:30
stage2-1-390-last-tab.png    540x968   17:44:47
```

**Assessment — ambiguous:** the images are not 1:1 captures of 360×800 or 390×844, and the capture window is wider than the app column in both cases. The 390 pair does show a content box roughly 8.7 % wider than the 360 pair, which is consistent with 390 versus 360, but the absolute scale could not be reconciled with either viewport, so the images **corroborate** the geometry claims without independently proving them. The measurements in the table above were taken fresh in this review and are the primary evidence.

**Assessment — what the images do show:** in both pairs the inset ring is drawn as a complete rectangle around the edge tab — Dashboard at the left edge in the 360 capture, More at the right edge in the 390 capture — with all four segments present and none severed by the frame. Two capture artefacts must not be mistaken for product UI: the dark circular badge overlapping the Dashboard tab is the Next.js dev-only indicator, and the "Freebuff" pill at the top-left is the browser tool's own overlay. Neither exists in a production build (`Unverified` here, since no production build was run).

**Not claimed:** these two viewports do not establish WCAG conformance. Zoom, forced colors, other browsers, and the other three tabs were not visually inspected.

---

## 5. `SubmitButton` regression-test assessment

Reviewed: `src/components/ui/submit-button.tsx`, `src/components/ui/button.tsx`, `tests/button-geometry.test.ts`, `src/app/login/login-form.tsx`, `src/app/access-recovery/recovery-form.tsx`, `vitest.config.mts`.

**Verified — behaviour under test**

| Claim | Evidence |
| --- | --- |
| `SubmitButton` defaults to the auth height | `height = "auth"` in the destructured signature; default flows into `buttonClasses(variant, className, height)`. |
| Login uses `SubmitButton` | `login-form.tsx:50` — `<SubmitButton pendingLabel="Signing in…" className="w-full">Sign In</SubmitButton>`, no `height` override, so 52 px. |
| Access Recovery uses `SubmitButton` | `recovery-form.tsx:61` — `<SubmitButton pendingLabel="Sending…" className="w-full">Continue</SubmitButton>`, no `height` override, so 52 px. |
| Default `Button` stays 54 px | `buttonClasses(variant, extra, height = "default")` and `HEIGHTS.default = "min-h-[54px]"`. `Button` never passes a height. |
| Explicit override works | `HEIGHTS.auth = "min-h-[52px]"`, `HEIGHTS.default = "min-h-[54px]"`, selected by one parameter; the test renders `height="default"` and gets 54. |
| Test exercises the real component | It imports `SubmitButton` and `Button` from `src/` and renders them with `react-dom/server`'s `renderToStaticMarkup`; no class list is copied into the test. |
| No new dependency | `renderToStaticMarkup` ships with the already-installed `react-dom`; `vitest.config.mts` (`environment: "node"`, `include: tests/**/*.test.ts`) is tracked and unmodified, so no jsdom or testing-library was added. |
| Existing three class-level tests intact | All three are present, unweakened: auth 52 (and *not* 54), default 54 (and *not* 52), and the shared geometry/variant tokens loop. |
| Would the test fail if the default reverted to `"default"`? | **Derived** deterministically: the default branch would then emit `min-h-[54px]`, and the first rendered test asserts `toContain("min-h-[52px]")` plus `not.toContain("min-h-[54px]")`, so it fails. The Stage 2.1 session recorded exactly that failure (`Expected "min-h-[52px]"`, received `min-h-[54px]`, 1 failed / 6 passed) before the file was restored byte-identically. **That mutation run is documented, not re-executed here**, per the review's read-only constraint. |

**Verified — the cast:** `const Submit = SubmitButton as unknown as (props: SubmitProps) => ReactElement` is confined to `tests/button-geometry.test.ts`. It exists because `children: string` is a required prop and `createElement` therefore demands `children` inside the props object, which `react/no-children-prop` forbids.

**Assessment — what the cast costs:** inside this file, `SubmitButton`'s own prop types are no longer checked, so a future rename or type tightening in the component would not fail compilation here. The runtime assertions still catch it in the cases that matter (a renamed `children` would empty the label, and the third test asserts the rendered text `Sign In`), and the cast does not hide any repository-wide `tsc` or ESLint problem — both are clean. A cast-free alternative would need a `.tsx` test file, which the current `include` pattern would not pick up without a config change; that would be scope beyond this review.

**Assessment — what the tests prove and cannot prove**

- **Prove:** the class attribute that actually reaches the browser for `SubmitButton`'s default, an explicit `height="default"`, and `Button`'s default; that the control is a `type="submit"` element; that caller classes and the label survive.
- **Cannot prove:** that `min-h-[52px]` resolves to exactly 52 px in a browser (no layout engine, no computed style); that Tailwind actually emits those utilities; anything about the pending/disabled state, `aria-busy`, or the form action; and nothing at all about `AppShell`'s keyboard hook or the focus-ring rules.

---

## 6. Preservation of VQ-02, VQ-03, VQ-05, VQ-07

### VQ-02 — auth 52 px, default 54 px, error/unauthorized unchanged

**Verified (source):** `buttonClasses` defaults to `"min-h-[54px]"`; `SubmitButton` defaults to `"min-h-[52px]"`; both auth forms use `SubmitButton` with no override.
**Verified (live, this review):** the More screen's Sign Out renders at exactly 52 px (see VQ-03).
**Verified (source):** `src/app/error.tsx` and `src/app/unauthorized/page.tsx` use `<Button>`, which has no height parameter, so they remain 54 px — and both files are absent from `git diff --name-only`, so they are byte-identical to HEAD.
**Unverified this session:** login and access-recovery submit buttons were not re-measured live (the browser session is signed in, and reaching `/login` would require signing out). Stage 2.1 measured both at 52 px; the source path is unambiguous.

### VQ-03 — Sign Out at 52 px with the server action intact

**Verified (live):** on `/more`, the button reports `height 52`, `width 358`, `type="submit"`, `closest('form')` present, and classes `inline-flex min-h-[52px] w-full items-center justify-center rounded-xl border border-danger bg-surface px-4 text-base font-semibold text-danger transition-colors hover:bg-danger-soft`.
**Verified (source):** `more/page.tsx` still imports `signOut` from `@/app/login/actions` and passes it as the form's `action` (a server action, hence an empty `action` attribute in the DOM); wording `Sign Out`, danger border and text, `mt-6` placement, and the button remains the last block on the screen. The only change on that page is `min-h-14` → `min-h-[52px]`.
**Verified (live, protected content still present):** the account card ("AO Avery Owner · Owner · Active · owner@stockwise.test") and the Phase 2 notice ("Planned for Phase 2 … are not available yet. Nothing on this screen changes access.") are in the rendered DOM.

### VQ-05 — independent main scroll, 80 px nav band, reachable last content, no horizontal overflow

**Verified (live, this review, 360×800):**

| Measurement | Value |
| --- | --- |
| `<main>` scrollHeight / clientHeight | 763 / 720 — independently scrollable |
| `<main>` bottom | 720.2 |
| `<nav>` top / height | 720.2 / 79.8 (79 px links + 1 px top border = the 80 px band) |
| Last content bottom at end-of-scroll | 719.6 — above the nav top, so fully reachable |
| Document scrollable | no (`scrollHeight === clientHeight + nav`) |
| Horizontal overflow — document | 0 (`scrollWidth 360`, `clientWidth 360`) |
| Horizontal overflow — column | 0 (column `overflow: hidden`) |

**Derived:** the shell keeps `h-dvh` → `max-w-[390px]` column → `<main className="min-h-0 flex-1 overflow-y-auto">` → `<AppNav>` as a `shrink-0` sibling; `overflow-hidden` remains on the column and was not removed.

### VQ-07 — invalid fields red, valid fields brand, validation unchanged

**Verified (source):** `globals.css` adds `[aria-invalid="true"]:focus-visible { outline-color: var(--color-danger); }` after the base `:focus-visible` rule. Specificity `(0,2,0)` beats `(0,1,0)`, so the colour change applies regardless of order, and **only** `outline-color` is overridden — width and offset stay 2 px.
**Verified (source):** `src/components/ui/input.tsx` is unmodified (not in `git diff --name-only`); it still sets `aria-invalid={invalid ? true : undefined}` and `border-danger`, so validation markup and behaviour are untouched.
**Derived:** danger `#dc2626` on white is 4.83:1, still above 3:1 for a focus indicator.
**Unverified this session:** no invalid-field focus was re-measured live (that would require a deliberately failed sign-in). Stage 2.1 measured `rgb(220,38,38)` while invalid and `rgb(37,99,235)` once valid, at identical width and offset.

---

## 7. Complete combined-diff scope audit

**Verified — `git diff --stat`:** 6 files, +138 / −13, no deletions, no renames, nothing staged.

| File | Change | Required? |
| --- | --- | --- |
| `src/components/ui/button.tsx` | `HEIGHTS` map (`default` 54 / `auth` 52), `ButtonHeight` export, third `buttonClasses` parameter, updated comment | Stage 2 / VQ-02 |
| `src/components/ui/submit-button.tsx` | `height = "auth"` default, `ButtonHeight` prop, doc comment | Stage 2 / VQ-02 |
| `src/app/globals.css` | `[aria-invalid="true"]:focus-visible { outline-color }` | Stage 2 / VQ-07 |
| `src/app/more/page.tsx` | Sign Out `min-h-14` → `min-h-[52px]` | Stage 2 / VQ-03 |
| `src/components/app-nav.tsx` | `<nav>` `sticky bottom-0 mt-auto` → `shrink-0`; link gains `focus-visible:outline-offset-[-2px]` + comment | Stage 2 / VQ-05, Stage 2.1 |
| `src/components/app-shell.tsx` | `"use client"`, `useRef` on `<main>`, `useDocumentScrollKeys`, extended doc comment | Stage 2.1 |

**Verified — expected new test:** `tests/button-geometry.test.ts`, 7 tests in 2 describes (3 Stage 2 class-level + 4 rendered-markup).

**Verified — nothing unrelated was touched.** `git status --short` lists only the six files above; consequently there are no changes to:

- authentication or authorization logic (`src/app/login/actions.ts`, `src/lib/auth/**` — untouched);
- Supabase clients, configuration or credentials;
- database schema, RLS or `supabase/migrations/**`;
- environment files (none read, so no secret values were printed anywhere in this review);
- `package.json`, `package-lock.json` or any dependency/lockfile content;
- approved RDR, ERD, UML or Figma assets;
- deployment configuration (no `vercel.json`, build or config file is modified);
- `vitest.config.mts`, `tsconfig.json`, ESLint config or `next.config.*` (all tracked and unchanged).

**Verified — unexpected files:** none. The untracked set contains only the three Stage 2 family reports, the three Stage 1 reports, the Stage 1/Stage 2 screenshot directory, and the new test.

**Assessment:** the reports are substantive and complete in structure — `STAGE_2_VISUAL_CORRECTIONS_REPORT.md` (10 sections), `STAGE_2_GIT_DIFF_REVIEW_REPORT.md` (10 sections), `STAGE_2_1_ACCESSIBILITY_REPORT.md` (10 sections). Their content was not re-verified line by line; where this review measured independently, the numbers agree (nav ring inset, 40 px / 43.2 px key deltas, 52 px Sign Out, 719.6 vs 720.2 last-content clearance). The single exception is the four `stage2-1-*.png` captures, whose provenance is discussed in §4.1.

---

## 8. Test, typecheck, lint and diff-check results

All four checks were run in this review, in the working tree, with no installation, migration, deployment or file modification. `pipefail` was enabled and exit statuses captured explicitly.

| Check | Command | Result | Exit |
| --- | --- | --- | --- |
| Tests | `npm test` (`vitest run`, v5.1.2) | **3 files passed, 25/25 tests passed** — `roles.test.ts` 10, `routes.test.ts` 8, `button-geometry.test.ts` 7 | 0 |
| Types | `npm run typecheck` (`tsc --noEmit`) | no diagnostics | 0 |
| Lint | `npm run lint` (`eslint`) | no findings | 0 |
| Whitespace | `git diff --check` | no output | 0 |

No check required a fix, and none was attempted.

---

## 9. Verified defects, trade-offs and remaining limitations

### Defects

1. **F-1 — Shift-modified scroll keys are consumed (minor, real).** `Shift+ArrowUp/Down`, `Shift+Home`, `Shift+End`, `Shift+PageUp/Down` no longer extend the text selection on the five authenticated screens; they scroll `<main>` instead. Verified by A/B with real keypresses (§2.4). One-line fix recommended; no effect on the four approved corrections.

### Trade-offs (accepted, documented)

2. **F-2 — no `isComposing` guard** in the handler. Unreachable today because composition implies a focused editable, which the handler already ignores.
3. **The handler stands down for any focused element**, so `PageDown` with focus inside `<main>` depends on native behaviour. Correct in Chromium (43.2 px measured in Stage 2.1); other engines unverified.
4. **Deltas are approximations** — 40 px per line, 87.5 % per page. Close to native, not identical in every engine.
5. **Keyboard scrolling now requires JavaScript.** Wheel and touch remain native; the no-JS case loses body-focus key scrolling only.
6. **The test cast erases `SubmitButton` prop typing inside the test file.** Runtime assertions cover the behaviour that matters; `tsc` and ESLint remain clean repo-wide.
7. **Two sign-out sizes exist by design:** 52 px on `/more` (VQ-03, the Figma-measured screen) and 54 px on `/unauthorized` (VQ-02 explicitly keeps error/unauthorized controls unchanged). Intentional, not drift.

### Remaining limitations

8. **No automated coverage of the keyboard hook or the focus-ring rules.** With `environment: "node"` and no DOM library, VQ-05, the Stage 2.1 hook, and VQ-03/05/07 have no regression guard; only VQ-02's class wiring is covered.
9. **Screenshot provenance is weak** (§4.1): the four `stage2-1-*.png` files are 540×968 rather than 1:1 viewport captures, so they corroborate rather than prove the 360/390 geometry. The measurements in §4 are the primary evidence.
10. **Not verified anywhere in this review:** Safari/Firefox engines, iOS/Android touch and safe-area behaviour, screen readers, 200 %/400 % zoom, forced-colors mode, and a production build (so the Next dev indicator's absence and any bundle-size effect are assumptions).
11. **Only the Dashboard and More tabs were measured** for ring geometry; Inventory, POS and Reports share the identical class list and 79 px cell, but were not individually measured.

---

## 10. Exact proposed commit allowlist

**Nothing is staged by this review.** The proposal below is for approval only.

### Source and test allowlist (7 files — the complete Stage 2 + Stage 2.1 change)

```text
src/app/globals.css
src/app/more/page.tsx
src/components/app-nav.tsx
src/components/app-shell.tsx
src/components/ui/button.tsx
src/components/ui/submit-button.tsx
tests/button-geometry.test.ts
```

### Reports — listed separately, optional

```text
implementation-planning/phase-1.5/STAGE_2_VISUAL_CORRECTIONS_REPORT.md
implementation-planning/phase-1.5/STAGE_2_GIT_DIFF_REVIEW_REPORT.md
implementation-planning/phase-1.5/STAGE_2_1_ACCESSIBILITY_REPORT.md
implementation-planning/phase-1.5/FINAL_STAGE_2_SOURCE_REVIEW_REPORT.md   (this file)
```

### Explicitly excluded

```text
implementation-planning/phase-1.5/STOCKWISE_VISUAL_QA_REPORT.md                     (Stage 1)
implementation-planning/phase-1.5/VERCEL_GITHUB_CONNECTION_VERIFICATION_REPORT.md   (Stage 1)
implementation-planning/phase-1.5/VERCEL_PREVIEW_RECOVERY_REPORT.md                (Stage 1)
implementation-planning/phase-1.5/screenshots/visual-qa/                            (31 PNGs)
```

No other file is modified or untracked, so there is nothing else to exclude.

**Note for whoever commits:** `git diff --stat` reports +138 / −13 across the six modified files; the test is a new file. If F-1 is fixed first, `src/components/app-shell.tsx` changes by one line and the Stage 2.1 report's §3 should be updated to match — both are edits that require approval.

---

## 11. Final commit-readiness recommendation

# READY FOR COMMIT WITH MINOR CONCERNS

**Basis (all from the source review above, not from earlier reports):**

- **State is exactly as expected** — branch, HEAD `3b07734`, six modified files, nothing staged, Stage 1 artifacts untouched and untracked, no unexpected files, no schema/auth/env/dependency/deployment changes (§1, §7).
- **All four approved Stage 2 corrections are intact** and were re-measured live where it was cheap to do so: 52 px auth controls, 52 px Sign Out with its server action and wording, independent `<main>` scrolling in an 80 px nav band with the last row reachable and zero horizontal overflow, and an invalid-field focus rule that changes only the ring colour (§6).
- **The Stage 2.1 focus-ring correction is sound** — a 2 px inset ring, full strength and contrast, fully inside the viewport at both 360×800 and 390×844, applied to nav links only, with keyboard order and activation untouched (§4).
- **The `SubmitButton` tests are genuine component-level coverage** with no new dependency, and they would fail if the default reverted to 54 px (§5).
- **The keyboard handler is correctly scoped** — one listener, stable cleanup, no hijacking of editable fields, modifiers preserved, no double scrolling, safe at the scroll extremes (§2).
- **All four checks pass in the working tree** — 25/25 tests, clean typecheck, clean lint, clean `git diff --check` (§8).

**Why "with minor concerns" rather than "ready":** one real, isolated behavioural regression was found — F-1, where `Shift`-modified Arrow/Home/End keys scroll instead of extending a text selection, verified by an A/B of the same real keypress against a build without the handler (§2.4). It is a one-line fix and touches no other verified behaviour. Two lesser notes accompany it: no automated coverage of the keyboard hook, and screenshot evidence that corroborates but cannot independently prove the 360/390 geometry (§4.1, §9).

**Recommended course:** fix F-1 with the guard in §2.4 before committing, then update `STAGE_2_1_ACCESSIBILITY_REPORT.md` §3 to describe the shift guard. If the team prefers to keep this commit scoped to what was already approved and reviewed, F-1 is small enough to defer to a follow-up — but it should not be forgotten, because it is the only place where the new handler removes a native browser behaviour.

**All changes remain uncommitted and untouched. Awaiting explicit approval before any edit, stage, commit or push.**
