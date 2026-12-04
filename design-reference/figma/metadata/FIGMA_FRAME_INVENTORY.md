# Figma frame inventory

File: **UI/UX** — `bPWfBP3fErPZswYZRyokMx`
Source: <https://www.figma.com/design/bPWfBP3fErPZswYZRyokMx/UI-UX?node-id=0-1>

Every row below was read from the open Figma document through the Figwright MCP
server. Node IDs are the real Figma node IDs. Screenshot files are 2× PNG exports
of exactly these frames (390 × 844 → 780 × 1688 px); nothing is cropped, rescaled
or composed with another screen.

The file has **two pages**. Page 1 holds the original application prototype in
four named flows; page 2 holds the AI assistant additions.

| Page | Node ID | Name | Prototype flows starting here |
| --- | --- | --- | --- |
| 1 | `0:1` | Page 1 | POS — Sale Flow (`8:2`), Inventory Flow (`11:777`), Reports Flow (`20:533`), Auth Flow (`30:764`) |
| 2 | `103:3` | Stockwise AI Experience — Phase 1 Additions | none |

---

## Page 1 — `0:1` "Page 1"

All frames are **390 × 844**. Every screen uses a 390 px column with a 16 px
inset for content; screens with primary navigation carry a `Bottom Navigation`
frame (390 × 80) and a `Status Bar` frame (358 × 18).

### Authentication flow (`Auth Flow`, starts at `30:764`)

| Frame | Node ID | Size | Screenshot | Main components |
| --- | --- | --- | --- | --- |
| A01 — Login | `30:764` | 390×844 | `screenshots/a01-login.png` | Content › Status Bar, Brand, Login Form, Access Recovery |
| A02 — Access Recovery | `30:806` | 390×844 | `screenshots/a02-access-recovery.png` | Content › Status Bar, Header, Recovery Form |

Observations: A01 is drawn in its **failed-sign-in state** — both fields are
outlined in `sw/error` red, the message "Invalid username or password." sits
above the primary button, and the button still reads "Sign In". There is no
separate success variant. The login form is username/e-mail + password with no
self-registration and no social sign-in. "Forgot password?" is a text link
centred under the button and is the only route into A02. There is no bottom
navigation on either authentication screen.

### Dashboard (`D01`)

| Frame | Node ID | Size | Screenshot | Main components |
| --- | --- | --- | --- | --- |
| D01 — Dashboard | `8:2` | 390×844 | `screenshots/d01-dashboard.png` | Content › Status Bar, Dashboard Header, Attention Section, Inventory Section, Today's Sales Section, Quick Actions Section; Bottom Navigation › Nav Items |

Observations: a header with the business/user identity, then a warning
"Attention" card, an inventory summary, a "Today's sales" block and a grid of
quick actions (New Sale, Add Stock, Inventory Count), closed by the five-item
bottom navigation. This is the only home screen in the prototype; the design does
**not** contain four different dashboards per role.

### POS — Sale Flow (`8:2` start)

| Frame | Node ID | Size | Screenshot | Main components |
| --- | --- | --- | --- | --- |
| P01 — POS / Product Search | `10:173` | 390×844 | `screenshots/p01-pos-product-search.png` | Content › Status Bar, Header, Search Section, Product Results; Bottom Navigation |
| P02 — Sale Cart | `10:280` | 390×844 | `screenshots/p02-sale-cart.png` | Content › Status Bar, Header, Cart Content, Sale Summary, Continue to Payment; Bottom Navigation |
| P03 — Payment | `11:403` | 390×844 | `screenshots/p03-payment.png` | Content › Status Bar, Header, Sale Total, Payment Method Section, Cash Payment Details, Confirm Payment; Bottom Navigation |
| P04 — Sale Confirmation | `11:480` | 390×844 | `screenshots/p04-sale-confirmation.png` | Content › Status Bar, Header, Items Section, Total Section, Payment Section, Action Area; Bottom Navigation |
| P05 — Digital Receipt | `11:1001` | 390×844 | `screenshots/p05-digital-receipt.png` | Content › Status Bar, Header, Completion Status, Transaction Summary, Items Section, Payment Summary Section |

Observations: the sale is a linear five-step flow — search → cart → payment →
confirmation → receipt. P05 is the only sale screen without bottom navigation,
which marks it as terminal. Payment captures a method plus cash-specific fields
(amount received / change). No discount, void or split-payment control is drawn.

### Inventory Flow (`11:777` start)

| Frame | Node ID | Size | Screenshot | Main components |
| --- | --- | --- | --- | --- |
| I01 — Inventory List | `11:777` | 390×844 | `screenshots/i01-inventory-list.png` | Content › Status Bar, Header, Search Field, Filter, Inventory List; Bottom Navigation |
| I02 — Product Details | `11:1083` | 390×844 | `screenshots/i02-product-details.png` | Content › Status Bar, Header, Product Identity, Stock Status, Product Information; Actions (Record Stock, Edit Product) |
| I03 — Add Product | `11:1141` | 390×844 | `screenshots/i03-add-product.png` | Top Chrome (390×102); Scrollable Form Viewport › Field / Product Name, Brand, Variant, Selling Price, Cost, Initial Quantity…; Bottom Action Bar (390×80) |
| I04 — Edit Product | `11:1345` | 390×844 | `screenshots/i04-edit-product.png` | Top Chrome; Scrollable Form Viewport (same field set as I03); Bottom Action Bar |
| I05 — Stock Movement | `11:1427` | 390×844 | `screenshots/i05-stock-movement.png` | Top Chrome; Scrollable Movement Form Viewport › Product Selection, Type Row 1, Type Row 2, Field / Quantity, Field / Date, Conditional Fields; Bottom Action Bar |
| I06 — Inventory Count | `11:1506` | 390×844 | `screenshots/i06-inventory-count.png` | Top Chrome; Scrollable Count List › Product Count Row 01…04 with dividers; Bottom Action Bar |
| I07 — Count Details | `12:1599` | 390×844 | `screenshots/i07-count-details.png` | Top Chrome; Scrollable Count Results › Count Summary, Product Result 01…03; Bottom Action Bar |
| I08 — Inventory Adjustment | `12:1698` | 390×844 | `screenshots/i08-inventory-adjustment.png` | Top Chrome; Scrollable Adjustment Content › Discrepancy Summary, Adjustment Reason, Authorization Notice; Bottom Action Bar |

Observations: the product form (I03/I04) is identical in structure, so the edit
screen is the same layout pre-filled. The stock-movement form (I05) switches
between movement types with "Type Row 1 / Type Row 2" and reveals
**Conditional Fields**, i.e. the field set depends on the chosen type. The count
flow ends in an adjustment screen (I08) that shows a discrepancy summary, a
reason and an **authorization notice** before the bottom action bar.

### Reports Flow (`20:533` start)

| Frame | Node ID | Size | Screenshot | Main components |
| --- | --- | --- | --- | --- |
| R01 — Reports Overview | `20:533` | 390×844 | `screenshots/r01-reports-overview.png` | Content › Status Bar, Header, Reports List; Bottom Navigation |
| R02 — Low Stock Report | `20:724` | 390×844 | `screenshots/r02-low-stock-report.png` | Content › Status Bar, Header, Report Summary, Low Stock List; Bottom Navigation |
| R03 — Current Inventory Report | `20:898` | 390×844 | `screenshots/r03-current-inventory-report.png` | Content › Status Bar, Header, Report Summary, Current Inventory List; Bottom Navigation |
| R04 — Daily Sales Report | `20:1072` | 390×844 | `screenshots/r04-daily-sales-report.png` | Content › Status Bar, Header, Date Selector, Daily Summary, Transaction List; Bottom Navigation |
| R05 — Stock Movement History | `20:1171` | 390×844 | `screenshots/r05-stock-movement-history.png` | Content › Status Bar, Header, Report Summary, Movement History List; Bottom Navigation |
| R06 — Top-Selling Products | `20:1302` | 390×844 | `screenshots/r06-top-selling-products.png` | Content › Status Bar, Header, Reporting Period, Report Summary, Ranked Product List; Bottom Navigation |

Observations: a list-then-detail pattern. Only R04 has a date selector; R06 has a
reporting-period control instead. Reports are read-only — no export/share button
appears in any report frame.

### Management (`M01`–`M07`)

| Frame | Node ID | Size | Screenshot | Main components |
| --- | --- | --- | --- | --- |
| M01 — More | `30:2` | 390×844 | `screenshots/m01-more.png` | Content › Status Bar, Header, More Menu; Bottom Navigation |
| M02 — Users | `30:130` | 390×844 | `screenshots/m02-users.png` | Content › Status Bar, Header, Add User Action, User List; Bottom Navigation |
| M03 — Authorization | `30:244` | 390×844 | `screenshots/m03-authorization.png` | Content › Status Bar, Header, Authorization List; Bottom Navigation |
| M04 — Transaction Corrections | `30:341` | 390×844 | `screenshots/m04-transaction-corrections.png` | Content › Status Bar, Header, Correction List; Bottom Navigation |
| M05 — Returns & Refunds | `30:441` | 390×844 | `screenshots/m05-returns-refunds.png` | Content › Status Bar, Header, New Return Refund Action, Return Refund List; Bottom Navigation |
| M06 — Audit Trail | `30:548` | 390×844 | `screenshots/m06-audit-trail.png` | Content › Status Bar, Header, Audit Activity List; Bottom Navigation |
| M07 — Account & Settings | `30:661` | 390×844 | `screenshots/m07-account-settings.png` | Content › Status Bar, Header, Account Summary, Account Section, Application Section, Access Section…; Bottom Navigation |

Observations: "More" is the fifth bottom-navigation tab and is the entry point to
all management screens. Users, Authorization, Corrections, Returns and Audit are
list screens with a single primary action where one exists (Add User, New
Return & Refund); Corrections and Audit have none.

### Global state chips (not screens)

These four small frames are the sync/offline indicators, drawn at their native
size rather than as screens.

| Frame | Node ID | Size | Screenshot | Content |
| --- | --- | --- | --- | --- |
| Global State / Offline | `35:17` | 79×32 | `screenshots/global-state-offline.png` | offline pill |
| Global State / Pending Sync | `35:19` | 118×32 | `screenshots/global-state-pending-sync.png` | pending-sync pill |
| Global State / Synchronizing | `35:21` | 123×32 | `screenshots/global-state-synchronizing.png` | synchronizing pill |
| Global State / Sync Attention Required | `35:23` | 172×32 | `screenshots/global-state-sync-attention-required.png` | attention pill |

Observations: these are component-like chips with no parent screen in the file —
the prototype does not show where they are placed. Their placement must be
confirmed before implementation.

---

## Page 2 — `103:3` "Stockwise AI Experience — Phase 1 Additions"

All application frames are **390 × 844**. The assistant screens share a common
three-part structure: `AI / Top Bar` (390 × 72: avatar, identity, role chip),
`AI / Conversation` (scrolling message area) and `AI / Composer` (suggestions,
input, send).

| Frame | Node ID | Size | Screenshot | Main components |
| --- | --- | --- | --- | --- |
| AI Assistant — Main Chat | `103:4` | 390×844 | `screenshots/ai-assistant-main-chat.png` | Top Bar (Avatar, Identity, Role Chip); Conversation (Message — Greeting, Row — User, Result Card — Low Stock, Action Feedback, Typing); Composer (Suggestions, Input Row) |
| Settings — AI Assistant Entry (Reference Only) | `106:55` | 390×266 | `screenshots/settings-ai-assistant-entry-reference-only.png` | AI Ref / Proposed Entry Row › AI Ref / Icon, AI Ref / Entry Text |
| AI Assistant — Cashier Role State | `106:66` | 390×844 | `screenshots/ai-assistant-cashier-role-state.png` | Top Bar; Conversation (Message — Greeting, Row — User, Message — **Restricted Access**); Composer |
| AI Assistant — Inventory Staff Role State | `106:118` | 390×844 | `screenshots/ai-assistant-inventory-staff-role-state.png` | Top Bar; Conversation (Greeting, User row, Result Card — Low Stock); Composer |
| AI Assistant — Owner Role State | `108:169` | 390×844 | `screenshots/ai-assistant-owner-role-state.png` | Top Bar; Conversation (Greeting, User row, Result Card — Low Stock); Composer |
| AI Assistant — Store Manager Role State | `108:220` | 390×844 | `screenshots/ai-assistant-store-manager-role-state.png` | Top Bar; Conversation (Greeting, User row, Message — Sales Summary); Composer |
| AI Action — Sale Request Review | `109:261` | 390×844 | `screenshots/ai-action-sale-request-review.png` | Top Bar; Conversation (Row — User, Greeting, Message — Review Card); Composer with suggestions |
| AI Action — Sale Confirmation | `113:318` | 390×844 | `screenshots/ai-action-sale-confirmation.png` | Top Bar; Conversation (Row — User, Greeting, Review Card, Confirmation Actions); Composer (Input Row only) |
| AI Action — Sale Result (Illustrative) | `114:368` | 390×844 | `screenshots/ai-action-sale-result-illustrative.png` | Top Bar; Conversation (Row — User, Result Note, Result Card with Field rows, Result Actions: Confirm Sale / Edit or Cancel); Composer |
| AI Action — Sale Blocked (Insufficient Stock) | `116:413` | 390×844 | `screenshots/ai-action-sale-blocked-insufficient-stock.png` | Top Bar; Conversation (Row — User, Blocked Note, Blocked Card with Field rows, Result Actions); Composer |

Observations:

- **The four role states are explicit design states, not four different
  screens.** Each shows the same assistant surface with a different role chip and
  different conversation content. The Cashier state is the only one containing a
  `Message — Restricted Access` block, which confirms the assistant has a
  role-dependent surface.
- The "Settings — AI Assistant Entry" frame is **390 × 266 and marked
  "(Reference Only)" in its own layer name** — it is a proposed entry row
  fragment, not a full settings screen.
- The sale result and blocked frames carry explicit in-frame disclaimers
  ("Illustrative", "Prototype demonstration — simulated inventory condition. No
  live stock check or sale occurred."). These are placeholders by design.
- The blocked state uses `sw/error` for stock/transaction status and
  `sw/warning` for the disclaimer text.
- **Page 2 has no prototype connections** — `get_reactions` returned zero
  reactions for all 197 nodes on the page. Navigation between the assistant
  frames is therefore not documented by the prototype.

---

## Frames that exist but are not screens

The page also contains layout scaffolding rather than screens: the four flow
starting points are screens themselves (`8:2`, `11:777`, `20:533`, `30:764`), and
repeated `Bottom Navigation`, `Nav Items`, `Nav Item / …`, `Status Bar`,
`Header`, `Top Chrome` and `Bottom Action Bar` frames are shared section
patterns. They are inventoried in `COMPONENT_INVENTORY.md` rather than exported
as separate images, because each is already visible inside its parent screen
screenshot.
