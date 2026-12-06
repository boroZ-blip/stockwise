# POS-1 Implementation Report — Read-Only Product Picker and Cart

**Status: complete and verified locally.** The POS placeholder is replaced with a functional, read-only product picker and in-memory cart. No sale, payment, receipt, stock movement, audit, or inventory write exists on this screen.
**Scope basis:** `POS_SALE_READINESS_ASSESSMENT.md` §10 (approved milestone POS-1). The complete sale-confirmation workflow (POS-2) was **not** started.

---

## 1. Files created and modified

### Created
- `src/lib/pos/cart.ts` — pure cart logic (add/change/remove, totals, validation, stock comparison, preview eligibility).
- `src/components/pos/product-picker.tsx` — search (name/brand/variant) + product list + add buttons; exports the pure `filterPosProducts` helper for tests.
- `src/components/pos/cart-panel.tsx` — cart lines, quantity inputs, remove controls, totals, insufficient-stock warnings, review-eligibility copy.
- `src/components/pos/pos-client.tsx` — client state holder (in-memory cart) composing picker + cart; always-visible preview boundary notice.
- `tests/pos-cart.test.ts` — cart unit tests (17 tests).
- `tests/pos-routes.test.ts` — POS route tests (6 tests).

### Modified
- `src/app/pos/page.tsx` — replaced the `ModulePlanned` placeholder with the gated picker/cart screen. No other file was modified.

No migration, policy, grant, trigger, function, environment, or configuration file was touched. `src/lib/inventory/queries.ts`, `model.ts`, and the M1/M2/M3 modules were reused unchanged.

## 2. Implemented UI behavior

| Element | Behavior |
|---|---|
| Product picker | Name, variant (via `productSubtitle`), selling price, available quantity; search filters in memory by name/brand/variant; per-product **Add** button; products with no recorded price show "No price recorded — cannot be added to the cart" and a disabled Add (no fabricated price) |
| Cart | Line name + variant, captured unit price, quantity number input, line total, Remove control, grand total; empty-cart state ("The cart is empty. Add products from the list to preview a sale.") |
| Stock validation | Positive-integer validation with inline alert ("Quantity must be a positive whole number."); per-line and cart-level insufficient-stock alerts ("Insufficient stock: only N available…"); review copy only appears when every line is within recorded availability, and always states it is a preview check that does not guarantee stock at sale confirmation |
| Preview boundary | Persistent notice: **"Preview only — sale recording is not yet enabled."** No Confirm/Submit/Pay/Checkout control exists anywhere (route test asserts absence, including no `type="submit"`) |
| States | Loading (existing `loading.tsx` pattern unchanged), error card ("Products unavailable… Try again") when the product query fails, no-products empty state ("No products available") |
| Mobile shell | Existing `AppShell` + Figma-aligned components (`SearchIcon`, 48px touch targets, `min-h-[44px]` controls); no new visual language |

## 3. Cart logic and validation behavior (`src/lib/pos/cart.ts`)

- `addToCart(lines, product, qty=1)`: captures `unitPrice` = the product's current `sellingPrice` **at add time**; duplicate selection **updates the existing line's quantity** (no duplicate lines) and does **not** reprice it — a later displayed-price change never silently reprices a line (tested).
- `setLineQuantity` / `removeFromCart`: invalid quantities leave the cart unchanged; unknown product removals are no-ops.
- `isValidCartQuantity` / `parseCartQuantity`: positive integers only (rejects 0, negatives, fractions, non-numeric strings, NaN).
- `lineTotal` / `cartTotal`: Σ captured `unitPrice × quantity` (FR-053). No discounts, tax, fees, or rounding policy — none exists in any approved source.
- `findInsufficientLines(lines, availability)` / `hasInsufficientStock`: compares each line's quantity with the recorded available quantity supplied by the picker; a product missing from the availability map counts as unavailable. **No balance is computed from movement history** (per scope).
- `isCartEligibleForPreview`: non-empty + all quantities valid + no insufficient lines. The cart never persists across sessions (React state only) and is never sent to any endpoint.
- Products with `sellingPrice === null` cannot be added (`addToCart` ignores them; picker disables Add) — no price is ever fabricated.

## 4. Authorization and data-access behavior

- Server gate unchanged: `requireAccount()` (authenticated + active) then `can(role, "sale.record")`. Owner/Manager/Cashier see the picker; **Inventory Staff sees the existing `AccessRestricted` screen** ("No access to Point of Sale") and the product query is never executed for them (route test asserts `listProducts` not called).
- Anonymous/inactive accounts remain blocked by the existing `requireAccount()` → `/login` / `/unauthorized` pattern (unchanged).
- Data path: `listProducts()` from `src/lib/inventory/queries.ts` — the approved `list_products()` `SECURITY DEFINER` RPC via the cookie-bound server client (`src/lib/supabase/server.ts`, publishable key only). **No service-role client, no direct table read, no fallback**: if the RPC is unavailable in the target environment (M2 migrations not yet applied), the page shows the honest "Products unavailable" error state. This limitation is real against the live database today and is **not** worked around.
- Restricted fields: the picker receives `ProductSummary`, which by construction (M2 `toProductSummaryRpc`) carries no `cost`/`supplier`; the components render only name, variant, brand, selling price, and recorded quantity. A route test passes polluted sentinel `cost`/`supplier` values through the mocked query and asserts they never appear in the rendered markup.

## 5. Tests and exact results (Verified, this task)

- `npm test`: **127/127 pass** (10 files) — 103 pre-existing (M1 inventory, M2 management, M3 movement, auth/roles/routes, verify-phase1) + **17 cart tests** (add, duplicate-update, price-capture/no-reprice, unpriced rejection, invalid-quantity ignore, quantity change, invalid-change no-op, remove, unknown-remove no-op, positive-integer validation, strict input parsing, line/grand totals, empty total, insufficient-stock boundary incl. missing-availability, preview eligibility matrix, empty-cart ineligibility, name/brand/variant search) + **6 route tests** (Owner/Manager/Cashier render picker+notice+empty cart; Inventory Staff restricted with no product query; empty product list; query error state; sentinel restricted fields absent; no functional sale/payment control).
- `npm run typecheck`: clean.
- `npm run lint`: clean (one initial `setState`-in-effect finding in `cart-panel.tsx` was fixed by switching to the derived-state draft pattern; re-run clean).
- `git diff --check`: clean.

**Live-database statement:** no live query was executed. The read path is the same `listProducts()` used by the M1/M2 screens; against the current live database (where the M2 `list_products()` RPC has not been applied) the POS screen will render the honest error state until the M2 Phase A/B cutover lands. That is the intended behavior, not a test failure.

## 6. Responsive visual verification

Not performed. No dev server was started and no browser/screenshot was taken in this task, so the rendered POS screen at phone/tablet/desktop viewports is **unverified** — the components reuse the exact `AppShell`, card, and control classes of the already-reviewed inventory screens, but that is not a visual check. Suggested owner check: sign in as Cashier on a phone viewport and confirm the picker, cart, warning, and notice layout.

## 7. Known limitations

- **Live availability:** picker shows the "Products unavailable" error state until M2 Phase A/B is applied (read RPC not in the live database). No workaround was added, by design.
- **Availability snapshot:** stock comparison uses the quantities the picker loaded at page render; if recorded quantities change elsewhere, the preview check reflects the snapshot, not live stock. The UI says so explicitly.
- **No persistence:** the cart resets on navigation/refresh. Offline sale recording (FR-099…104) is out of scope and unimplemented.
- **No daily totals, sales history, receipts, payment entry, or reversals** — all POS-2 scope (see §9).
- Cashier sales-visibility scope, Q-K, Q-L/P-4, P-2, P-3, Q-B, and M3 U-1 remain unresolved and untouched.

## 8. Confirmation: no writes occurred

No sale, payment, receipt, stock movement, audit record, or inventory quantity write exists in this change. Cart state is in-memory React state; there are no POST/PUT/RPC-write calls, no server actions, and no new database function. The only database interaction is the pre-existing `listProducts()` read.

## 9. Confirmation: migrations, database, deployment, and credentials untouched

No migration was created, edited, or applied. No RLS policy, grant, trigger, function, schema, environment variable, or project configuration was changed. Nothing was deployed, staged, committed, pushed, or discarded. No secrets were printed or exposed.

## 10. Preservation confirmation

Branch `phase-1.5-final-review`, HEAD `c3b0f33` (unchanged). Final `git status --short` shows exactly the pre-existing 27 entries (3 modified tracked files, all M1/M2/M3/S-1 files, reports, screenshots, tests, and the 2 unapplied M2 migrations) **plus only the POS-1 additions**: modified `src/app/pos/page.tsx`, new `src/components/pos/` (3 files), new `src/lib/pos/cart.ts`, and new `tests/pos-cart.test.ts` / `tests/pos-routes.test.ts`. All M1, M2, M3, and S-1 work is intact.

**STOP.** POS-1 is complete for review. POS-2 (sale confirmation) was not started.
