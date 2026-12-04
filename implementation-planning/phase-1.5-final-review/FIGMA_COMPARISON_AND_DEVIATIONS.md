# Figma Comparison and Deviations — Phase 1.5 Final Review

**Reference:** `design-reference/figma/screenshots/` (permanent exports) and
`design-reference/figma/metadata/`.
**Implementation evidence:** `implementation-planning/phase-1.5-final-review/screenshots/local-*.png`
and the earlier `implementation-planning/phase-1.5/screenshots/`.
**Method:** visual comparison plus DOM geometry measured at 390 × 844 (DPR 1).
No claim of pixel-perfect parity is made.

---

## 1. Confirmed matches

### A01 — Login (`a01-login.png`)

| Element | Reference | Implementation |
| --- | --- | --- |
| Title / subtitle | 28 px bold, 16 px secondary, centred | `text-[28px] font-bold`, `text-base`, centred |
| Field label | 14 px, secondary | `text-sm font-medium text-body` |
| Field box | 48 px, radius 12, 1 px border | measured **48 px**, `h-12 rounded-xl border` |
| Primary button | 54 px, radius 12, `#2563EB`, white 16 px semibold | measured **54 px**, same colours and radius |
| Failed state | both fields `#DC2626`, alert row with icon | same treatment, `aria-invalid`, `role="alert"` |
| Recovery link | 14 px semibold, brand, centred | same |

The reference frame shows the failed state; `local-login-390x844.png` is the
default state and `phase-1.5/screenshots/a01-login-error.png` the failed state.

### A02 — Access Recovery (`a02-access-recovery.png`)

Back chevron in a 44 px target, centred 24 px title, left-aligned 14 px subtitle,
48 px field with placeholder `name@example.com`, hint below the field, full-width
54 px `Continue`. All present; heading, hint text and field label match.

### D01 — Dashboard (`d01-dashboard.png`)

- Section order: Attention → Inventory (two cards) → Today's Sales → Quick Actions.
- 24 px bold title, 14 px subtitle, 18 px section headings.
- Cards: white surface, 1 px border, 12 px radius, 16 px padding, no shadow.
- Quick actions: 72 px tiles, filled primary for “New Sale”, outlined for the
  others, 16 px semibold labels with 24 px icons.
- Bottom navigation: five items, 79 px + 1 px top border (**80 px**), 24 px icons,
  10 px labels, active item in brand colour — matching the 764–844 band in the
  reference.

### Navigation (all authenticated screens)

Dashboard · Inventory · POS · Reports · More, same order and geometry for every
role, `aria-current="page"` on the active tab, nav width 390 px at a 390 viewport.

## 2. Intentional differences

| # | Screen | Difference | Why |
| --- | --- | --- | --- |
| 1 | All | Device status bar (9:41, signal, battery) is not rendered; content sits ~26 px higher than the reference | OS chrome, not application UI. A01/A02/D01 are drawn with a 44 px status bar |
| 2 | A01 | Label reads “Email address”; reference reads “Username or Email” | Authentication is Supabase email/password. Accepting a username needs a lookup table and policy change, which Phase 1.5 may not add. Errors say “Invalid email or password.” |
| 3 | D01 | Green “Sync Complete” chip replaced by a neutral role chip | No sync engine exists; a sync status would be fabricated |
| 4 | D01 | Metrics show `—` with “No stock data yet (Phase 2).” / “No transactions recorded yet” | No inventory or sales module exists; the reference figures (42, 5, ₱12,450, 8) are illustrative |
| 5 | D01 | “Low Stock” card carries a “Phase 2” pill instead of the amber warning pill | The warning pill implies a live low-stock calculation |
| 6 | D01 | “Low stock” title capitalisation follows the body text (“Low stock”) | Typographic consistency; no functional effect |
| 7 | D01 | Quick Actions are permission-filtered (3 / 3 / 1 / 2) | Role policy; a Cashier must not be offered Add Stock or Inventory Count |
| 8 | POS, Inventory, Reports | A labelled “Phase 2” card instead of the module screen | The modules are out of Phase 1.5 scope; the card prevents a working-but-dead screen |
| 9 | Restricted sections | “No access to …” card with role name and Back to Dashboard | **No such frame exists in the reference.** This is a proposed treatment built from the approved card, icon-tile and button styles |
| 10 | More | Account card (M07 pattern), “Planned for Phase 2” notice, working Sign Out | M01 lists modules that do not exist; they are not drawn as tappable entries |
| 11 | All authenticated | 390 px centred column with 1 px side borders at ≥ 640 px | No desktop frame was provided; stretching a mobile design would invent layout |
| 12 | All | No drop shadows; borders only | The design uses 1 px borders and flat surfaces |

## 3. Unresolved visual differences

1. **Vertical offset.** Reference content starts at ~70 CSS px including the
   status bar; the implementation starts at ~44 px. The 26 px difference is a
   consequence of difference 1 and cannot be closed without drawing OS chrome.
2. **Filtered quick actions leave an empty grid cell** for Cashier (one tile) and
   Inventory Staff (two tiles). The reference always shows three. Re-flowing the
   grid would change the approved component geometry; left as-is.
3. **10 px navigation labels** are below common accessibility guidance for text
   size, though contrast passes. Kept because they match the exported component.
4. **A01 title baseline differs by ~24 px** from the reference, consistent with
   the status-bar offset.
5. **Attention subtitle wording** (“No stock data yet (Phase 2).”) differs from
   the reference’s “5 products need attention” — deliberate, as the figure is not
   real.
6. **Icon stroke weights** are taken from the exported SVG vectors; the house
   glyph reads slightly lighter at 24 px than in the flattened reference image.
   This is an export/rendering difference, not a different icon.

## 4. Reference index

| Screen | Reference file | Implementation evidence |
| --- | --- | --- |
| A01 default | `design-reference/figma/screenshots/a01-login.png` | `local-login-390x844.png`, `local-login-1280x900.png` |
| A01 failed | same (reference is the error state) | `phase-1.5/screenshots/a01-login-error.png` |
| A02 | `design-reference/figma/screenshots/a02-access-recovery.png` | `local-access-recovery-390x844.png` |
| D01 | `design-reference/figma/screenshots/d01-dashboard.png` | `local-dashboard-manager-390x844.png`, `local-dashboard-owner-1280x900.png` |
| M01 / M07 pattern | `design-reference/figma/screenshots/m01-more.png` | `phase-1.5/screenshots/more-owner.png`, `more-cashier.png` |
| Restricted (proposed) | none | `local-reports-restricted-cashier-390x844.png`, `local-pos-restricted-inventory-staff-390x844.png` |
| Phase 2 placeholders | none | `local-reports-planned-manager-390x844.png`, `local-inventory-planned-390x844.png`, `local-reports-owner-1280x900.png` |

## 5. Conclusion

The approved screens (A01, A02, D01) follow the exported reference in structure,
type scale, colour, radii, field/button/quick-action/navigation geometry and icon
set. Every visible difference is either OS chrome or an intentional consequence
of the existing backend, permissions and Phase 2 scope; none of the differences
adds fabricated data or unapproved functionality.
