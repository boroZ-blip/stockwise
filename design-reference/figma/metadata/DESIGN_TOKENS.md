# Design tokens

All values below were **read from the Figma file**, not copied from the current
application or estimated by eye. Sources:

| Source | Tool | Result |
| --- | --- | --- |
| Colour variables | `get_variable_defs` | 1 collection `Stockwise Colors`, 13 `COLOR` variables, 1 mode |
| Shared styles | `get_styles` | **none** — no paint, text, effect or grid styles exist in the file |
| Typography | `scan_text_nodes` on both pages | 1,049 text nodes | 
| Geometry, fills, strokes, radii, padding | `scan_nodes_by_types` on both pages | 1,469 frames |

Anything not measurable this way is marked **unavailable** rather than guessed.

## 1. Colour

### 1.1 Variables — collection `Stockwise Colors`

Mode 1 only (no dark mode, no second theme). These are the canonical tokens.

| Token | Value | Variable ID | Observed usage |
| --- | --- | --- | --- |
| `sw/background` | `#F8FAFC` | `VariableID:20:99` | App and scroll backgrounds |
| `sw/surface` | `#FFFFFF` | `VariableID:20:100` | Cards, top bars, composers |
| `sw/border` | `#E2E8F0` | `VariableID:20:101` | 1 px card borders and dividers |
| `sw/primary` | `#2563EB` | `VariableID:20:102` | Primary buttons, active nav, avatars, user bubbles, links |
| `sw/primary-dark` | `#1D4ED8` | `VariableID:20:103` | Pressed/darker primary |
| `sw/text` | `#0F172A` | `VariableID:20:104` | Titles and primary text |
| `sw/text-secondary` | `#475569` | `VariableID:20:105` | Secondary text, labels |
| `sw/text-muted` | `#64748B` | `VariableID:20:106` | Muted/meta text |
| `sw/chevron` | `#94A3B8` | `VariableID:20:107` | Disclosure chevrons, inactive icons |
| `sw/success` | `#16A34A` | `VariableID:20:108` | Success text/icons |
| `sw/warning` | `#D97706` | `VariableID:20:109` | Warning text/icons, prototype disclaimers |
| `sw/error` | `#DC2626` | `VariableID:20:110` | Error text, invalid field borders, blocked status |
| `sw/info` | `#0284C7` | `VariableID:20:111` | Informational text/icons |

### 1.2 Literal fills found on frames (not variables)

These raw values appear on solid fills alongside the variables. They are the
soft tint backgrounds behind status chips and cards; they are **not** tokens in
the file, so a developer must map them deliberately.

| Value | Occurrences | Where |
| --- | --- | --- |
| `#FFFFFF` | 900 | surfaces (matches `sw/surface`) |
| `#F8FAFC` | 353 | app background (matches `sw/background`) |
| `#E2E8F0` | 177 | borders (matches `sw/border`) |
| `#2563EB` | 57 | primary (matches `sw/primary`) |
| `#F1F5F9` | 37 | **neutral chip / input background** (slate-100) |
| `#FEF3C7` | 17 | **warning tint** (amber-100) |
| `#F0FDF4` | 11 | **success tint** (green-50) |
| `#EFF6FF` | 9 | **info tint** (blue-50) |
| `#E0F2FE` | 3 | info tint (sky-100) |
| `#FEF2F2`, `#FECACA` | 1 each | error tint / error border tint |
| `#DCFCE7`, `#FDE68A`, `#BAE6FD`, `#ECEFFE` | 1–2 each | accent tints on pills |

Text colours are applied through `sw/text*`; the colour of text nodes could not be
enumerated per node (`get_styles` is empty and text fills are bound rather than
literal), so per-element text colour is **unavailable** as a numeric list. Read it
from the screenshots and the token names above.

## 2. Typography

Single family: **Inter**. No other family appears anywhere in the file.

| Role (layer names in the file) | Font | Size | Weight | Count |
| --- | --- | --- | --- | --- |
| Screen titles (`POS Title`, `Sale Cart Title`, `Inventory Title`, `Payment Title`, …) | Inter | 24 | Bold | 33 at 24 Bold (plus 9 at 28 Bold for the largest headers) |
| Card / section titles (`Card Title`, `Title`) | Inter | 16–18 | Semi Bold | 146 at 16 Semi Bold, 56 at 18 Semi Bold |
| Body / list primary | Inter | 14–16 | Regular | 119 at 14 Regular, 27 at 16 Regular |
| Body secondary / descriptions | Inter | 12–13 | Regular | 122 at 12 Regular, 41 at 13 Regular |
| Field labels (`Label`) | Inter | 14 | Medium | 27 |
| Buttons (`Button Label`, `Action Label`) | Inter | 16 | Semi Bold | 19 + 6 |
| Status pills (`Status Label`) | Inter | 12 | Semi Bold | 18 |
| Chips / small labels (`Pill Label`, `Sync Label`) | Inter | 10–12 | Medium | 100 at 10 Medium, 37 at 12 Medium |
| Bottom navigation (`Nav Label`) | Inter | 10 | Medium | 94 |
| Smallest meta text | Inter | 10–11 | Medium / Regular | 100 + 18 |
| Largest display text | Inter | 28 | Bold | 9 |

Full measured distribution (size / weight → node count):

```
16 SemiBold 146 | 12 Regular 122 | 14 Regular 119 | 10 Medium 100 | 18 SemiBold 56
15 SemiBold 44 | 13 Regular 41 | 12 Medium 37 | 14 Medium 37 | 14 SemiBold 36
24 Bold 33 | 13 Medium 30 | 16 Regular 27 | 12 SemiBold 21 | 11 Regular 18
14 Bold 16 | 13 SemiBold 11 | 28 Bold 9 | 11 Medium 9 | 11 SemiBold 9
16 Medium 4 | 20 Bold 1 | 10 SemiBold 1 | 20 Regular 1
```

Line height: **auto** on every measured text node except three (19 px on 13 px
text, 16 px on 11 px, 17 px on 12 px). Letter spacing: **0** on every measured
node. Text alignment and case are set per node and follow the screenshots.

## 3. Corner radius

Measured across all 1,469 frames:

| Radius | Count | Applied to |
| --- | --- | --- |
| `0` | 1,205 | full-bleed sections, screens, list rows with dividers |
| `12` | 168 | **cards, inputs, primary/secondary buttons, avatars, bubbles** |
| `10` | 44 | small tiles and inner surfaces |
| `999` | 43 | **pills** — role chip, suggestion chips, status chips |
| `8` | 4 | small icon tiles (e.g. `AI Ref / Icon`) |
| `20`, `24` | 4, 1 | special containers |

## 4. Spacing and layout

Padding sets by frequency (`left/top/right/bottom`):

| Padding | Count | Meaning |
| --- | --- | --- |
| `0` | 566 | unstyled containers |
| `16/16/16/16` | 37 | **page inset and card padding** |
| `12/0/12/0` | 27 | horizontal-only row padding |
| `16/0/16/0` | 23 | horizontal-only section padding |
| `16/12/16/12` | 23 | bars and composer |
| `14/14/14/14` | 18 | compact cards (e.g. AI message cards) |

Item spacing values observed inside auto-layout frames: `2, 8, 10, 12, 16` —
2 px between a title and its subtitle, 8 px inside chips/suggestion rows, 10 px
between card fields, 12 px between bar controls, **16 px between page sections**.

Standard frame heights:

| Element | Size | Count |
| --- | --- | --- |
| Screen | 390 × 844 | 39 |
| `Bottom Navigation` | 390 × 80 | 19 |
| `Bottom Action Bar` | 390 × 80 | 6 |
| `Top Chrome` (status bar + header) | 390 × 102 | 6 |
| `AI / Top Bar` | 390 × 72 | 9 |
| `Status Bar` | 358 × 18 | 29 |
| Primary button | height 48, radius 12 | — |
| Input / field | height 44, radius 12 | — |
| AI send button | 44 × 44, radius 12 | — |

## 5. Borders and shadows

- **Borders:** 1 px, `strokeAlign: INSIDE`, colour `sw/border` (`#E2E8F0`). Used
  on cards, inputs, secondary buttons and as a single-edge divider under top bars
  (`strokeWeights: bottom 1`) and above composers (`strokeWeights: top 1`).
- **Shadows:** **none.** `get_styles` reports zero effect styles, and no node in
  the export shows a shadow. Depth is expressed by the 1 px border on a white
  surface over `sw/background`.
- **Gradients / images:** none. Every paint in the file is `SOLID`;
  `save_image_fills` found no image fills on any frame.

## 6. Values that could not be retrieved

| Item | Status |
| --- | --- |
| Shared text styles | none exist in the file (typography is per-node) |
| Shared paint styles | none exist — colour is expressed as variables |
| Effect / grid styles | none exist |
| Dark mode / second theme | not defined (single mode `Mode 1`) |
| Per-node text colour list | unavailable — text fills are bound, not literal |
| Per-node line-height when set to auto | not a fixed value; rendered from the font |
| Icon size scale | icon frames are mixed sizes (see `COMPONENT_INVENTORY.md`); no numeric scale is declared in the file |
