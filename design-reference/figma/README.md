# Stockwise — Figma design reference

This folder is the **authoritative visual reference** for the Stockwise UI. Every
screen in the product must be built to match the exports here, not the
provisional interface that exists in the Phase 1 application.

- **Figma file:** <https://www.figma.com/design/bPWfBP3fErPZswYZRyokMx/UI-UX?node-id=0-1>
- **File key:** `bPWfBP3fErPZswYZRyokMx` (file name `UI/UX`)
- **Exported:** 2026-12-04, through the Figwright MCP server (`@figwright/mcp` 0.8.1) and the Figwright Figma plugin running against the open desktop file
- **Frames exported:** 43 (29 application screens, 4 global-state chips, 10 AI/assistant frames)
- **Exact scale:** PNG at 2× (390 × 844 screens → 780 × 1688 px)

## What is here

```
design-reference/figma/
├── README.md                         ← this file
├── screenshots/                      ← one PNG per Figma frame, 2× scale
│   ├── a01-login.png
│   ├── d01-dashboard.png
│   ├── p01-pos-product-search.png
│   └── … 43 files
├── assets/
│   └── icons/                        ← 31 SVG icons exported from the file
│       ├── icon-dashboard.svg
│       └── …
└── metadata/
    ├── FIGMA_FRAME_INVENTORY.md      ← frame ↔ node ID ↔ screenshot map
    ├── DESIGN_TOKENS.md              ← measured colours, type, spacing, radii
    ├── COMPONENT_INVENTORY.md        ← recurring UI patterns and their geometry
    └── PROTOTYPE_FLOW.md             ← 179 prototype connections, screen by screen
```

## How to use this folder

**Before implementing or modifying any screen:**

1. Open the matching PNG in `screenshots/` and look at it. Do not work from memory
   or from the current application's markup.
2. Find the frame in `metadata/FIGMA_FRAME_INVENTORY.md` — it gives the Figma node
   ID, page, dimensions, the screenshot filename and the frame's component list.
3. Take colours, type, spacing, radii and borders from
   `metadata/DESIGN_TOKENS.md`. Use the token values, not values eyeballed from
   the picture.
4. Take structure and geometry (navigation, cards, rows, buttons, fields) from
   `metadata/COMPONENT_INVENTORY.md`.
5. Check `metadata/PROTOTYPE_FLOW.md` for where the screen's controls lead.
   Prototype links describe **navigation only** — they are not business rules.
6. Write the code so that the screenshot and the running screen agree: same
   order of sections, same labels, same emphasis, same empty/error states.

**When the design changes**, re-export rather than hand-editing this folder. The
export was produced with the Figwright MCP tools:

| Step | Tool | Notes |
| --- | --- | --- |
| List pages and frames | `get_pages`, `scan_nodes_by_types` (`FRAME`) | scope per page with `navigate_to_page` |
| Read layout, fills, type | `scan_nodes_by_types`, `get_node`, `scan_text_nodes` | |
| Read design tokens | `get_variable_defs`, `get_styles` | |
| Read prototype links | `get_reactions` per node | frames themselves carry none; the links sit on inner controls |
| Export PNG | `save_screenshots` with `scale: 2` | |
| Export SVG icons | `save_screenshots` with `format: SVG` | |

## Rules for coding agents

- **This folder wins.** If the running app and these screenshots disagree, the
  app is wrong.
- **Do not invent screens, states or interactions.** Only the 43 frames exported
  here are approved. Anything else (for example a settings screen for the AI
  assistant, or a prototype path from the AI screens) is not in the reference and
  must be raised with the product owner, not designed on the fly.
- **Do not redraw the icons by hand.** Use the SVGs in `assets/icons/`.
- **Placeholder content is labelled in the design.** Several frames state in
  their own copy that they are illustrative (the AI sale result and blocked
  states say "Illustrative" / "Prototype demonstration"). Do not present such
  content as live data in the application.
- **Mobile first, portrait only.** Every application screen is 390 × 844. There
  is no approved tablet or desktop layout.
- The screenshots are a snapshot. When a new frame is approved, it must be
  exported here before it is implemented.

## Known gaps in the reference

| Gap | Detail |
| --- | --- |
| No prototype links on the AI page | All 10 frames on page *Stockwise AI Experience — Phase 1 Additions* return zero reactions. Their navigation is **undocumented in the prototype**, so no flow is asserted for them in `PROTOTYPE_FLOW.md` |
| No Figma components | The file contains no `COMPONENT` or `COMPONENT_SET` nodes; every element is a plain frame. Repeated patterns are inventoried by layer name in `COMPONENT_INVENTORY.md` |
| No shared text/effect/grid styles | `get_styles` returns empty. Colour tokens exist as variables; typography is applied per text node and documented in `DESIGN_TOKENS.md` |
| No raster assets | Every frame uses solid fills and vector layers only — `save_image_fills` found no image fills, so there are no bitmaps, logos or photos to export |
| Not every state is drawn | The frames export the states that exist in the file. States not drawn (for example a loading skeleton for the reports list) are absent from the reference by definition |

## Relationship to the requirements

The screenshots show UI behaviour. Business rules — who may confirm a sale, what
blocks a transaction, how corrections are authorised — come from
`Stockwise_Requirements_Definition_Report.pdf`, the ERD and the RLS policies, not
from the prototype. Where the two differ, the requirements document decides.
