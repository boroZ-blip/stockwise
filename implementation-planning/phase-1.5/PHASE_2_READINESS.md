# Stockwise — Phase 2 Readiness

**Phase 1.5 status:** implementation and local verification complete; deployment
and password-recovery delivery remain outstanding (see §3).
**Phase 2 started?** No. No POS, inventory, report, AI, returns, correction or
offline module was implemented.

---

## 1. Confirmed completed work

| Area | Confirmed |
| --- | --- |
| Design source | `design-reference/figma/` remains intact and is the visual authority |
| Design tokens | Figma colours, Inter, radii, borders and measured component sizes applied in `globals.css` |
| Icons | Exported SVG vectors reused as React components |
| Login | A01 layout, field/button geometry, error treatment; Supabase sign-in works |
| Access recovery | A02 layout and hint; wired to `resetPasswordForEmail` |
| Dashboard | D01 structure with honest empty states and permission-filtered quick actions |
| Navigation | Fixed five tabs for every role, 80 px bar, active state and `aria-current` |
| Restricted sections | In-shell message, no data disclosure, back to Dashboard |
| Section placeholders | POS, Inventory and Reports clearly labelled Phase 2 |
| More | Real account data, planned-feature notice, working sign-out |
| Security | Server-side checks retained; proxy protects all five sections; RLS untouched |
| Quality gates | Typecheck, lint, 18 unit tests and production build pass |
| Evidence | 12 mobile + 3 desktop screenshots; 16/16 browser checks |
| Boundaries | No schema, migration, RLS, auth architecture, Vercel setting or design-reference change |

## 2. Remaining UI issues

| # | Issue | Impact | Suggested action |
| --- | --- | --- | --- |
| 1 | Phase 1.5 is not deployed; the preview shows the Phase 1 UI | The milestone cannot be reviewed on the preview URL | Commit, push and create a Vercel **preview** deployment (owner authorisation required) |
| 2 | Password recovery delivery is unverified; no set-password screen | Users cannot complete a reset from the UI | Enable/verify Supabase mail, approve a set-password screen, then test end to end |
| 3 | Dashboard metrics are “—” placeholders | Expected until modules exist | Replace with real aggregates when the matching modules land |
| 4 | Dashboard header shows the role instead of the design's sync chip | Honest, but not the final global-state UI | Implement the approved sync chip when offline support is built |
| 5 | Quick Actions land on Phase 2 placeholders | Honest, but not yet productive | Point them at the real flows as each module ships |
| 6 | Desktop is a centred 390 px column | Usable, but not a desktop design | Keep unless the owner commissions a desktop frame |
| 7 | 10 px navigation labels | Small, though contrast passes | Keep to the design; revisit only with a new design approval |
| 8 | No automated accessibility audit | Unknown regressions possible | Add axe checks when module UI grows |
| 9 | No skip link | Minor at current content length | Add when pages become long |

## 3. Unresolved project decisions

These are inherited from the approved documents and Phase 1; Phase 1.5 did not
decide them.

| Decision | Current state |
| --- | --- |
| Report access for Cashier / Inventory Staff | Owner/Manager only; the RDR does not settle staff visibility |
| Cashier visibility of other cashiers' sales | Cashier sees only sales they recorded |
| Difference between Owner and Manager | Treated as identical approvers (Q-E open) |
| Cancellation by expressly authorized staff | No delegation mechanism, so Owner/Manager only |
| Offline sync conflict rule | Undefined; blocks the sync chip and offline states |
| Multiple payments per sale (Q-K) | Open; affects the POS write model |
| Return/refund stock effect (Q-A) | Open; blocks returns |
| AI proposal persistence (Q-N) | Open; AI screens remain illustrative |
| Password reset UX beyond A02 | No design frame for choosing a new password |
| Desktop/tablet layout | Not designed |

## 4. Recommended Phase 2 starting point

The UI foundation is ready for real modules. Phase 2 should start where the Phase
1 recommendation left off, not with more visual work.

**M1 — Write-architecture proof.**
One `SECURITY DEFINER` function (for example `record_stock_movement(...)`) that
writes the movement, adjusts `product.recorded_quantity` and writes `audit_log`
in a single transaction. Grant execute to `authenticated`, keep direct table
writes closed, and prove rollback with an integration test. This is a backend
task and needs the schema/RLS review the Phase 1.5 brief reserved for later.

**M2 — Inventory module UI (first business screens).**
Build the product list and stock-movement forms against `I01`, `I02`, `I03`,
`I05` using the components introduced here:

- `AppShell` and `AppNav` (five tabs, unchanged)
- `buttonClasses`, `Input`, `Card`, `ModulePlanned`
- `figma-icons` vectors
- the token palette in `globals.css`

Replace the Inventory `ModulePlanned` card with the real list. Keep Quick Actions
pointing at the real flows, and keep the server gate + RLS checks.

**M3 — POS transaction.** Only after Q-K, P-2, Q-L and P-3 are answered and
`record_sale(...)` exists. Replace the POS placeholder and the dashboard's sales
placeholder with real data.

**M4+ —** counts and adjustments, approvals/corrections/returns, reports, AI,
offline, in the order already recorded in
`implementation-planning/phase-1/PHASE_2_RECOMMENDATION.md`.

## 5. Guardrails to carry into Phase 2

- Read the matching Figma screenshot and metadata before building any screen.
- Reuse the token and component layer; do not introduce a second visual system.
- Keep the five tabs visible for every role; enforce access at the destination,
  on the server, and in RLS.
- Do not present illustrative AI frames or sample figures as live data.
- Every multi-table write stays one database function; no client write sequences.
- Keep requirement IDs in comments and update the verification script with each
  module.
- No schema change without the owner's approval and a new migration.

## 6. Readiness verdict

The visual foundation, navigation model and shared components are ready to carry
Phase 2 module work. Phase 1.5 should not be declared accepted until the owner
authorises a preview deployment and the deployed build is checked, and password
recovery should not be described as working until a real reset has been completed
end to end.
