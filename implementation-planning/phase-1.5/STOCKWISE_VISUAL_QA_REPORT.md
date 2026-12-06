# STOCKWISE — Deployed Preview Visual QA & Figma Alignment Audit

**Audit date/time:** 2026-12-05, 16:56 (local system clock, UTC+08:00)
**Stage:** 1 — inspection only. No source, style, configuration, database or document changes were made.

---

## 1. Deployment baseline

| Item | Value |
|---|---|
| Preview URL | `https://stockwise-7t7xsm6rh-boro-z.vercel.app` |
| Deployment | `dpl_C95tvQfU6Uxp8xHEJDjoAdbd6Qfx` (target `preview`, state `READY`) |
| Vercel project / team | `stockwise` / `boro-z` (Hobby) |
| Repository | `boroZ-blip/stockwise` (private) |
| Baseline commit | `3b07734b775e47b09b2e74ca56c0d010652d84ca` |
| Supabase project | `tvrvduanettzwuqgttoo` |

No new deployment was created and the baseline was not altered.

---

## 2. Design references used

- `design-reference/figma/screenshots/a01-login.png` (A01, failed-sign-in state)
- `design-reference/figma/screenshots/a02-access-recovery.png` (A02)
- `design-reference/figma/screenshots/d01-dashboard.png` (D01)
- `design-reference/figma/screenshots/m01-more.png` (M01) and `m07-account-settings.png` (M07)
- `design-reference/figma/metadata/DESIGN_TOKENS.md`, `COMPONENT_INVENTORY.md`, `FIGMA_FRAME_INVENTORY.md`

Exports are 2× PNG (780 × 1688 for a 390 × 844 frame). Geometry below was measured from the PNG pixel data with `System.Drawing` band/column scans, not estimated by eye.

---

## 3. Browser and viewports tested

Single Chromium session (Freebuff Desktop browser, Chrome 156 engine), `devicePixelRatio = 1.25` from Windows display scaling, `visualViewport.scale = 1`.

| Viewport | Tested on |
|---|---|
| 390 × 844 (reference size) | Login (default/validation/error), Access Recovery, Dashboard (Owner, Cashier), Inventory (Owner, Cashier), POS (Owner, Cashier), Reports (Owner, Cashier restriction), More (Owner, Cashier) |
| 360 × 800 | Login, Dashboard, More |
| 1440 × 900 | Login, Dashboard |
| 1280 × 800 | Login, Dashboard |

---

## 4. Roles and screens tested

| Role | Screens | Session |
|---|---|---|
| Anonymous | `/login`, `/access-recovery`, `/dashboard` (gated), `/more` (gated) | — |
| Owner (`owner@stockwise.test`) | Dashboard, Inventory, POS, Reports, More | Real form sign-in |
| Cashier (`cashier@stockwise.test`) | Dashboard, Inventory, POS, Reports (restricted), More | Real form sign-in |

Credentials were entered through the deployed UI; the fixture password was pasted from the clipboard so it never appeared in this transcript or report. Both sessions were ended with the in-app **Sign Out** button and the clipboard was cleared afterwards.

---

## 5. Evidence (screenshots)

All in `implementation-planning/phase-1.5/screenshots/visual-qa/` (23 files):

`390-login-default.png`, `390-login-validation.png`, `390-login-error.png`, `390-access-recovery.png`, `390-access-recovery-validation.png`, `390-dashboard-owner.png`, `390-inventory-owner.png`, `390-pos-owner.png`, `390-reports-owner.png`, `390-more-owner.png`, `390-dashboard-cashier.png`, `390-inventory-cashier.png`, `390-pos-cashier.png`, `390-reports-cashier-restricted.png`, `390-more-cashier.png`, `360-login.png`, `360-dashboard-owner.png`, `360-dashboard-owner-scrolled.png`, `360-more-owner.png`, `1280-login.png`, `1280-dashboard-owner.png`, `1440-login.png`, `1440-dashboard-owner.png`.

Two overlays appear in the captures and are **not** application UI: the purple "Freebuff" pill (capture tool badge, top-left) and the floating black Vercel Toolbar control (Preview toolbar). Ignore both when comparing.

---

## 6. Figma comparison findings

### 6.1 Measurements (reference vs deployed)

| Element | Reference (measured from 2× PNG) | Deployed (measured in browser) | Verdict |
|---|---|---|---|
| Auth primary button height | **52 px** (A01 y 1112–1215; A02 same 52 px) | **54 px** | 2 px taller — Low |
| Auth field height | **48 px** outer (46 px fill + 1 px borders) | 48 px | Match |
| Auth field width @390 | 358 px | 358 px | Match |
| Auth field radius / border | 12 px / 1 px `#E2E8F0` | 12 px / 1 px `#E2E8F0` | Match |
| Quick-action tile height | **72 px** (D01 blue tile y 1216–1359; outlined tile 72 px) | 72 px | Match |
| Quick-action tile grid | 2 columns, 12 px gap, 173 px wide | 173 px, 12 px gap | Match |
| Last tile / nav relationship | outlined tile bottom 763.5 px, nav top border 764 px — flush | tile bottom 763 px, nav top 764 px | Match |
| Bottom navigation | 390 × 80, 1 px top border, 5 tabs | 390 × 80, 5 tabs | Match |
| Nav active/inactive colour | `#2563EB` / `#64748B` | `rgb(37,99,235)` / `rgb(100,116,139)` | Match |
| Sign Out button (M07) | **52 px** tall (border rows 1340–1443) | **56 px** (`min-h-14`) | 4 px taller — Low |
| A01 title position | glyph top ≈217 px | 208 px | 9 px higher (status bar omitted) |
| A02 header | 44 px back target + centred title | 44 × 44 back target, centred title | Match |

### 6.2 Documented content substitutions (accepted Phase 1.5 decisions)

| Reference | Deployed | Assessment |
|---|---|---|
| D01 "✓ Sync Complete" green chip | Neutral role chip ("Owner"/"Cashier") | Deliberate: no offline sync exists. Design difference, previously approved |
| D01 counts 42 / 5 / ₱12,450 / 8 transactions | Muted "—" and "No transactions recorded yet" | Deliberate honest placeholder; no module exists |
| D01 amber "Low Stock" pill | Neutral "Phase 2" chip | Deliberate |
| D01 three quick actions for every role | Permission-filtered subset (Owner 3, Cashier 1) | Deliberate consequence of the approved permission matrix |
| A01 "Username or Email", "Invalid username or password.", password retained | "Email address", "Invalid email or password.", password cleared | Deliberate: email-only auth backend; security choice |
| M07 account card | Same card plus an extra email line | Small addition — see VQ-04 |
| No access-denied screen in Figma | Card built from approved primitives | Proposed treatment, documented in `FIGMA_VS_IMPLEMENTATION_REVIEW.md` |

### 6.3 Structural difference — More screen (see VQ-01)

M01 draws six navigation rows (Users, Authorization, Transaction Corrections, Returns & Refunds, Audit Trail, Account / Settings), each ~82 px tall with a tinted icon tile and chevron. M07 adds Account Access, Change Password, Language and Deactivate Access rows above the red Sign Out.

The deployed `/more` shows the M07 account card, a single "Planned for Phase 2" notice, and the Sign Out button — none of the reference rows. This is the documented decision to avoid dead links, but it is the largest visual divergence from the reference and needs explicit owner confirmation.

---

## 7. Functional interaction results

| Interaction | Result |
|---|---|
| Login empty submit | Validation alert "Enter your email address and password.", both fields red, `aria-invalid="true"`, no navigation |
| Login wrong password | "Invalid email or password.", both fields red, email retained, password cleared, stays on `/login` |
| Owner sign-in via UI | Redirects to `/dashboard`, role chip "Owner" |
| Cashier sign-in via UI | Redirects to `/dashboard`, role chip "Cashier", only "New Sale" quick action |
| All five nav tabs (Owner) | Dashboard, Inventory, POS, Reports, More all load; active tab colour + `aria-current="page"` correct |
| Nav tabs (Cashier) | All five render; Reports keeps the tab highlighted and shows the restriction card |
| Dashboard "View" link | Navigates to `/inventory` |
| Restriction "Back to Dashboard" | Navigates to `/dashboard` |
| Sign Out (Owner and Cashier) | Server action posts, redirects to `/login`, session cookies cleared |
| Browser Back after sign-out | Lands on `/login?next=%2Fmore` — gated correctly |
| Deep link while signed out (`/dashboard`, `/more`) | Redirect to `/login`, `next` preserved |
| Access Recovery empty submit | "Enter the email address associated with your account.", red field, no request sent |
| Access Recovery real submit | **Not performed** — would send a recovery email |

No business records were created or modified; POS, Inventory and Reports have no writable module in this build.

---

## 8. Console and network findings

- **Console:** zero errors, warnings or hydration messages across all ~15 navigations (cleared and re-read repeatedly).
- **Network:** every document, stylesheet, script and font request returned 200/204/304. The only "FAILED" entries are `net::ERR_ABORTED` on speculative RSC prefetches the browser cancelled — expected Next.js behaviour, not defects.
- **Assets:** all icons are inline SVG (`currentColor`); the app loads no raster images, so there are no broken images. Inter woff2 loads and `document.fonts.check('16px Inter')` is `true`.
- **Third-party:** `vercel.live` feedback iframe loads (Preview toolbar only, absent in production when disabled). No Supabase requests from the browser — auth is server-side by design.
- **Layout shift:** no visible CLS; auth pages render server-side with stable geometry.

---

## 9. Defects and differences by severity

### Critical
None.

### High
None.

### Medium

**VQ-01 — More screen omits all M01/M07 navigation rows**
- Viewport: all (390 × 844, 360 × 800, 1440 × 900).
- Expected: six M01 rows + M07 Account/Application/Access rows.
- Actual: account card, one "Planned for Phase 2" notice, Sign Out.
- Evidence: `390-more-owner.png`, `360-more-owner.png` vs `design-reference/figma/screenshots/m01-more.png`, `m07-account-settings.png`.
- Classification: **design difference requiring user judgment** — documented as deliberate (no dead links), not a defect.
- Recommended: owner to confirm the placeholder is acceptable for review, or schedule the M01/M07 rows for Phase 2 with disabled styling.

### Low

**VQ-02 — Auth primary buttons are 54 px, reference is 52 px (and metadata says 48 px)**
- Evidence: pixel scan of `a01-login.png` (y 1112–1215 → 52 px) and `a02-access-recovery.png` (52 px); deployed `getBoundingClientRect().height = 54`.
- Classification: **design difference**; also a documentation inconsistency — `COMPONENT_INVENTORY.md` says 48, `FIGMA_VS_IMPLEMENTATION_REVIEW.md` says 54, pixels say 52.
- Recommended: owner picks the canonical value, then either adjust `buttonClasses`/`Input` or correct the token doc. No change made.

**VQ-03 — Sign Out button is 56 px, M07 measures 52 px**
- Evidence: M07 border rows 1340–1443 → 52 px; deployed 56 px (`min-h-14`).
- Classification: design difference (same family as VQ-02).

**VQ-04 — Account card shows an email line not present in M07**
- Evidence: `390-more-cashier.png` shows `cashier@stockwise.test` on a bordered row; M07 card shows avatar, name, role, Active only.
- Classification: design difference; useful but unapproved addition.
- Recommended: keep with owner approval, or move the email into a row that matches M07.

**VQ-05 — Short/narrow viewports: 42 px scroll and a label wrap**
- Viewport: 360 × 800 and 1280 × 800 (i.e. any 800 px-tall viewport).
- Expected: D01 fits one screen (it does at 390 × 844).
- Actual: `scrollHeight 842` vs `800`; the third quick action sits beneath the sticky nav until the page is scrolled 42 px. At 360 px "Inventory Count" wraps to two lines.
- Evidence: `360-dashboard-owner.png`, `360-dashboard-owner-scrolled.png`.
- Classification: **minor defect / UX** — nothing is permanently hidden, but the first view implies clipping.
- Recommended: add `padding-bottom` equal to the nav height on the scroll container (or `scroll-padding-bottom`), and consider a smaller tile label at < 375 px.

**VQ-06 — Login wording and password retention differ from A01** (documented)
- "Email address" vs "Username or Email"; "Invalid email or password." vs "Invalid username or password."; password cleared vs drawn retained.
- Classification: deliberate, previously approved deviations caused by email-only auth.

**VQ-07 — Focus ring overrides the red invalid border**
- After a failed submit the focused password field shows the 2 px brand outline on top of the red border; the reference shows red only.
- Classification: observation; the ring is an accessibility feature.
- Recommended: if exact parity matters, use a red `:focus-visible` outline while `aria-invalid="true"`.

### Informational (not defects)

- **VQ-08 — 0.8 px computed borders.** `devicePixelRatio = 1.25` makes Chrome snap 1 px borders to one device pixel (0.8 CSS px). Captures show the intended hairline. Environment artifact only.
- **VQ-09 — Desktop is a centred 390 px column** with a 1 px rule on each side and generous empty space; no desktop design exists in the reference. Verified at 1440 × 900 (`x = 525`) and 1280 × 800 (`x = 437`), zero horizontal overflow.
- **VQ-10 — Omitting the 44 px device status bar** places content 9–35 px higher than the frame on every screen. Unavoidable for a web app.
- **VQ-11 — Restriction card** is not in the reference; it uses approved primitives and reads clearly for Cashier on Reports.
- **VQ-12 — Icon paint** is bound to `currentColor` so one vector serves active/inactive; geometry and stroke widths match the exports.

---

## 10. Recommended corrections (not implemented)

Ordered by value, all awaiting approval:

1. **VQ-05 (small, safe):** reserve nav height at the bottom of scrollable screens so the last row never sits under the sticky bar at 800 px-tall viewports.
2. **VQ-02/VQ-03 (decision first):** settle the canonical button height (48 / 52 / 54) in one place, then align code *or* docs — do not change code while the sources disagree.
3. **VQ-01 (product decision):** approve the More placeholder or schedule M01/M07 rows.
4. **VQ-04:** approve or remove the email line in the account card.
5. **VQ-07:** optional red focus ring for invalid fields.

---

## 11. Tests that could not be completed

| Test | Reason |
|---|---|
| Password-recovery end-to-end | Submitting would send a real email; only empty-field validation was exercised |
| Manager and Inventory Staff visual states | This stage scoped Owner and Cashier; role variants were verified in the earlier local run, not re-run here |
| Screen-reader / keyboard-only traversal | Out of scope for this stage (no assistive tech available); focus ring and `aria-current` were spot-checked |
| 200 % zoom / large-text mode | Not tested |
| Tablet widths (~768 px) | No tablet layout exists in the reference; only the four requested viewports were measured |
| Safari / Firefox | Chromium only |
| Lighthouse / axe audit | Not requested |
| Loading skeletons | None exist in the design or the app |

---

## 12. Overall assessment

**Visually ready for design review.** No Critical or High defects, no console or network errors, and no broken assets. Geometry on the reference-critical screens is close: auth fields (48 px), field width (358 px), quick-action tiles (72 px) and the 80 px five-tab navigation all match the measured Figma frames exactly, and the outlined tile sits flush with the nav as drawn.

Remaining gaps are small and mostly decisions rather than bugs: a 2–4 px button-height question that also exposes a contradiction between the token document, the earlier review note and the pixels; a 42 px scroll at 800 px-tall viewports; and the deliberate but conspicuous replacement of the M01/M07 rows on More. Nothing here blocks Preview review; VQ-01 and the button-height source-of-truth should be settled before any visual polish work begins.

---

**Non-actions:** no code, style, component, config, database or document changes; no commit or push; no new deployment; no business data written; no account or auth changes; no Figma assets touched; temporary measurement scripts deleted; the screenshot folder and this report are left uncommitted.
