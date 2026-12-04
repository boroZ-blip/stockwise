# Prototype flow

Every connection below was read from the Figma file with `get_reactions`, one
call per node, for **all 1,520 frame/instance/component/group nodes** on both
pages. Source and destination node IDs are the real Figma IDs; destinations are
resolved to the screen that contains them.

## Summary

| Page | Nodes scanned | Reactions found |
| --- | --- | --- |
| Page 1 (`0:1`) | 1,323 | **179** |
| Stockwise AI Experience — Phase 1 Additions (`103:3`) | 197 | **0** |

- **29 of 29** page-1 screens have outgoing connections. Every screen is
  reachable from `A01 — Login` → `D01 — Dashboard` or from the bottom navigation.
- The prototype declares four named flows, which is how Figma's Presentation mode
  lists them: **POS — Sale Flow** (`8:2`), **Inventory Flow** (`11:777`),
  **Reports Flow** (`20:533`), **Auth Flow** (`30:764`).
- Reactions sit on the **inner control**, never on the screen frame itself: a
  frame such as `8:2 D01 — Dashboard` returns an empty reaction list, while its
  nav items return theirs. A future re-export must therefore walk the whole
  subtree, not just top-level frames.
- **Page 2 (all ten AI frames) has no prototype connections at all.** No
  navigation between the assistant screens is documented by the prototype. Do
  not infer an assistant flow from the frame order.

## Transition vocabulary actually used

| Transition | Duration | Easing | Used for |
| --- | --- | --- | --- |
| `PUSH` | 250 ms | `EASE_OUT` | Forward/drill-down: opening a record, starting a flow, going back from a sub-screen |
| `DISSOLVE` | 200 ms | `EASE_IN_AND_OUT` | Switching between bottom-navigation tabs |
| `SMART_ANIMATE` | — | — | Not used |
| `OVERLAY` / `CLOSE` / `BACK` / `URL` | — | — | Not used |

All triggers are `ON_CLICK`. There are no hover, drag, delay, key or conditional
triggers in the file, and no overlay or modal navigation anywhere.

`PUSH` is also used for *back* (e.g. `A02 Back` → `A01`), so the direction of a
`PUSH` is not a reliable indicator of depth — read the destination, not the
animation.

## How to read this against the requirements

This document describes **prototype navigation only**: which control goes to
which screen. It says nothing about permissions, validation, stock rules,
authorisation thresholds or what the backend must do. Where a screen is reachable
in the prototype but a role may not use it in the product, the requirements
document and the RLS policies decide — not the prototype.

---

# Connections by screen

Each table lists the distinct control → destination pairs. `Control (layer)` is
the Figma layer name and node ID that carries the reaction.


## A01 — Login  (`30:764`)

| Control (layer) | Trigger | Action | Destination | Transition |
| --- | --- | --- | --- | --- |
| Access Recovery (`30:800`) | ON_CLICK | NAVIGATE | A02 — Access Recovery | PUSH 250ms EASE_OUT |
| Sign In (`30:798`) | ON_CLICK | NAVIGATE | D01 — Dashboard | PUSH 250ms EASE_OUT |

## A02 — Access Recovery  (`30:806`)

| Control (layer) | Trigger | Action | Destination | Transition |
| --- | --- | --- | --- | --- |
| Back (`30:828`) | ON_CLICK | NAVIGATE | A01 — Login | DISSOLVE 200ms EASE_IN_AND_OUT |

## D01 — Dashboard  (`8:2`)

| Control (layer) | Trigger | Action | Destination | Transition |
| --- | --- | --- | --- | --- |
| Attention Card (`8:30`) | ON_CLICK | NAVIGATE | I01 — Inventory List | PUSH 250ms EASE_OUT |
| Nav Item / Inventory (`9:148`) | ON_CLICK | NAVIGATE | I01 — Inventory List | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / More (`9:167`) | ON_CLICK | NAVIGATE | M01 — More | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / POS (`9:154`) | ON_CLICK | NAVIGATE | P01 — POS / Product Search | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Reports (`9:160`) | ON_CLICK | NAVIGATE | R01 — Reports Overview | DISSOLVE 200ms EASE_IN_AND_OUT |
| Quick Action / Add Stock (`9:101`) | ON_CLICK | NAVIGATE | I05 — Stock Movement | PUSH 250ms EASE_OUT |
| Quick Action / Inventory Count (`9:107`) | ON_CLICK | NAVIGATE | I06 — Inventory Count | PUSH 250ms EASE_OUT |
| Quick Action / New Sale (`9:96`) | ON_CLICK | NAVIGATE | P01 — POS / Product Search | PUSH 250ms EASE_OUT |

## I01 — Inventory List  (`11:777`)

| Control (layer) | Trigger | Action | Destination | Transition |
| --- | --- | --- | --- | --- |
| Add Product (`11:797`) | ON_CLICK | NAVIGATE | I03 — Add Product | PUSH 250ms EASE_OUT |
| Nav Item / Dashboard (`11:861`) | ON_CLICK | NAVIGATE | D01 — Dashboard | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / More (`11:885`) | ON_CLICK | NAVIGATE | M01 — More | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / POS (`11:872`) | ON_CLICK | NAVIGATE | P01 — POS / Product Search | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Reports (`11:878`) | ON_CLICK | NAVIGATE | R01 — Reports Overview | DISSOLVE 200ms EASE_IN_AND_OUT |
| Product Row 01 (`11:813`) | ON_CLICK | NAVIGATE | I02 — Product Details | PUSH 250ms EASE_OUT |
| Product Row 02 (`11:825`) | ON_CLICK | NAVIGATE | I02 — Product Details | PUSH 250ms EASE_OUT |
| Product Row 03 (`11:836`) | ON_CLICK | NAVIGATE | I02 — Product Details | PUSH 250ms EASE_OUT |
| Product Row 04 (`11:847`) | ON_CLICK | NAVIGATE | I02 — Product Details | PUSH 250ms EASE_OUT |

## I02 — Product Details  (`11:1083`)

| Control (layer) | Trigger | Action | Destination | Transition |
| --- | --- | --- | --- | --- |
| Back (`11:1102`) | ON_CLICK | NAVIGATE | I01 — Inventory List | DISSOLVE 200ms EASE_IN_AND_OUT |
| Edit Product (`11:1121`) | ON_CLICK | NAVIGATE | I04 — Edit Product | PUSH 250ms EASE_OUT |
| Record Stock (`11:1119`) | ON_CLICK | NAVIGATE | I05 — Stock Movement | PUSH 250ms EASE_OUT |

## I03 — Add Product  (`11:1141`)

| Control (layer) | Trigger | Action | Destination | Transition |
| --- | --- | --- | --- | --- |
| Add Product (`11:1168`) | ON_CLICK | NAVIGATE | I01 — Inventory List | DISSOLVE 200ms EASE_IN_AND_OUT |
| Back (`11:1160`) | ON_CLICK | NAVIGATE | I01 — Inventory List | DISSOLVE 200ms EASE_IN_AND_OUT |
| Cancel (`11:1166`) | ON_CLICK | NAVIGATE | I01 — Inventory List | DISSOLVE 200ms EASE_IN_AND_OUT |

## I04 — Edit Product  (`11:1345`)

| Control (layer) | Trigger | Action | Destination | Transition |
| --- | --- | --- | --- | --- |
| Back (`11:1370`) | ON_CLICK | NAVIGATE | I02 — Product Details | DISSOLVE 200ms EASE_IN_AND_OUT |
| Cancel (`11:1351`) | ON_CLICK | NAVIGATE | I02 — Product Details | DISSOLVE 200ms EASE_IN_AND_OUT |
| Save Changes (`11:1353`) | ON_CLICK | NAVIGATE | I02 — Product Details | DISSOLVE 200ms EASE_IN_AND_OUT |

## I05 — Stock Movement  (`11:1427`)

| Control (layer) | Trigger | Action | Destination | Transition |
| --- | --- | --- | --- | --- |
| Back (`11:1444`) | ON_CLICK | NAVIGATE | I02 — Product Details | DISSOLVE 200ms EASE_IN_AND_OUT |
| Cancel (`11:1433`) | ON_CLICK | NAVIGATE | I02 — Product Details | DISSOLVE 200ms EASE_IN_AND_OUT |
| Record Movement (`11:1435`) | ON_CLICK | NAVIGATE | I01 — Inventory List | DISSOLVE 200ms EASE_IN_AND_OUT |

## I06 — Inventory Count  (`11:1506`)

| Control (layer) | Trigger | Action | Destination | Transition |
| --- | --- | --- | --- | --- |
| Back (`11:1521`) | ON_CLICK | NAVIGATE | I01 — Inventory List | DISSOLVE 200ms EASE_IN_AND_OUT |
| Review Count (`11:1512`) | ON_CLICK | NAVIGATE | I07 — Count Details | PUSH 250ms EASE_OUT |

## I07 — Count Details  (`12:1599`)

| Control (layer) | Trigger | Action | Destination | Transition |
| --- | --- | --- | --- | --- |
| Back (`12:1614`) | ON_CLICK | NAVIGATE | I06 — Inventory Count | DISSOLVE 200ms EASE_IN_AND_OUT |
| Continue (`12:1605`) | ON_CLICK | NAVIGATE | I08 — Inventory Adjustment | PUSH 250ms EASE_OUT |

## I08 — Inventory Adjustment  (`12:1698`)

| Control (layer) | Trigger | Action | Destination | Transition |
| --- | --- | --- | --- | --- |
| Back (`12:1715`) | ON_CLICK | NAVIGATE | I07 — Count Details | DISSOLVE 200ms EASE_IN_AND_OUT |
| Cancel (`12:1704`) | ON_CLICK | NAVIGATE | I07 — Count Details | DISSOLVE 200ms EASE_IN_AND_OUT |

## M01 — More  (`30:2`)

| Control (layer) | Trigger | Action | Destination | Transition |
| --- | --- | --- | --- | --- |
| Account Settings Item (`30:94`) | ON_CLICK | NAVIGATE | M07 — Account & Settings | PUSH 250ms EASE_OUT |
| Audit Trail Item (`30:88`) | ON_CLICK | NAVIGATE | M06 — Audit Trail | PUSH 250ms EASE_OUT |
| Authorization Item (`30:70`) | ON_CLICK | NAVIGATE | M03 — Authorization | PUSH 250ms EASE_OUT |
| Nav Item / Dashboard (`30:24`) | ON_CLICK | NAVIGATE | D01 — Dashboard | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Inventory (`30:29`) | ON_CLICK | NAVIGATE | I01 — Inventory List | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / POS (`30:35`) | ON_CLICK | NAVIGATE | P01 — POS / Product Search | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Reports (`30:41`) | ON_CLICK | NAVIGATE | R01 — Reports Overview | DISSOLVE 200ms EASE_IN_AND_OUT |
| Returns & Refunds Item (`30:82`) | ON_CLICK | NAVIGATE | M05 — Returns & Refunds | PUSH 250ms EASE_OUT |
| Transaction Corrections Item (`30:76`) | ON_CLICK | NAVIGATE | M04 — Transaction Corrections | PUSH 250ms EASE_OUT |
| Users Item (`30:58`) | ON_CLICK | NAVIGATE | M02 — Users | PUSH 250ms EASE_OUT |

## M02 — Users  (`30:130`)

| Control (layer) | Trigger | Action | Destination | Transition |
| --- | --- | --- | --- | --- |
| Back (`30:185`) | ON_CLICK | NAVIGATE | M01 — More | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Dashboard (`30:153`) | ON_CLICK | NAVIGATE | D01 — Dashboard | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Inventory (`30:158`) | ON_CLICK | NAVIGATE | I01 — Inventory List | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / More (`30:177`) | ON_CLICK | NAVIGATE | M01 — More | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / POS (`30:164`) | ON_CLICK | NAVIGATE | P01 — POS / Product Search | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Reports (`30:170`) | ON_CLICK | NAVIGATE | R01 — Reports Overview | DISSOLVE 200ms EASE_IN_AND_OUT |

## M03 — Authorization  (`30:244`)

| Control (layer) | Trigger | Action | Destination | Transition |
| --- | --- | --- | --- | --- |
| Back (`30:298`) | ON_CLICK | NAVIGATE | M01 — More | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Dashboard (`30:266`) | ON_CLICK | NAVIGATE | D01 — Dashboard | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Inventory (`30:271`) | ON_CLICK | NAVIGATE | I01 — Inventory List | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / More (`30:290`) | ON_CLICK | NAVIGATE | M01 — More | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / POS (`30:277`) | ON_CLICK | NAVIGATE | P01 — POS / Product Search | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Reports (`30:283`) | ON_CLICK | NAVIGATE | R01 — Reports Overview | DISSOLVE 200ms EASE_IN_AND_OUT |

## M04 — Transaction Corrections  (`30:341`)

| Control (layer) | Trigger | Action | Destination | Transition |
| --- | --- | --- | --- | --- |
| Back (`30:395`) | ON_CLICK | NAVIGATE | M01 — More | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Dashboard (`30:363`) | ON_CLICK | NAVIGATE | D01 — Dashboard | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Inventory (`30:368`) | ON_CLICK | NAVIGATE | I01 — Inventory List | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / More (`30:387`) | ON_CLICK | NAVIGATE | M01 — More | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / POS (`30:374`) | ON_CLICK | NAVIGATE | P01 — POS / Product Search | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Reports (`30:380`) | ON_CLICK | NAVIGATE | R01 — Reports Overview | DISSOLVE 200ms EASE_IN_AND_OUT |

## M05 — Returns & Refunds  (`30:441`)

| Control (layer) | Trigger | Action | Destination | Transition |
| --- | --- | --- | --- | --- |
| Back (`30:495`) | ON_CLICK | NAVIGATE | M01 — More | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Dashboard (`30:463`) | ON_CLICK | NAVIGATE | D01 — Dashboard | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Inventory (`30:468`) | ON_CLICK | NAVIGATE | I01 — Inventory List | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / More (`30:487`) | ON_CLICK | NAVIGATE | M01 — More | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / POS (`30:474`) | ON_CLICK | NAVIGATE | P01 — POS / Product Search | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Reports (`30:480`) | ON_CLICK | NAVIGATE | R01 — Reports Overview | DISSOLVE 200ms EASE_IN_AND_OUT |

## M06 — Audit Trail  (`30:548`)

| Control (layer) | Trigger | Action | Destination | Transition |
| --- | --- | --- | --- | --- |
| Back (`30:602`) | ON_CLICK | NAVIGATE | M01 — More | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Dashboard (`30:570`) | ON_CLICK | NAVIGATE | D01 — Dashboard | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Inventory (`30:575`) | ON_CLICK | NAVIGATE | I01 — Inventory List | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / More (`30:594`) | ON_CLICK | NAVIGATE | M01 — More | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / POS (`30:581`) | ON_CLICK | NAVIGATE | P01 — POS / Product Search | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Reports (`30:587`) | ON_CLICK | NAVIGATE | R01 — Reports Overview | DISSOLVE 200ms EASE_IN_AND_OUT |

## M07 — Account & Settings  (`30:661`)

| Control (layer) | Trigger | Action | Destination | Transition |
| --- | --- | --- | --- | --- |
| Back (`30:715`) | ON_CLICK | NAVIGATE | M01 — More | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Dashboard (`30:683`) | ON_CLICK | NAVIGATE | D01 — Dashboard | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Inventory (`30:688`) | ON_CLICK | NAVIGATE | I01 — Inventory List | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / More (`30:707`) | ON_CLICK | NAVIGATE | M01 — More | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / POS (`30:694`) | ON_CLICK | NAVIGATE | P01 — POS / Product Search | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Reports (`30:700`) | ON_CLICK | NAVIGATE | R01 — Reports Overview | DISSOLVE 200ms EASE_IN_AND_OUT |
| Sign Out (`30:745`) | ON_CLICK | NAVIGATE | A01 — Login | DISSOLVE 200ms EASE_IN_AND_OUT |

## P01 — POS / Product Search  (`10:173`)

| Control (layer) | Trigger | Action | Destination | Transition |
| --- | --- | --- | --- | --- |
| Add Button (`10:228`) | ON_CLICK | NAVIGATE | P02 — Sale Cart | PUSH 250ms EASE_OUT |
| Add Button (`10:237`) | ON_CLICK | NAVIGATE | P02 — Sale Cart | PUSH 250ms EASE_OUT |
| Add Button (`10:246`) | ON_CLICK | NAVIGATE | P02 — Sale Cart | PUSH 250ms EASE_OUT |
| Back (`10:192`) | ON_CLICK | NAVIGATE | D01 — Dashboard | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Dashboard (`10:250`) | ON_CLICK | NAVIGATE | D01 — Dashboard | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Inventory (`10:255`) | ON_CLICK | NAVIGATE | I01 — Inventory List | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / More (`10:274`) | ON_CLICK | NAVIGATE | M01 — More | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Reports (`10:267`) | ON_CLICK | NAVIGATE | R01 — Reports Overview | DISSOLVE 200ms EASE_IN_AND_OUT |

## P02 — Sale Cart  (`10:280`)

| Control (layer) | Trigger | Action | Destination | Transition |
| --- | --- | --- | --- | --- |
| Back (`10:299`) | ON_CLICK | NAVIGATE | P01 — POS / Product Search | DISSOLVE 200ms EASE_IN_AND_OUT |
| Continue to Payment (`11:357`) | ON_CLICK | NAVIGATE | P03 — Payment | PUSH 250ms EASE_OUT |
| Nav Item / Dashboard (`11:361`) | ON_CLICK | NAVIGATE | D01 — Dashboard | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Inventory (`11:366`) | ON_CLICK | NAVIGATE | I01 — Inventory List | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / More (`11:385`) | ON_CLICK | NAVIGATE | M01 — More | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / POS (`11:372`) | ON_CLICK | NAVIGATE | P01 — POS / Product Search | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Reports (`11:378`) | ON_CLICK | NAVIGATE | R01 — Reports Overview | DISSOLVE 200ms EASE_IN_AND_OUT |

## P03 — Payment  (`11:403`)

| Control (layer) | Trigger | Action | Destination | Transition |
| --- | --- | --- | --- | --- |
| Back (`11:422`) | ON_CLICK | NAVIGATE | P02 — Sale Cart | DISSOLVE 200ms EASE_IN_AND_OUT |
| Confirm Payment (`11:446`) | ON_CLICK | NAVIGATE | P04 — Sale Confirmation | PUSH 250ms EASE_OUT |
| Nav Item / Dashboard (`11:450`) | ON_CLICK | NAVIGATE | D01 — Dashboard | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Inventory (`11:455`) | ON_CLICK | NAVIGATE | I01 — Inventory List | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / More (`11:474`) | ON_CLICK | NAVIGATE | M01 — More | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / POS (`11:461`) | ON_CLICK | NAVIGATE | P01 — POS / Product Search | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Reports (`11:467`) | ON_CLICK | NAVIGATE | R01 — Reports Overview | DISSOLVE 200ms EASE_IN_AND_OUT |

## P04 — Sale Confirmation  (`11:480`)

| Control (layer) | Trigger | Action | Destination | Transition |
| --- | --- | --- | --- | --- |
| Back (`11:499`) | ON_CLICK | NAVIGATE | P03 — Payment | DISSOLVE 200ms EASE_IN_AND_OUT |
| Cancel (`11:944`) | ON_CLICK | NAVIGATE | P02 — Sale Cart | DISSOLVE 200ms EASE_IN_AND_OUT |
| Confirm (`11:946`) | ON_CLICK | NAVIGATE | P05 — Digital Receipt | PUSH 250ms EASE_OUT |
| Nav Item / Dashboard (`11:964`) | ON_CLICK | NAVIGATE | D01 — Dashboard | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Inventory (`11:969`) | ON_CLICK | NAVIGATE | I01 — Inventory List | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / More (`11:988`) | ON_CLICK | NAVIGATE | M01 — More | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / POS (`11:975`) | ON_CLICK | NAVIGATE | P01 — POS / Product Search | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Reports (`11:981`) | ON_CLICK | NAVIGATE | R01 — Reports Overview | DISSOLVE 200ms EASE_IN_AND_OUT |

## P05 — Digital Receipt  (`11:1001`)

| Control (layer) | Trigger | Action | Destination | Transition |
| --- | --- | --- | --- | --- |
| Done (`11:1077`) | ON_CLICK | NAVIGATE | D01 — Dashboard | DISSOLVE 200ms EASE_IN_AND_OUT |

## R01 — Reports Overview  (`20:533`)

| Control (layer) | Trigger | Action | Destination | Transition |
| --- | --- | --- | --- | --- |
| Current Inventory Report Item (`20:647`) | ON_CLICK | NAVIGATE | R03 — Current Inventory Report | PUSH 250ms EASE_OUT |
| Daily Sales Report Item (`20:658`) | ON_CLICK | NAVIGATE | R04 — Daily Sales Report | PUSH 250ms EASE_OUT |
| Low Stock Report Item (`20:636`) | ON_CLICK | NAVIGATE | R02 — Low Stock Report | PUSH 250ms EASE_OUT |
| Nav Item / Dashboard (`20:694`) | ON_CLICK | NAVIGATE | D01 — Dashboard | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Inventory (`20:699`) | ON_CLICK | NAVIGATE | I01 — Inventory List | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / More (`20:718`) | ON_CLICK | NAVIGATE | M01 — More | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / POS (`20:705`) | ON_CLICK | NAVIGATE | P01 — POS / Product Search | DISSOLVE 200ms EASE_IN_AND_OUT |
| Stock Movement History Item (`20:670`) | ON_CLICK | NAVIGATE | R05 — Stock Movement History | PUSH 250ms EASE_OUT |
| Top-Selling Products Item (`20:682`) | ON_CLICK | NAVIGATE | R06 — Top-Selling Products | PUSH 250ms EASE_OUT |

## R02 — Low Stock Report  (`20:724`)

| Control (layer) | Trigger | Action | Destination | Transition |
| --- | --- | --- | --- | --- |
| Back (`20:746`) | ON_CLICK | NAVIGATE | R01 — Reports Overview | DISSOLVE 200ms EASE_IN_AND_OUT |
| Cotton Coils Row (`20:830`) | ON_CLICK | NAVIGATE | I02 — Product Details | PUSH 250ms EASE_OUT |
| Glass Tank Row (`20:848`) | ON_CLICK | NAVIGATE | I02 — Product Details | PUSH 250ms EASE_OUT |
| Mango Flavor Row (`20:812`) | ON_CLICK | NAVIGATE | I02 — Product Details | PUSH 250ms EASE_OUT |
| Nav Item / Dashboard (`20:868`) | ON_CLICK | NAVIGATE | D01 — Dashboard | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Inventory (`20:873`) | ON_CLICK | NAVIGATE | I01 — Inventory List | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / More (`20:892`) | ON_CLICK | NAVIGATE | M01 — More | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / POS (`20:879`) | ON_CLICK | NAVIGATE | P01 — POS / Product Search | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Reports (`20:885`) | ON_CLICK | NAVIGATE | R01 — Reports Overview | DISSOLVE 200ms EASE_IN_AND_OUT |
| Replacement Pod Row (`20:759`) | ON_CLICK | NAVIGATE | I02 — Product Details | PUSH 250ms EASE_OUT |
| USB-C Cable Row (`20:794`) | ON_CLICK | NAVIGATE | I02 — Product Details | PUSH 250ms EASE_OUT |

## R03 — Current Inventory Report  (`20:898`)

| Control (layer) | Trigger | Action | Destination | Transition |
| --- | --- | --- | --- | --- |
| Back (`20:920`) | ON_CLICK | NAVIGATE | R01 — Reports Overview | DISSOLVE 200ms EASE_IN_AND_OUT |
| Cotton Coils Row (`20:998`) | ON_CLICK | NAVIGATE | I02 — Product Details | PUSH 250ms EASE_OUT |
| Glass Tank Row (`20:1019`) | ON_CLICK | NAVIGATE | I02 — Product Details | PUSH 250ms EASE_OUT |
| Mango Flavor Row (`20:977`) | ON_CLICK | NAVIGATE | I02 — Product Details | PUSH 250ms EASE_OUT |
| Nav Item / Dashboard (`20:1042`) | ON_CLICK | NAVIGATE | D01 — Dashboard | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Inventory (`20:1047`) | ON_CLICK | NAVIGATE | I01 — Inventory List | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / More (`20:1066`) | ON_CLICK | NAVIGATE | M01 — More | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / POS (`20:1053`) | ON_CLICK | NAVIGATE | P01 — POS / Product Search | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Reports (`20:1059`) | ON_CLICK | NAVIGATE | R01 — Reports Overview | DISSOLVE 200ms EASE_IN_AND_OUT |
| Replacement Pod Row (`20:930`) | ON_CLICK | NAVIGATE | I02 — Product Details | PUSH 250ms EASE_OUT |
| USB-C Cable Row (`20:956`) | ON_CLICK | NAVIGATE | I02 — Product Details | PUSH 250ms EASE_OUT |

## R04 — Daily Sales Report  (`20:1072`)

| Control (layer) | Trigger | Action | Destination | Transition |
| --- | --- | --- | --- | --- |
| Back (`20:1076`) | ON_CLICK | NAVIGATE | R01 — Reports Overview | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Dashboard (`20:1141`) | ON_CLICK | NAVIGATE | D01 — Dashboard | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Inventory (`20:1146`) | ON_CLICK | NAVIGATE | I01 — Inventory List | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / More (`20:1165`) | ON_CLICK | NAVIGATE | M01 — More | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / POS (`20:1152`) | ON_CLICK | NAVIGATE | P01 — POS / Product Search | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Reports (`20:1158`) | ON_CLICK | NAVIGATE | R01 — Reports Overview | DISSOLVE 200ms EASE_IN_AND_OUT |
| Transaction 1 (`20:1101`) | ON_CLICK | NAVIGATE | P05 — Digital Receipt | PUSH 250ms EASE_OUT |
| Transaction 2 (`20:1106`) | ON_CLICK | NAVIGATE | P05 — Digital Receipt | PUSH 250ms EASE_OUT |
| Transaction 3 (`20:1111`) | ON_CLICK | NAVIGATE | P05 — Digital Receipt | PUSH 250ms EASE_OUT |
| Transaction 4 (`20:1116`) | ON_CLICK | NAVIGATE | P05 — Digital Receipt | PUSH 250ms EASE_OUT |

## R05 — Stock Movement History  (`20:1171`)

| Control (layer) | Trigger | Action | Destination | Transition |
| --- | --- | --- | --- | --- |
| Adjustment — Replacement Pod (`20:1196`) | ON_CLICK | NAVIGATE | I02 — Product Details | PUSH 250ms EASE_OUT |
| Back (`20:1175`) | ON_CLICK | NAVIGATE | R01 — Reports Overview | DISSOLVE 200ms EASE_IN_AND_OUT |
| Damaged — Glass Tank (`20:1227`) | ON_CLICK | NAVIGATE | I02 — Product Details | PUSH 250ms EASE_OUT |
| Missing — USB-C Cable (`20:1240`) | ON_CLICK | NAVIGATE | I02 — Product Details | PUSH 250ms EASE_OUT |
| Nav Item / Dashboard (`20:1272`) | ON_CLICK | NAVIGATE | D01 — Dashboard | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Inventory (`20:1277`) | ON_CLICK | NAVIGATE | I01 — Inventory List | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / More (`20:1296`) | ON_CLICK | NAVIGATE | M01 — More | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / POS (`20:1283`) | ON_CLICK | NAVIGATE | P01 — POS / Product Search | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Reports (`20:1289`) | ON_CLICK | NAVIGATE | R01 — Reports Overview | DISSOLVE 200ms EASE_IN_AND_OUT |
| Received — Mango Flavor (`20:1215`) | ON_CLICK | NAVIGATE | I02 — Product Details | PUSH 250ms EASE_OUT |
| Received — Replacement Pod (`20:1184`) | ON_CLICK | NAVIGATE | I02 — Product Details | PUSH 250ms EASE_OUT |

## R06 — Top-Selling Products  (`20:1302`)

| Control (layer) | Trigger | Action | Destination | Transition |
| --- | --- | --- | --- | --- |
| Back (`20:1306`) | ON_CLICK | NAVIGATE | R01 — Reports Overview | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Dashboard (`20:1385`) | ON_CLICK | NAVIGATE | D01 — Dashboard | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Inventory (`20:1390`) | ON_CLICK | NAVIGATE | I01 — Inventory List | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / More (`20:1409`) | ON_CLICK | NAVIGATE | M01 — More | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / POS (`20:1396`) | ON_CLICK | NAVIGATE | P01 — POS / Product Search | DISSOLVE 200ms EASE_IN_AND_OUT |
| Nav Item / Reports (`20:1402`) | ON_CLICK | NAVIGATE | R01 — Reports Overview | DISSOLVE 200ms EASE_IN_AND_OUT |
| Rank 01 — Replacement Pod (`20:1325`) | ON_CLICK | NAVIGATE | I02 — Product Details | PUSH 250ms EASE_OUT |
| Rank 02 — Mango Flavor (`20:1333`) | ON_CLICK | NAVIGATE | I02 — Product Details | PUSH 250ms EASE_OUT |
| Rank 03 — Glass Tank (`20:1341`) | ON_CLICK | NAVIGATE | I02 — Product Details | PUSH 250ms EASE_OUT |
| Rank 04 — USB-C Cable (`20:1349`) | ON_CLICK | NAVIGATE | I02 — Product Details | PUSH 250ms EASE_OUT |
| Rank 05 — Cotton Coils (`20:1357`) | ON_CLICK | NAVIGATE | I02 — Product Details | PUSH 250ms EASE_OUT |
