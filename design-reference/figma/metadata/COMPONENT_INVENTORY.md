# Component inventory

## First, an important finding

`get_local_components` returns **`{"components":[],"componentSets":[]}` on both
pages**. The design has **no Figma components or variants at all** — every
element is a detached plain frame. Repeated UI is duplicated per screen, so:

- There are no variant properties to read; state differences exist only as
  separate duplicated layers or separate frames.
- Repeated patterns are identified below **by layer name**, which is consistent
  across screens (`Nav Item / POS`, `Bottom Navigation`, `Status Bar`, …).
- When implementing, extract these patterns into real React components. Two
  instances of the same layer name in the file are the same pattern, not two
  designs.

There are also **no shared styles** (see `DESIGN_TOKENS.md`) and **no raster
assets**; icons are vector frames, exported to `../assets/icons/`.

---

## Navigation

### Bottom Navigation

| Property | Value |
| --- | --- |
| Layer names | `Bottom Navigation` › `Nav Items` › `Nav Item / {name}` |
| Instances | 19 screens |
| Size | 390 × 80 |
| Tab count | 5, identical set on every screen |

Tabs, in order: **Dashboard · Inventory · POS · Reports · More**. Each tab is made
of an icon frame (`Icon / Dashboard`, `Icon / Inventory`, `Icon / POS`,
`Icon / Reports`, `Icon / More`) over a `Nav Label` (Inter Medium 10).
The active tab is drawn in `sw/primary`; inactive are `sw/chevron`/`sw/text-muted`.
The bar is a bottom-pinned surface with a 1 px top border.

Which tabs appear is **not** role-dependent in the design: all 19 instances
contain the same five tabs. Role-based navigation is a requirements concern
(see `AUTHENTICATION_AND_RBAC.md` in the Phase 1 reports), not a visual one here.

### Status Bar and headers

| Pattern | Size | Occurrences |
| --- | --- | --- |
| `Status Bar` (time, signal, wifi, battery) | 358 × 18 | 29 |
| `Header` (screen title bar) | 358 × 29 / 36 / 51 / 58 / 68 | 27 across screens |
| `Top Chrome` (status bar + header, inventory forms) | 390 × 102 | 6 |
| `AI / Top Bar` (avatar, identity, role chip) | 390 × 72 | 9 |
| `Header Row` (back chevron + title + optional trailing action) | varies | 13 |

Screen titles are Inter Bold 24 in `sw/text`; the trailing action (if any) is a
small circular or bordered control aligned right.

---

## Buttons

| Kind | Geometry | Fill | Label |
| --- | --- | --- | --- |
| Primary | height 48, radius 12, full-width or flex-fill | `sw/primary` (#2563EB) | `Button Label` / `Action Label`, Inter Semi Bold 16, white |
| Secondary | height 48, radius 12 | `sw/surface` + 1 px `sw/border` | Inter Semi Bold 16, `sw/text` |
| Paired action row | two buttons, `itemSpacing: 12`, each `layoutGrow: 1` | primary + secondary | e.g. `Confirm Sale` + `Edit or Cancel`; `Edit Sale` + `Review Inventory` |
| Icon button (AI send) | 44 × 44, radius 12 | `sw/primary` | white arrow glyph |
| Text link | no container | none | Inter Medium/Semi Bold in `sw/primary` (e.g. "Forgot password?") |

`Bottom Action Bar` (390 × 80) holds the primary action on the six inventory
form screens, above a 1 px `Divider`.

## Cards and lists

| Pattern | Geometry | Notes |
| --- | --- | --- |
| Card | radius 12, `sw/surface`, 1 px `sw/border`, padding 14–16 | no shadow anywhere |
| List row | radius 0 with `Divider` (1 px) between rows, or radius 12 when standing alone | left identity, right value/chevron |
| Metric / summary row | `primaryAxisAlignItems: SPACE_BETWEEN` | label `sw/text-secondary` left, value `sw/text` right |
| Rank row | report-specific row with rank, product, value | R06 |
| Product row / Product count row / Item row | variants of the list row | I01, I06, P04, P05 |

## Chips, pills and status

| Pattern | Geometry | Notes |
| --- | --- | --- |
| Role chip / suggestion chip / status chip | radius 999, height 26–30, horizontal padding 10–12, fill `#F1F5F9` | label Inter Medium 10–12 |
| Status label inside cards | no container, Inter Semi Bold 12 | coloured by state: `sw/success`, `sw/warning`, `sw/error`, `sw/info` |
| Tinted status block | fill `#FEF3C7` (warning), `#F0FDF4` (success), `#EFF6FF` (info), `#FEF2F2` (error) | used for attention/warning banners |
| Global state chips | 79×32, 118×32, 123×32, 172×32 | offline / pending sync / synchronizing / attention |

## Inputs and forms

| Pattern | Geometry | Notes |
| --- | --- | --- |
| Text field | height 44, radius 12, fill `#F1F5F9` (search/AI input) or `sw/surface` + 1 px border (form fields) | padding-left 14, padding-right 12 |
| Field group | `Field / {name}` frames: label above control | label Inter Medium 14 `sw/text-secondary` |
| Invalid field | 1 px border in `sw/error` plus an inline error row with an alert icon | A01 |
| Inline error row | alert glyph + message, Inter Medium 14 `sw/error` | A01 |
| Conditional fields | `Conditional Fields` block that changes with movement type | I05 |
| Form scrolling | `Scrollable Form Viewport` between fixed `Top Chrome` and `Bottom Action Bar` | I03–I08 |

Field names present in the product forms: Product Name, Brand, Variant, Selling
Price, Cost, Initial Quantity (I03/I04); Product Selection, Type Row 1, Type Row
2, Quantity, Date, Conditional Fields (I05); Discrepancy Summary, Adjustment
Reason, Authorization Notice (I08).

## AI assistant blocks

| Layer | Composition |
| --- | --- |
| `AI / Top Bar` | `AI / Avatar` (40 × 40, radius 12, `sw/primary`, "AI"), `AI / Identity` (name + subtitle + "· AI"), `AI / Role Chip` (74 × 26, pill) |
| `AI / Conversation` | vertical stack, padding 16, `itemSpacing` 16 |
| `AI / Message — Greeting` | assistant card: name in `sw/primary`, body text |
| `AI / Row — User` + `AI / Bubble — User` | right-aligned bubble, `sw/primary` fill, radius 12, padding 10/14 |
| `AI / Result Card — Low Stock` | card with 3 `AI / Result Row` metric rows |
| `AI / Message — Review Card` / `Blocked Card` / `Result Card` | card with `AI / Field — {Product, Variant, Quantity, Payment method, Status}` rows (label left, value right) |
| `AI / Action Feedback` | compact card with icon + two lines |
| `AI / Typing` | three-dot indicator inside a card |
| `AI / Message — Restricted Access` | Cashier role state only |
| `AI / Result Actions` / `AI / Confirmation Actions` | paired primary/secondary buttons |
| `AI / Composer` | `AI / Suggestions` chip row, `AI / Input Row` (`AI / Input` + `AI / Send`) |

Message cards use padding 14, `itemSpacing` 8–10, radius 12, 1 px border.

## Icons

31 unique icons were exported to `../assets/icons/` as SVG. Measured rendered
sizes across the file: **24×24 (106 nodes)**, 20×20 (16), 16×16 (12), 12×12 (11),
14×14 (6), 9×9 (4), 18×18 (2), 22×22 (1). 24 px is the default size.

Exported set: chevron-left, search, minus, plus, success-check, check-small,
warning, warning-small, alert, alert-small, calendar, filter, package,
package-plus, receipt, checklist, sale-success, stock-received, count-completed,
dashboard, inventory, pos, reports, more, received, adjustment, damaged, missing,
status-icons, menu-icon, report-icon.

## Divider

`Divider` — 1 px, `sw/border`, spans the container width; 13 instances. It is
always a border on the parent frame (`strokeWeights`), never a separate coloured
rectangle.

---

## Patterns that are **not** in the design

For the avoidance of doubt, these do not appear anywhere in the exported frames
and must not be invented during implementation: toast/snackbar, modal dialog,
dropdown menu / popover, date-picker calendar, tab bar other than the bottom
navigation, table with sortable headers, loading skeleton, avatar photo, and any
desktop or tablet layout.
