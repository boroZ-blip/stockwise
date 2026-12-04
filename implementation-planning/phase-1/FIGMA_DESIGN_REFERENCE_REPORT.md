# Stockwise — Figma Design Reference Report

**Task:** inspect the approved Stockwise UI/UX design through the configured Figma
MCP connection and create a permanent design-reference folder in the repository.
**Scope:** inspection and export only. No application, database, deployment or
Figma content was changed.
**Date:** 2026-12-04

---

## 1. MCP servers detected

| Server | Device | Tools | State during this task |
| --- | --- | --- | --- |
| `figma-mcp-bridge` | Ian | 63 | Reachable, but **no plugin attached** to the open file |
| `figwright` (declared in `.mcp.json`) | Ian | 147 | Package resolves (`@figwright/mcp` 0.8.1); the host had **not started** it, so its tools were not exposed to this session until started manually (see §3) |
| `canva` | Ian | 33 | Present, unrelated to this task |

There is **no `figma-prototype-mcp` server**. The prototype-specific tools live
inside `figma-mcp-bridge` (`figma_get_prototype_connections`,
`figma_create_prototype_connection`, …) and inside `figwright`
(`get_reactions`, `update_flows`).

`figma-mcp-bridge` tool catalogue (verified by search, not assumed): file reads
(`figma_get_file_data`, `figma_get_design_context`, `figma_get_node` equivalents
via `figma_execute`), tokens (`figma_get_variables`, `figma_get_styles`),
components (`figma_get_component`, `figma_enumerate_published_components`),
capture/export (`figma_capture_screenshot`, `figma_export_nodes`,
`figma_get_component_image`), prototype (`figma_get_prototype_connections`,
`figma_set_flow_starting_point`, `figma_set_scroll_behavior`), REST fallback
(`figma_rest_api`, `figma_set_rest_token`), and write tools
(`figma_execute`, `figma_clone_screen_to_device`, style/variable mutation).

`figwright` tool catalogue: 147 tools covering reads (`get_pages`, `get_document`,
`get_node`, `get_selection`, `search_nodes`, `scan_nodes_by_types`,
`scan_text_nodes`, `get_styles`, `get_variable_defs`, `get_local_components`,
`get_component_api`, `get_fonts`, `get_reactions`, `get_annotations`), exports
(`save_screenshots`, `get_screenshot`, `save_image_fills`, `export_pdf`,
`export_video`), and write tools (`create_frame`, `set_auto_layout`,
`bind_variable_to_paint`, `create_paint_style`, `set_reactions`, …).

## 2. Connection test results

| Test | Result |
| --- | --- |
| `figma_list_connected_files` (bridge) | `{"connectedFiles":[],"totalConnections":0}` — "No plugins connected" |
| `figma_get_file_data` (bridge, target file) | **Error:** `No plugin connected for fileKey "bPWfBP3fErPZswYZRyokMx"` |
| `figma_rest_api` `/v1/me` (bridge) | **Error:** `No Figma REST API token set` |
| `figwright` `initialize` + `tools/list` | ✅ 147 tools, `serverInfo.figwright 0.8.1` |
| `figwright` `ping` before a relay existed | `"connectedCount": 0, "plugin": null` — plugin had nothing to attach to |
| `figwright` `ping` after the relay was started | ✅ `"hop": "e2e"`, `"editorType": "figma"`, current page `0:1` |
| `figwright` `get_metadata` | ✅ `fileName: "UI/UX"` — correct document |

**Exact failure and fix.** The Figwright plugin was running in Figma, but the
Figwright MCP server — the process that hosts the local WebSocket relay on
`127.0.0.1:3055` — was not running on this computer, so the plugin had no relay to
connect to. No MCP configuration was changed: the server was started with the
command already declared in `.mcp.json`
(`npx -y @figwright/mcp@latest`), it became leader on port 3055, and the already
open plugin attached immediately. The separate `figma-mcp-bridge` server remained
unconfigured and untouched; its plugin ("F-MCP ATezer Bridge") is simply not the
one that is installed in Figma here, and its REST fallback has no token, so it
could not be used.

**Consequence for future sessions:** the Figwright MCP server must be running (and
the Figwright plugin open in Figma) before these reads work. Merely having the
plugin switched on inside Figma is not enough.

## 3. Capability matrix (verified against the real tool catalog)

| Required capability | Supported? | Tools actually used |
| --- | --- | --- |
| Read document and page structure | ✅ | `get_metadata`, `get_pages`, `get_document`, `navigate_to_page` |
| List frames, names and IDs | ✅ | `scan_nodes_by_types` (`FRAME`), `search_nodes` |
| Node properties: dimensions, layout, fills, typography, hierarchy | ✅ | `scan_nodes_by_types` (geometry/layout/fills/strokes/radius/padding), `scan_text_nodes` (per-run fonts), `get_node`, `get_fonts` |
| Variables, styles, reusable components | ✅ (tools work; file mostly has none) | `get_variable_defs` → 13 colour variables; `get_styles` → **empty**; `get_local_components` → **empty** |
| Capture / export frame screenshots | ✅ | `save_screenshots` (PNG/JPG/SVG to disk, `scale: 2`), `get_screenshot`, `save_image_fills` |
| Prototype connections, triggers, destinations | ✅ | `get_reactions` per node; flows from `get_pages` |

Two limitations are properties of **this design file**, not of the MCP setup: it
contains no Figma components/component sets and no shared styles, and its
prototype reactions live on inner controls rather than on screen frames (so a
frame-level `get_reactions` call returns an empty list while its children return
theirs).

## 4. Figma file accessibility

| Item | Value |
| --- | --- |
| File name | `UI/UX` |
| File key | `bPWfBP3fErPZswYZRyokMx` |
| URL | <https://www.figma.com/design/bPWfBP3fErPZswYZRyokMx/UI-UX?node-id=0-1> |
| Editor | `figma`, mode `default`, colour profile SRGB |
| Pages | 2 |
| Prototype flows | 4 — POS — Sale Flow (`8:2`), Inventory Flow (`11:777`), Reports Flow (`20:533`), Auth Flow (`30:764`) |

Both pages were inspected. Page 2 was **not** assumed to be a copy of page 1 —
it contains a different, later set of frames (the AI assistant work) and no
prototype links whatsoever.

## 5. Pages and frames inspected

| Page | ID | Top-level frames | Screens |
| --- | --- | --- | --- |
| Page 1 | `0:1` | 33 | 29 application screens + 4 global-state chips |
| Stockwise AI Experience — Phase 1 Additions | `103:3` | 10 | 9 assistant frames + 1 reference fragment |

**Totals:** 43 frames exported, 1,469 frame nodes scanned for structure, 1,049
text nodes scanned for typography, **1,520 nodes swept for prototype reactions**.

Screens found (actual frame names, not invented):

- **Auth:** A01 — Login, A02 — Access Recovery
- **Dashboard:** D01 — Dashboard
- **POS:** P01 — POS / Product Search, P02 — Sale Cart, P03 — Payment,
  P04 — Sale Confirmation, P05 — Digital Receipt
- **Inventory:** I01 — Inventory List, I02 — Product Details, I03 — Add Product,
  I04 — Edit Product, I05 — Stock Movement, I06 — Inventory Count,
  I07 — Count Details, I08 — Inventory Adjustment
- **Reports:** R01 — Reports Overview, R02 — Low Stock Report,
  R03 — Current Inventory Report, R04 — Daily Sales Report,
  R05 — Stock Movement History, R06 — Top-Selling Products
- **Management:** M01 — More, M02 — Users, M03 — Authorization,
  M04 — Transaction Corrections, M05 — Returns & Refunds, M06 — Audit Trail,
  M07 — Account & Settings
- **Global states:** Offline, Pending Sync, Synchronizing, Sync Attention Required
- **AI assistant:** Main Chat, Cashier / Inventory Staff / Owner / Store Manager
  role states, Settings entry (reference), Sale Request Review, Sale Confirmation,
  Sale Result (Illustrative), Sale Blocked (Insufficient Stock)

Every application screen is **390 × 844** (portrait mobile). There is no tablet,
desktop or landscape design in the file.

## 6. Screenshots exported

**43 PNG files at 2× scale** (390 × 844 → 780 × 1688; the 390 × 266 reference
fragment → 780 × 532; the four state chips at 158–344 × 64). No screen is
cropped, rescaled with a different aspect ratio, or combined with another.

Sampling of the mapping (full table in
`design-reference/figma/metadata/FIGMA_FRAME_INVENTORY.md`):

| Frame | Node ID | File |
| --- | --- | --- |
| A01 — Login | `30:764` | `screenshots/a01-login.png` |
| D01 — Dashboard | `8:2` | `screenshots/d01-dashboard.png` |
| P01 — POS / Product Search | `10:173` | `screenshots/p01-pos-product-search.png` |
| I01 — Inventory List | `11:777` | `screenshots/i01-inventory-list.png` |
| R01 — Reports Overview | `20:533` | `screenshots/r01-reports-overview.png` |
| M06 — Audit Trail | `30:548` | `screenshots/m06-audit-trail.png` |
| AI Assistant — Main Chat | `103:4` | `screenshots/ai-assistant-main-chat.png` |
| AI Action — Sale Blocked (Insufficient Stock) | `116:413` | `screenshots/ai-action-sale-blocked-insufficient-stock.png` |

Two exports were opened and inspected visually (A01 — Login, AI Action — Sale
Blocked): both render the complete frame, including status bar, body content and
bottom navigation/composer, with legible text.

## 7. Assets exported

**31 SVG icons** in `design-reference/figma/assets/icons/`, exported from the
actual icon frames (`save_screenshots` with `format: SVG`), for example
`icon-dashboard.svg`, `icon-inventory.svg`, `icon-pos.svg`, `icon-reports.svg`,
`icon-more.svg`, `icon-search.svg`, `icon-plus.svg`, `icon-minus.svg`,
`icon-chevron-left.svg`, `icon-package.svg`, `icon-receipt.svg`,
`icon-calendar.svg`, `icon-warning.svg`, `icon-alert.svg`, `menu-icon.svg`.

**No raster assets exist in this design.** `save_image_fills` returned no images
for the frames checked (login, dashboard, AI main chat) and every paint in the
file is a solid fill. There is therefore no logo bitmap, illustration or photo to
export — nothing was recreated or substituted.

## 8. Metadata completed

| File | Contents |
| --- | --- |
| `design-reference/figma/README.md` | What the folder is, the Figma URL and file key, tree layout, the required workflow before implementing a screen, re-export procedure with the exact tools, rules for coding agents, and the known gaps |
| `metadata/FIGMA_FRAME_INVENTORY.md` | All 43 frames: name, node ID, page, dimensions, screenshot filename, main components, and layout/visual observations per group |
| `metadata/DESIGN_TOKENS.md` | 13 colour variables with IDs and hex, literal tint fills, measured type scale (Inter only), radii distribution, padding/spacing/item-spacing values, standard element heights, border and shadow rules, and an explicit list of values that could not be retrieved |
| `metadata/COMPONENT_INVENTORY.md` | Navigation, buttons, cards, chips, inputs, AI blocks, icons and dividers with measured geometry; the finding that the file has **no components or variants**; and an explicit list of patterns that are **not** in the design |
| `metadata/PROTOTYPE_FLOW.md` | All **179** prototype connections, screen by screen, with control layer, node ID, trigger, action, destination and transition — plus the finding that page 2 has none |

## 9. Unsupported or inaccessible information

| Item | Why |
| --- | --- |
| Prototype flow for the AI assistant page | `get_reactions` returned zero reactions for all 197 nodes on page `103:3`. No assistant navigation is documented; none was invented |
| Figma components / variants | The file contains no `COMPONENT` or `COMPONENT_SET` nodes (both pages return empty lists) |
| Shared text / effect / grid styles | `get_styles` returns empty — typography and depth are applied per node |
| Per-node text colour values | Text fills are bound rather than literal, and no text styles exist; colour per element must be read from the screenshots and token names |
| Dark mode / alternate theme | Only one variable mode (`Mode 1`) exists |
| Line height | Auto on all but three measured nodes |
| Placement of the four global-state chips | The chips have no parent screen in the file; the prototype does not show where they are used |
| Binding of `figma-mcp-bridge` | Its plugin is not installed/running and its REST token is unset; not needed, since Figwright covered every required capability |

## 10. Files created

Only new files were added; nothing was overwritten. `design-reference/` did not
exist before this task.

```
design-reference/figma/README.md
design-reference/figma/screenshots/            43 × .png
design-reference/figma/assets/icons/           31 × .svg
design-reference/figma/metadata/FIGMA_FRAME_INVENTORY.md
design-reference/figma/metadata/DESIGN_TOKENS.md
design-reference/figma/metadata/COMPONENT_INVENTORY.md
design-reference/figma/metadata/PROTOTYPE_FLOW.md
implementation-planning/phase-1/FIGMA_DESIGN_REFERENCE_REPORT.md   ← this file
```

79 files, 3.3 MB total.

## 11. Verification performed

| Check | Result |
| --- | --- |
| Every screenshot exists and is a valid PNG | ✅ 43/43 parsed (PNG signature + IHDR), all > 3 KB, none empty |
| Dimensions match the 2× of the source frames | ✅ 39 screens at 780 × 1688, reference fragment 780 × 532, chips 158–344 × 64 |
| Filenames correspond to the correct frames | ✅ generated from the exported `nodeId → frame name` mapping, not typed by hand; IDs cross-checked against the scan |
| Metadata references the correct frame IDs | ✅ node IDs in the inventory come from `scan_nodes_by_types`, and every row was matched to an exported file |
| Two screenshots opened and inspected | ✅ A01 — Login and AI Action — Sale Blocked render completely and match their frame names |
| Icons are real SVG | ✅ 31/31 start with `<svg` and end with `</svg>` |
| Nothing fabricated | ✅ every image came from `save_screenshots` against the open Figma file; no screenshot was taken from the running website and no image was generated or redrawn |
| Folder reachable by future sessions | ✅ lives in the repository working tree, `git check-ignore` reports it is **not** ignored, and the previous commit has no conflicting path |
| Application, database and deployment unchanged | ✅ `git status` shows only `?? design-reference/`; no file under `src/`, `supabase/`, `tests/`, `scripts/`, `public/` or `vercel.json` was touched; no build, deploy, migration or database command was run |

## 12. Preliminary observations for the next phase (not a full comparison)

These are differences noticed while inspecting the exports against what already
exists in the Phase 1 application. They are recorded so they are not lost, and
are **not** a completed design-vs-implementation review.

1. The design's navigation is a fixed five-tab bottom bar — Dashboard, Inventory,
   POS, Reports, More — identical on all 19 screens that have one. The Phase 1
   application ships a role-filtered navigation list instead. Reconciling these
   is a design decision, not a styling detail.
2. A01 — Login is drawn in its **failed sign-in state**, and its "Forgot
   password?" link leads to A02 — Access Recovery. The Phase 1 application has
   neither the inline error treatment nor a recovery screen.
3. The design contains no role-specific dashboard: there is one `D01 — Dashboard`,
   and the only explicit role-differentiated surface is the AI assistant's four
   role states.
4. The management screens (Users, Authorization, Corrections, Returns, Audit)
   and the six reports are drawn but not implemented; the design shows list-level
   detail only, with no create/edit forms for users or returns.
5. Two AI frames carry in-design disclaimers that they are illustrative. They must
   not be treated as evidence of a working AI sale feature.

## 13. Recommended next step

1. Review this design baseline and accept it as the UI authority for subsequent
   work (it is a snapshot from 2026-12-04; re-export if the file changes).
2. Before Phase 2 module work, run a screen-by-screen comparison of the Phase 1
   shell and authentication screens against
   `design-reference/figma/screenshots/a01-login.png`, `a02-access-recovery.png`
   and `d01-dashboard.png`, and settle the navigation-model difference noted above
   (five fixed tabs vs. role-filtered navigation) as a written decision.
3. Confirm where the four global-state chips belong, since the prototype does not
   place them — this is required before any offline/sync UI is built.
4. Ask the designer to add prototype links to the AI assistant page, or state the
   assistant's navigation in the requirements, since the file documents none.
5. Keep Phase 2 implementation driven by these references: read the screenshot,
   the inventory row, the tokens and the flow for a screen **before** writing its
   code, and do not claim any screen matches Figma until it has been compared
   against the exported image.
