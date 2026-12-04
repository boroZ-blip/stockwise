# Stockwise — Responsive Design Report

**Primary reference viewport:** 390 × 844 (every Figma screen)
**Also checked:** 1280 × 900 (no desktop design exists in the file)

---

## 1. Method

The application was run locally (`next dev`, `127.0.0.1:3000`) and captured with
headless Chrome through the DevTools Protocol using an explicit device metric:
`width 390, height 844, deviceScaleFactor 1`. The tool reported
`innerWidth 390`, `innerHeight 844`, `clientWidth 390` and
`clientHeight 844` during capture, so the PNGs are exactly 390 × 844 rather than
a scaled or cropped panel image.

Desktop captures used the same method at `1280 × 900`.

Measured on every page:

- `document.documentElement.scrollWidth` vs `clientWidth` (horizontal overflow)
- `scrollHeight` vs `clientHeight` (vertical overflow)
- rendered width of the application column
- the five navigation labels and the active tab

## 2. Mobile — 390 × 844 results

| Page | Role | scrollWidth / clientWidth | scrollHeight / clientHeight | Result |
| --- | --- | --- | --- | --- |
| `/login` (default) | anonymous | 390 / 390 | 844 / 844 | No overflow |
| `/login` (error state) | anonymous | 390 / 390 | 844 / 844 | No overflow |
| `/access-recovery` | anonymous | 390 / 390 | 844 / 844 | No overflow |
| `/dashboard` | Owner | 390 / 390 | 844 / 844 | All four sections and nav fit |
| `/dashboard` | Cashier | 390 / 390 | 844 / 844 | No overflow |
| `/dashboard` | Inventory Staff | 390 / 390 | 844 / 844 | No overflow |
| `/inventory` | Inventory Staff | 390 / 390 | 844 / 844 | No overflow |
| `/pos` (restricted) | Inventory Staff | 390 / 390 | 844 / 844 | No overflow |
| `/reports` (placeholder) | Owner | 390 / 390 | 844 / 844 | No overflow |
| `/reports` (restricted) | Cashier | 390 / 390 | 844 / 844 | No overflow |
| `/more` | Owner | 390 / 390 | 844 / 844 | No overflow |
| `/more` | Cashier | 390 / 390 | 844 / 844 | No overflow |

**Dashboard fit:** the first implementation overflowed and pushed Quick Actions
under the navigation. After the placeholder cards and section rhythm were
tightened, D01 now fits the 844 px viewport exactly, matching the reference,
with the third quick action ending at the navigation's top border.

**Horizontal overflow:** none on any page. `scrollWidth` never exceeds
`clientWidth`, so there is no sideways scrolling at the reference width.

**Vertical scrolling:** the dashboard and all implemented pages fit the reference
height. A future module with a long list is expected to scroll; the bottom
navigation is `sticky bottom-0`, so it stays available while content scrolls
behind it.

## 3. Desktop — 1280 × 900 results

| Page | Column width | scrollWidth / clientWidth | Result |
| --- | --- | --- | --- |
| `/login` | 390 px | 1280 / 1280 | Centred, no overflow |
| `/dashboard` | 388 px content (390 incl. 1 px side borders) | 1280 / 1280 | Centred, no overflow |
| `/reports` | 388 px content | 1280 / 1280 | Centred, no overflow |

Evidence:

- `screenshots/responsive-desktop-login.png`
- `screenshots/responsive-desktop-dashboard.png`
- `screenshots/responsive-desktop-reports.png`

## 4. Adaptation decisions

1. **The mobile composition is preserved, not stretched.** The application is a
   single 390 px column, centred on larger screens, on a `#F8FAFC` page
   background. A 1 px `#E2E8F0` rule appears on the left and right of the column
   at `sm` and above so the app edge is legible against the page.
2. **No desktop navigation was invented.** The Figma file contains no desktop or
   tablet layout. The five-tab bottom navigation stays inside the column and
   remains at the bottom of the viewport; no sidebar, top bar or multi-column
   dashboard was added.
3. **Content order, spacing, type and component geometry are unchanged** between
   mobile and desktop. Nothing is reflowed into columns.
4. **The column grows to the viewport height.** On a 900 px-tall desktop the
   navigation sits at the bottom of the column, so a taller viewport leaves more
   space between the last section and the navigation. This is a direct
   consequence of a mobile column on a taller screen, not a new layout.
5. **No desktop-specific data density.** Existing role permissions and empty
   states apply identically at every width.

## 5. Typography, spacing and touch targets

| Property | Mobile | Desktop |
| --- | --- | --- |
| Page inset | 16 px | 16 px |
| Screen title | 24 Bold | 24 Bold |
| Body text | 14–16 | 14–16 |
| Primary button | 54 px high | 54 px high |
| Input | 48 px high | 48 px high |
| Bottom tab | 78 × 79 px | 78 × 79 px |
| Quick action | 173 × 72 px | 173 × 72 px |

No text is scaled, clipped or truncated on the captured pages. The “Inventory
Count” label fits on one line after the tile padding was tuned to the reference
width.

## 6. Device chrome and vertical offset

The Figma frames include a 44 px operating-system status bar (time, signal,
Wi-Fi, battery). It is not part of the application UI and is not drawn in the
web app. As a result, content begins roughly 30 px higher than in the exported
frame at 390 × 844. Everything below that offset follows the reference rhythm
closely; the auth error-state button is within 11 px of the frame's position.

## 7. Known limitations

- No tablet viewport was captured; the design has no tablet layout and the same
  390 px column applies.
- Captures used `--hide-scrollbars`, matching mobile overlay scrollbars. At
  390 × 844 the pages do not overflow vertically, so no scrollbar would appear
  in a normal desktop browser either.
- Browser zoom / large-text modes were not tested. The layout uses fixed pixel
  heights for fields and buttons, so very large OS font settings should be
  reviewed when module content is added.
- The password reveal control in the password field is browser chrome, not an
  application control, and is outside the layout's styling.
