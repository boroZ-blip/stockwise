# M1 — Inventory Read Surface Report

**Milestone:** Phase 2, M1 (read-only Inventory surface)
**Baseline:** branch `phase-1.5-final-review`, HEAD `c3b0f33e371ab1ffd8a1c196a8b9ff80796fcb07` (1 commit ahead of `origin/phase-1.5-final-review`)
**Date of run:** 2026-12-05
**Working tree at start:** clean except prior untracked reports (`implementation-planning/phase-1.5/*`, `implementation-planning/phase-2/`) and the readiness assessment, all preserved untouched.

Every finding below is labelled **Verified** (read or executed in this run), **Derived** (reasoned from verified material), **Assumption** (recorded judgement call) or **Unresolved** (open, blocked, or needing a decision).

---

## 1. Files changed

Two tracked files modified, nine new source/test files, plus this report and four screenshots. Nothing staged, committed or pushed.

| File | Change | Lines |
| --- | --- | --- |
| `src/app/inventory/page.tsx` | replaced `ModulePlanned` placeholder with the real list route | 67 |
| `src/components/figma-icons.tsx` | added `SearchIcon` from the exported `icon-search.svg` | +8 |
| `src/lib/inventory/model.ts` | **new** — types, row mapping, low-stock rule, name search, peso/quantity formatting | 164 |
| `src/lib/inventory/queries.ts` | **new** — RLS-scoped `listProducts` / `getProduct` | 66 |
| `src/components/inventory/product-status.tsx` | **new** — In Stock / Low Stock pill | 33 |
| `src/components/inventory/product-list.tsx` | **new** — `"use client"` search + rows | 100 |
| `src/components/inventory/product-detail.tsx` | **new** — read-only detail cards | 81 |
| `src/app/inventory/loading.tsx` | **new** — route loading skeleton | 17 |
| `src/app/inventory/[productId]/page.tsx` | **new** — read-only detail route | 88 |
| `src/app/inventory/[productId]/not-found.tsx` | **new** — product 404 state | 19 |
| `tests/inventory.test.ts` | **new** — 21 unit/render tests | 222 |
| `tests/inventory-routes.test.ts` | **new** — 9 route tests | 164 |
| `implementation-planning/phase-2/screenshots/*.png` | **new** — four list evidence captures | — |

`git diff --stat` for tracked files:

```
 src/app/inventory/page.tsx     | 54 +++++++++++++++++++++++++++++++++---------
 src/components/figma-icons.tsx |  8 ++++++++
 2 files changed, 51 insertions(+), 11 deletions(-)
```

**Untouched (Verified by `git status`):** `supabase/` (no migration, policy or grant change), `.env.local`, `src/app/dashboard/*`, `src/components/app-nav.tsx`, `src/components/app-shell.tsx`, `src/app/login/*`, `src/app/more/*`, `src/lib/auth/*`, RDR/ERD/UML PDFs, `design-reference/`, and every prior report and screenshot.

---

## 2. Routes implemented

| Route | Type | Behaviour |
| --- | --- | --- |
| `/inventory` | Server component, dynamic data | Signs in → permission gate → product list, name search, empty / error / loading states |
| `/inventory/[productId]` | Server component, dynamic segment | Identity-key lookup → read-only detail, inline error card, `notFound()` for malformed or missing ids |
| `/inventory` loading | `loading.tsx` | `aria-busy` skeleton while the server query resolves |
| `/inventory/[productId]` not found | `not-found.tsx` | 404 state with a route back to Inventory |

**Verified:** `curl http://127.0.0.1:49982/inventory` without a session returns `307` to `/login?next=%2Finventory`, so the existing session gate still runs before any product read.

---

## 3. Actual product fields used

Read directly from `product` in `supabase/migrations/20261204130000_initial_schema.sql` (Verified):

| Column | Type | M1 use |
| --- | --- | --- |
| `product_id` | `bigint generated always as identity` PK | resolution and list links |
| `product_name` | `text not null` | primary label, search term |
| `brand_name` | `text` nullable | secondary line |
| `variant` | `text not null` | secondary line |
| `selling_price` | `numeric(10,2)` nullable | list + detail |
| `cost` | `numeric(10,2)` nullable | detail, `product.manage` holders only |
| `recorded_quantity` | `integer not null` | "N in stock", Current Stock, status |
| `low_stock_level` | `integer not null` | status comparison, detail threshold |
| `supplier` | `text` nullable | detail, `product.manage` holders only |

No column was added, renamed or invented. No timestamp, movement, price-history or reorder field is used, because the approved model has none of those on `product`.

**Null handling (Verified in code, tested):** a missing `selling_price`, `cost` or `supplier` renders `—`; a row missing the `NOT NULL` quantity or level is dropped from the result rather than displayed as `0` (`tests/inventory.test.ts` → "drops a row whose NOT NULL quantity is missing rather than inventing 0").

---

## 4. Data-access approach

- `src/lib/inventory/queries.ts` reuses the existing `createClient()` from `src/lib/supabase/server.ts` — the cookie-bound anon client. No second Supabase client, no service-role key, no direct HTTP call to Supabase.
- Two reads only: `select(...)` on `public.product`, ordered by `product_name`, and `.eq("product_id", …).maybeSingle()` for detail. No `insert`, `update`, `delete`, `rpc` or `upsert` appears in the new code.
- `product_select_active_account` (`20261204130400_rls_policies.sql`) remains the authority for row visibility; the page's `requireAccount()` + `can(role, "product.view")` gate is a UX guard, not the security boundary.
- Only list-needed columns are selected at the query level; the client component receives `ProductSummary` values that physically exclude `cost` and `supplier`, so those values never cross into the browser bundle or the RSC payload for the list.
- Search runs in memory over the already-fetched, RLS-scoped set (`filterProductsByName`). **Derived:** the RDR §1.3.1 store profile (single branch, tens of products) makes this safe; no pagination was added and no requirement meaning changed.
- Detail metadata is static (`title: "Product Details"`), so the page does not read the product twice.

---

## 5. Role and authorization verification

| Role | `product.view` | List | Detail | Cost / threshold / supplier |
| --- | --- | --- | --- | --- |
| Owner | Yes (Verified in `src/lib/auth/roles.ts`) | Yes | Yes | Yes |
| Manager | Yes | Yes | Yes | Yes |
| Cashier | Yes | Yes | Yes | Omitted |
| Inventory Staff | Yes | Yes | Yes | Yes |

- **Verified:** `product_select_active_account` permits `select` to any row whose account is active, so it does not contradict `product.view` being held by all four roles. No conflict between the matrix and RLS was found, so no permission was broadened or narrowed.
- **Verified:** `insert`/`update` on `public.product` remain gated by `can_manage_products()` and there is still no `DELETE` policy; M1 adds no grant and no policy.
- **Derived / documented decision:** the detail screen withholds `cost`, `low_stock_level` and `supplier` from roles without `product.manage`, following NFR-033 and the readiness report's default pending U-2. This is presentation-level omission; it is **not** claimed as a data boundary, because RLS returns those columns to every active account. Recorded as an open item for the owner (see §10).
- **Verified:** `tests/inventory.test.ts` asserts all four roles hold `product.view`, that only Owner/Manager/Inventory Staff hold `product.manage`, and that Inventory Staff and Cashier still cannot change prices (`product.price.change`, FR-015/BR-05).
- **Verified:** no role gained a write permission; the known product-change authorization gap and the direct `recorded_quantity` update path are untouched.

---

## 6. Figma references used

- **I01 Inventory list** — search field at the top of content, white rows on the shell background, product name over "Brand • Variant", right-aligned price, status pill and "N in stock".
- **I02 Product details** — identity block, Current Stock, status pill, Product Information rows (Selling Price, Cost, Low-Stock Threshold, Supplier), back to Inventory.
- Tokens reused unchanged: `shell`, `surface`, `line`, `ink`, `body`, `muted`, `brand`, `chip`, `success`/`warning` with soft tints, and the existing 2 px focus ring.
- `SearchIcon` was bound in `src/components/figma-icons.tsx` from the exported `design-reference/figma/assets/icons/icon-search.svg` (20×20, 1.67 stroke, `currentColor`).

**Documented deviations (Assumption):**
1. I01's filter chip and "+" button are **not** rendered — they would be dead controls in a milestone with no filtering or creation.
2. I02's "Record Stock" and "Edit Product" actions are **not** rendered — explicitly out of scope, and the brief forbids adjustment entry points.
3. The back link sits at the top of the detail content instead of in the shell header, so `AppShell` stays byte-identical for every other module (I02 draws a centred header title; the shell's `title/subtitle` API is shared).

---

## 7. Loading, empty, error and not-found behaviour

| State | Behaviour | Evidence |
| --- | --- | --- |
| Loading | `loading.tsx` renders a `max-w-[390px]` skeleton with `aria-busy="true"` and an `sr-only` "Loading inventory…" | code + same pattern as `dashboard/loading.tsx` |
| Empty dataset | "No products yet — There are no product records to show yet. Nothing is created from this screen." | **Verified** in the browser (the cloud database has 0 product rows) and in `tests/inventory-routes.test.ts` |
| Empty search result | `role="status"` message naming the query, plus a "Clear search" button that restores the list | `tests/inventory.test.ts` + route render |
| Query error (list) | "Inventory unavailable" card stating that no stock figures are shown, with a "Try again" link to `/inventory`. No rows, no counts | route test asserts absence of " in stock" |
| Query error (detail) | "Product unavailable" card with "Back to Inventory"; no partial product data | route test asserts absence of "Current Stock" |
| Malformed id (`/inventory/abc`) | `notFound()` before any query | route test asserts `getProduct` is not called |
| Missing product (`/inventory/999999`) | `notFound()` → product 404 page with "Back to Inventory" | route test |

No fake rows, no seeded products and no fallback counts exist anywhere in the new code.

---

## 8. Tests and results

Framework: the existing Vitest setup (`tests/**/*.test.ts`, node environment, `@` → `src`). No new dependency.

| Command | Result |
| --- | --- |
| `npm test` | **Pass** — 5 files, 55 tests (was 4 files / 46 before the route suite; 25 tests existed before M1, M1 adds 30) |
| `npm run typecheck` | **Pass** — `tsc --noEmit`, no output |
| `npm run lint` | **Pass** — `eslint`, no output |
| `git diff --check` | **Pass** — no whitespace errors (only Git's `LF will be replaced by CRLF` notices on Windows) |

Coverage mapped to the brief's acceptance list:

- **List / empty / error / populated:** `tests/inventory-routes.test.ts` renders the real page component with the session and query module mocked; asserts "No products yet", "Inventory unavailable", and real values (`Vape Device X`, `₱1,250`, `12 in stock`, `href="/inventory/7"`).
- **Search:** case-insensitive, whitespace-trimmed, empty query returns the full set in original order, non-matching query returns `[]`, and the matcher is name-only (brand/variant are not searched).
- **Low stock:** `<`, `=` and `>` boundaries; `0 <= 0` counts as low; non-finite values never invent a state.
- **Missing values:** `null` price/quantity format to `—`; a row without its `NOT NULL` quantity is not rendered as `0`.
- **Detail:** valid product renders; non-numeric and nonexistent ids reach `notFound()`; query failure shows the safe error card; the rendered markup contains no `<button>`, "Edit" or "Delete".
- **Authorization:** all four roles read; Cashier sees Selling Price only; Manager sees Cost, Low-Stock Threshold and Supplier; the permission assertions listed in §5.

**Not executed:** `next build` — it would rewrite `.next` under the running dev server, which the brief forbids disturbing.

---

## 9. Screenshots / browser evidence

The existing dev server on `127.0.0.1:49982` was reused (never stopped, replaced or restarted). Captured through the signed-in tab at all four required sizes:

- `screenshots/i01-inventory-empty-360x800.png`
- `screenshots/i01-inventory-empty-390x844.png`
- `screenshots/i01-inventory-empty-1280x800.png`
- `screenshots/i01-inventory-empty-1440x900.png`

What the captures show (**Verified**): the real route renders inside the unchanged shell — 24 px "Inventory" title, subtitle, the empty-state card inset 16 px, the five-tab navigation, the 390 px column centred with side borders from 1280 px up, and no dead add button. No console error and no failed request appeared on `/inventory`.

**Not visually verified — blocked (see §10):** the populated list and the detail route. There are no product rows, and this dev server cannot render *any* dynamic segment.

---

## 10. Known limitations

1. **Dynamic routes fail in this dev-server session (Unresolved, environmental).** `GET /inventory/1` and `/inventory/999999` return 500 with `WorkerExitError: Next.js static paths worker exited with code: 3221225794 and signal: null` (`__getStaticPaths` → `next-dev-server.js:544`). A trivial throwaway route `src/app/zz-probe/[id]/page.tsx` (created for the diagnosis, then deleted) failed identically, which isolates the cause to Next 16.5.0's dev static-paths child process on this Windows host, not to the inventory code. Restarting the dev server would likely clear it, which the brief forbids me from doing, so the detail route is verified by route tests rather than by screenshot. **Action for the owner:** restart `npm run dev`, then open `/inventory/1` — if the route renders, nothing further is needed; if the worker error returns, it is a Next/Windows environment issue to fix separately from M1.
2. **No product rows exist (Verified).** The cloud database contains only roles and payment methods, and Phase 1 probe rows were cleaned up. The populated list and detail cannot be shown without a forbidden data write, so they are covered by render and route tests only. No sample data was inserted.
3. **Cost/threshold/supplier visibility is a presentation rule (Assumption).** Until U-2 is decided, RLS still returns those columns to every active account; the UI omission is not a security boundary.
4. **No pagination (Derived).** Local filtering assumes tens of products. If the catalogue ever grows into the thousands, the list query needs paging and a server-side name filter; that is a Phase 2+ decision, not silently added here.
5. **Detail page metadata is static.** The tab title is "Product Details" for every product; a per-product title would need a second read or `generateMetadata`, deliberately deferred.
6. **Search matches the product name only**, as the brief specifies; brand and variant are not searchable.

---

## 11. Confirmation: no schema, RLS, Auth or environment changes

- **Verified:** no file under `supabase/` changed — no migration, table, column, function, trigger, policy or grant. No `supabase start`, no `db push`, no migration run, no Supabase setting touched.
- **Verified:** `src/lib/auth/*`, `src/types/database.ts`, `.env.local`, `vercel.json`, `next.config.ts` and `package.json`/lockfile are unchanged. No Auth, role, session or environment change.
- **Verified:** no privileged credential was added to source, client code or a bundle; the new code imports only the existing cookie-bound server client. No service-role key in any new file (grep of the new directories finds no `SERVICE_ROLE`).
- **Verified:** no database write of any kind was executed during implementation or testing (all tests mock the query layer; the browser was used signed-in but read-only).
- **Verified:** the readiness assessment, all nine `phase-1.5` reports and the existing visual-QA screenshots are unchanged and still untracked.

---

## 12. Final Git status and exact change summary

Branch `phase-1.5-final-review`, HEAD `c3b0f33e371ab1ffd8a1c196a8b9ff80796fcb07`. Nothing staged, committed, pushed or deployed; no history or Git configuration changed.

```
 M src/app/inventory/page.tsx
 M src/components/figma-icons.tsx
?? src/app/inventory/[productId]/
?? src/app/inventory/loading.tsx
?? src/components/inventory/
?? src/lib/inventory/
?? tests/inventory.test.ts
?? tests/inventory-routes.test.ts
?? implementation-planning/phase-2/
?? implementation-planning/phase-1.5/… (nine pre-existing reports and screenshots, preserved)
```

Net new implementation: 2 tracked files touched (+51/−11), 8 new source files and 2 new test files — 1,021 lines across the files in §1, of which 386 lines are tests. `/inventory` now reads real product records through the existing RLS-scoped server client, filters by name in memory, applies the approved at-or-below low-stock rule, and links to a read-only `/inventory/[productId]` that shows recorded values only, 404s unknown ids, and offers no write action.

**Awaiting explicit approval before staging, committing, pushing or deploying.**
