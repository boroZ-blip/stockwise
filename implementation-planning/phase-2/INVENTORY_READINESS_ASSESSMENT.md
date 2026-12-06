# STOCKWISE — Phase 2, Step 1: Inventory Management Readiness Assessment

**Date:** 2026-12-05 (local, UTC+08:00)
**Scope:** inspection and planning only. No application source, approved document, database object, policy, credential, environment variable or deployment setting was changed.
**Repository state assessed:** branch `phase-1.5-final-review`, HEAD `c3b0f33e371ab1ffd8a1c196a8b9ff80796fcb07`, one commit ahead of `origin/phase-1.5-final-review`.
**Only file written:** this report.

**Evidence labels used throughout**

| Label | Meaning |
| --- | --- |
| **Verified** | Read directly from repository source, Git output, a migration file, an approved PDF, or a command result in this assessment |
| **Derived** | Follows deterministically from verified facts (SQL semantics, cascade of constraints, arithmetic) |
| **Assumption** | Plausible reading not confirmed by the approved documents |
| **Unresolved** | Requires a product/requirements decision; deliberately not decided here |
| **Blocker** | Prevents safe implementation of the affected scope until resolved |

**Important limitation recorded up front.** Remote migration *history* was queried read-only and matched the five local files. Live catalog introspection (columns, constraints, policies as deployed) was **not** repeated after a credential-handling incident during this assessment; every database statement below therefore comes from the committed migration source, which the project treats as the schema of record. See §8, finding **S-1**.

---

## 1. Current repository and deployment baseline

### 1.1 Git

| Item | Value | Evidence |
| --- | --- | --- |
| Repository root | `C:/Users/iancr/Desktop/AppDev` | **Verified** |
| Branch | `phase-1.5-final-review` | **Verified** |
| HEAD | `c3b0f33e371ab1ffd8a1c196a8b9ff80796fcb07` — `fix(ui): preserve approved Stockwise visual and keyboard corrections` | **Verified** |
| Upstream | `origin/phase-1.5-final-review` at `3b07734`; local **ahead 1** | **Verified** |
| Tracked modifications | none (`git diff` empty apart from line-ending notices) | **Verified** |
| Staged | none | **Verified** |
| Untracked | the nine Phase 1.5/Stage 2 report artifacts and `screenshots/visual-qa/` (31 PNGs) — preserved, not committed | **Verified** |

Latest committed changes (**Verified**):

```
c3b0f33 fix(ui): preserve approved Stockwise visual and keyboard corrections   (7 files, +227/−13)
3b07734 fix(config): align Supabase email auth and document Vercel access
578f0c5 docs(supabase): record rebuild under the new account
9128062 docs(supabase): add account transition audit and preservation inventory
```

The Stage 2/2.1/2.2 source changes are committed locally but **not pushed**, so the published preview does not contain them (§1.4).

### 1.2 Application structure (Verified)

```
src/app/
  layout.tsx, page.tsx, globals.css, loading.tsx, error.tsx, not-found.tsx
  login/{page.tsx, login-form.tsx, actions.ts}
  access-recovery/{page.tsx, recovery-form.tsx, actions.ts}
  dashboard/{layout.tsx, page.tsx, loading.tsx}
  inventory/page.tsx          ← placeholder
  pos/page.tsx                ← placeholder
  reports/page.tsx            ← placeholder
  more/page.tsx
  unauthorized/page.tsx
src/components/
  app-shell.tsx (client, scroll container, keyboard hook)
  app-nav.tsx (client, five fixed tabs)
  access-restricted.tsx, module-planned.tsx, figma-icons.tsx
  ui/{button.tsx, submit-button.tsx, input.tsx, card.tsx}
src/lib/
  auth/{roles.ts, routes.ts, session.ts}
  supabase/{client.ts, server.ts, proxy.ts}
  env.ts
src/proxy.ts
src/types/database.ts
supabase/migrations/  (5 files)
scripts/{seed-test-users.mjs, verify-phase1.mjs}
tests/{roles.test.ts, routes.test.ts, button-geometry.test.ts}
```

There is **no** `products`, `inventory/[id]`, `stock-movement`, `count` or `adjustment` route, no server action that touches `product` or `stock_movement`, and no query against any inventory table anywhere in `src/` (**Verified** by full-tree inspection).

### 1.3 Existing routes (Verified)

| Route | Type | Access rule | Behaviour today |
| --- | --- | --- | --- |
| `/login` | public | signed-out only (proxy redirects signed-in users to `/dashboard`) | email/password sign-in |
| `/access-recovery` | public | — | requests a Supabase recovery email |
| `/` | public | redirects to dashboard or login | — |
| `/dashboard` | protected | `requireAccount` | D01 shell, placeholder metrics, permission-filtered quick actions |
| `/inventory` | protected | `requireAccount` + `can(role, "product.view")` | `ModulePlanned` card, or `AccessRestricted` |
| `/pos` | protected | `requireAccount` + `can(role, "sale.record")` | `ModulePlanned`, or `AccessRestricted` |
| `/reports` | protected | `requireAccount` + `can(role, "report.view")` | `ModulePlanned`, or `AccessRestricted` |
| `/more` | protected | `requireAccount` | account card, Phase 2 notice, working sign-out |
| `/unauthorized` | public-ish | — | no-account / deactivated / wrong-role message |

All five authenticated prefixes are listed in `PROTECTED_PREFIXES` (`src/lib/auth/routes.ts`), so the proxy redirects anonymous visitors before any page renders (**Verified**).

### 1.4 Tests and quality gates (Verified)

```
$ npm test
 ✓ tests/routes.test.ts        (8 tests)
 ✓ tests/roles.test.ts         (10 tests)
 ✓ tests/button-geometry.test.ts (7 tests)
 Test Files  3 passed (3)
      Tests  25 passed (25)
```

The suite is pure-logic and server-render only; the Vitest environment is `node`, with no DOM and **no database**. There is no test that exercises a query, a policy, a trigger or a business function.

### 1.5 Supabase configuration (no secret values read or reproduced)

| Item | Value | Evidence |
| --- | --- | --- |
| CLI project id in `supabase/config.toml` | `stockwise`, PostgreSQL 17 | **Verified** |
| Auth config in repo | `enable_signup = false`, email confirmations off, site URL `http://localhost:3000` | **Verified** |
| Linked cloud project | the Stockwise project recorded in `supabase/.temp/project-ref` | **Verified** |
| Local migrations | 5 files (`…130000`, `…130200`, `…130400`, `…130600`, `…140000`) | **Verified** |
| Remote migration history | all 5 versions present and matching local | **Verified** (read-only `supabase migration list --remote`) |
| Local environment file | `.env.local` exists, is gitignored (`.gitignore:63 .env*`), and defines the two public Supabase values plus service-role key, DB password and test-user password | **Verified** (names only) |
| Business rows seeded | none — migrations insert only the 4 roles and 2 payment methods; no product, movement, count or adjustment rows exist in any migration or `seed.sql` | **Verified** |

Consequence: the cloud database is structurally ready but **contains no product data**. Any inventory screen will render an empty state until product rows exist.

### 1.6 Vercel linkage (read-only)

| Item | Value | Evidence |
| --- | --- | --- |
| Local linkage file | `.vercel/project.json` → project name `stockwise`, project and org IDs present | **Verified** |
| Project repository linkage | recorded as connected to `boroZ-blip/stockwise` in the Phase 1.5 recovery verification | **Verified at that time; not re-queried now** |
| Deployment protection / env vars / domains | untouched; not inspected in this assessment | not re-verified |
| Last verified preview | `dpl_C95tvQfU6Uxp8xHEJDjoAdbd6Qfx`, READY, built from `3b07734` | **Per the Phase 1.5 recovery report; not re-queried** |
| Production deployment | none exists | per the same report |
| Divergence | HEAD is one commit (`c3b0f33`) ahead of the deployed commit | **Verified** |

**Derived:** the live preview does not contain the Stage 2/2.1/2.2 fixes. Any Phase 2 review on the preview URL would show the pre-fix build until the branch is pushed and redeployed — a decision for the owner, not an implementation blocker.

---

## 2. Authoritative documents located

All three approved baselines are committed at `b3e5b56` and unmodified since (**Verified** by `git log` and by their absence from every diff).

| Document | File | Version / identity | Commit |
| --- | --- | --- | --- |
| Requirements Definition Report | `Stockwise_Requirements_Definition_Report.pdf` | **V1.0 Final (corrected 2026-09-15)**, 36 pages, FR-001…FR-114, NFR-001…NFR-047, BR-01…BR-13, Appendix D clarifications 1–7 | `b3e5b56` |
| Approved ERD | `ERD_Documentation.pdf` | **V1.1**, 2026-12-04, 20 entities, REL-01…REL-29, assumptions G-1…G-27, open questions Q-A…Q-N, P-1…P-4 | `b3e5b56` |
| Approved UML | `UML_DocumentationFinal.pdf` | **V1.0**, revised edition 2026-12-04, 7 diagrams, traceability FR-001…FR-114 | `b3e5b56` |
| Figma reference | `design-reference/figma/` (43 frames, 31 icons, 4 metadata docs) | exported 2026-12-04, 2× PNG | `eee6070` |

Supporting implementation-planning documents consulted (**Verified**, all committed):

| Document | Commit | Why it matters here |
| --- | --- | --- |
| `phase-0-audit/IMPLEMENTATION_ARCHITECTURE.md` | pre-Phase 1 | prescribes `SECURITY DEFINER` transaction functions, RLS posture, server-action layout |
| `phase-0-audit/OPEN_DECISIONS_AND_RISKS.md` | pre-Phase 1 | records Q-A…Q-N as undecided and forbids inventing rules |
| `phase-0-audit/PHASE_1_IMPLEMENTATION_PLAN.md` | pre-Phase 1 | plan milestones M0–M6; **M5 was “Product & inventory vertical slice”** |
| `phase-1/DATABASE_MIGRATION_REPORT.md` | `30b927e` | ERD→SQL mapping, constraint list, open decisions preserved |
| `phase-1/RLS_POLICY_REPORT.md` | `30b927e` | policy matrix and the 32 live checks from Phase 1 |
| `phase-1/PHASE_2_RECOMMENDATION.md` | `30b927e` | proposed Phase 2 order beginning with a write-architecture proof |
| `phase-1.5/PHASE_2_READINESS.md` | `fc36233` | recommends M1 write proof, then inventory UI |
| `phase-1.5/FIGMA_VS_IMPLEMENTATION_REVIEW.md` | `fc36233` | screen-by-screen visual comparison |
| `design-reference/figma/metadata/FIGMA_FRAME_INVENTORY.md` | `eee6070` | I01–I08 frame/node/screenshot map |

### 2.1 Requested “Module 1” and “Module 2” documents — not present

**Verified:** no document in the repository is titled or identified as a *Module 1 implementation scope and workflow* document or a *Module 2 logical data model* document. A repository-wide search for “Module 1 / Module 2 / module one / module two” returned no matches, and no file name or heading uses that vocabulary.

The closest authoritative equivalents are therefore:

| Requested artefact | Closest document in the repository | Gap |
| --- | --- | --- |
| Module 1 implementation scope and workflow | RDR §1.2.1 (V1 scope), §3.1.2–§3.1.6, UML §4.4 (`activity_stock_flow`), `phase-0-audit/PHASE_1_IMPLEMENTATION_PLAN.md` M5 | No document states a per-module scope, workflow or delivery boundary; the “module” framing does not exist in the approved set |
| Module 2 logical data model | `ERD_Documentation.pdf` V1.1 §4 (entity dictionary), §6 (relationships), §7 (M:N resolutions), and its SQL realisation in `supabase/migrations/20261204130000_initial_schema.sql` | No “Module 2” logical model exists; the ERD covers the whole system, not a per-module model |

**Assessment:** this is a documentation-naming gap, not a missing requirement. Work can proceed from the RDR/ERD/UML, but if the course or owner expects named Module 1/Module 2 deliverables, those documents must be produced separately. This assessment does not invent them.

---

## 3. Existing Inventory-related routes and components

### 3.1 The only route (Verified)

`src/app/inventory/page.tsx` is a server component that:

1. calls `requireAccount()` (authentication + active status);
2. renders `AppShell` with the title “Inventory”;
3. renders `<ModulePlanned>` when `can(role, "product.view")`, otherwise `<AccessRestricted>`;
4. reads **no table at all** — the file comment states this explicitly, so nothing here exposes business data.

`ModulePlanned` renders a card with a “Phase 2” chip and the copy “Product records, stock movements and stock counts are not built yet…”.

**Derived consequences:** there is no product list, no detail view, no create/edit form, no movement form, no count, no adjustment, no search, no filter, no pagination and no low-stock surface. The Inventory tab is a truthful placeholder, not a partial feature.

### 3.2 Reusable components available (Verified)

| Component | Location | Reusability for inventory |
| --- | --- | --- |
| `AppShell` | `src/components/app-shell.tsx` | header (title/subtitle/action slot), `<main>` scroll container, keyboard scrolling, F-1 guard — reusable as-is |
| `AppNav` | `src/components/app-nav.tsx` | fixed five tabs, active state, inset focus ring — reusable as-is |
| `Button` / `buttonClasses` / `SubmitButton` | `src/components/ui/` | 54 px default, 52 px auth height, three variants — reusable for form actions |
| `Input` | `src/components/ui/input.tsx` | label + 48 px field + hint + `aria-invalid` styling — reusable for text fields; **no** numeric, currency or date variant |
| `Card` | `src/components/ui/card.tsx` | bordered surface with optional title/description/action |
| `ModulePlanned` | `src/components/module-planned.tsx` | the placeholder being replaced |
| `AccessRestricted` | `src/components/access-restricted.tsx` | role restriction card |
| `figma-icons` | `src/components/figma-icons.tsx` | exported vectors including package, package-plus, plus, minus, search, filter, calendar, checklist, stock-received, adjustment, damaged, missing, count-completed, success-check, warning, alert, chevron-left |
| Tokens | `src/app/globals.css` | `sw/*` colours, Inter, 2 px focus ring, VQ-07 invalid-focus rule |

### 3.3 Components the inventory screens need but do not have (Verified absence)

Back/`Top Chrome` header with chevron (`AppShell` has no back control), `Bottom Action Bar`, paired action row, search field with leading icon, filter control, product list row, status pill variants (In Stock / Low Stock / Discrepancy / No Discrepancy), metric pair card, warning banner, segmented movement-type selector, numeric/currency field, date field, conditional field group, count row with two quantity columns, adjustment summary + authorization notice.

**Assessment:** these are presentational additions built from existing tokens and icons; none requires a new dependency or a second design system.

---

## 4. Existing database support

Source of record: the committed migrations (§1.5). All statements below are **Verified** from SQL unless marked otherwise.

### 4.1 Product (A)

```sql
create table public.product (
  product_id        bigint generated always as identity primary key,
  product_name      text not null,
  brand_name        text,
  variant           text not null,
  selling_price     numeric(10,2),
  cost              numeric(10,2),
  recorded_quantity integer not null,
  low_stock_level   integer not null,
  supplier          text
);
create index product_name_idx on public.product (lower(product_name));
```

| Capability | Database | Application | Assessment |
| --- | --- | --- | --- |
| View products | supported (`select` for any active account) | **not implemented** | read path is ready |
| Create product | supported (`product_insert_managers` + `grant insert`) | **not implemented** | write path exists but is unaudited and unvalidated (§4.5) |
| Edit product | supported (`product_update_managers` + `grant update`) | **not implemented** | same |
| Identification | identity `product_id` only; **no** SKU/code/barcode column | — | consistent with ERD; any human-readable code is **Unresolved** (Q-B) |
| Categorisation | **no** category/type column | — | not modelled; RDR/ERD never name a category. Must not be invented |
| Variants | one row per sellable variant (`variant` NOT NULL, assumption G-1 / BR-01) | — | single-row-per-variant model is implemented |
| Activation / deactivation | **no** product status flag | — | only *account* deactivation exists (FR-008/009). Product activation is **not approved** and not modelled |
| Price / cost | nullable `numeric(10,2)` | — | FR-023 requires storing them; nullability is inherited from the ERD (no NOT NULL drawn) |
| Required attributes | `product_name`, `variant`, `recorded_quantity`, `low_stock_level` are NOT NULL | — | a create form must collect initial quantity and threshold |

**Important:** `brand_name`, `selling_price`, `cost` and `supplier` are nullable, while the Figma add-product form draws all of them. Which of them are required at save time is **Unresolved**; the schema does not force the answer.

### 4.2 Inventory records (B)

The approved model has **no separate inventory table** — quantity is a product attribute (ERD G-2: “`low_stock_level` and `recorded_quantity` as Product attributes; quantity history carried by StockMovement records”).

| Capability | Database | Application | Assessment |
| --- | --- | --- | --- |
| View current stock | `product.recorded_quantity` (NOT NULL) | **not implemented** | FR-031 satisfiable with a plain select |
| Variant-level tracking | per-variant product row | **not implemented** | FR-024/BR-01 satisfiable |
| Low-stock threshold | `product.low_stock_level` (NOT NULL) | **not implemented** | FR-044/BR-02 satisfiable |
| Low-stock comparison | derived predicate `recorded_quantity <= low_stock_level` (FR-046 “at or below”) | — | **Derived**; no view/index; fine at 30–50 products |
| Quantity visibility | readable by every active account | — | see §5.3 for the cost/price sensitivity question |
| Creating/updating quantity | only via `UPDATE product.recorded_quantity` | — | **no** movement, no audit, no attribution (§4.5) |
| Negative stock prevention | not a constraint; schema comment says “prevented behaviorally (BR-04)” | — | BR-04 covers **sales** only; movement-driven negative stock is **Unresolved** |

### 4.3 Stock movements (C)

```sql
create table public.stock_movement (
  movement_id       bigint generated always as identity primary key,
  product_id        bigint not null references public.product,
  sale_id           bigint references public.sale,
  movement_type     text not null,
  quantity          integer not null,
  movement_datetime timestamptz not null,
  reason            text,
  supplier          text,
  purchase_cost     numeric(10,2),
  reference_number  text,
  recorded_by       uuid not null references public.user_account,
  constraint stock_movement_type_known
    check (movement_type in ('received','damaged','missing','adjustment','sale')),
  constraint stock_movement_sale_link
    check ((movement_type = 'sale') = (sale_id is not null)),
  constraint stock_movement_adjustment_reason
    check (movement_type <> 'adjustment' or reason is not null),
  constraint stock_movement_received_details
    check (movement_type <> 'received'
           or (supplier is not null and purchase_cost is not null and reference_number is not null))
);
create index stock_movement_product_idx on public.stock_movement (product_id, movement_datetime desc);
```

| Question | Finding | Label |
| --- | --- | --- |
| Movement types supported | exactly five: `received`, `damaged`, `missing`, `adjustment`, `sale` | **Verified** |
| Which records represent changes | `stock_movement` rows; `product.recorded_quantity` holds the current value | **Verified** |
| Relationship to product | `product_id` NOT NULL FK, `ON DELETE RESTRICT`, indexed with time | **Verified** |
| Relationship to sale | `sale_id` present exactly when type is `sale` | **Verified** |
| Relationship to adjustment | **none** — no FK either way (REL-18 is drawn but not enforceable in the current schema) | **Verified** |
| Adjustments supported | record type exists; **writes are closed**; requires `reason`; no UI/action | **Verified** |
| Movement history display | readable by active accounts, indexed for per-product time order; **no screen** (Figma R05 is a report) | **Verified** |
| Movement creation | **no INSERT policy, no INSERT grant, no RPC** → no client or server path in the current app can create a movement | **Verified** |
| Quantity direction | `quantity` is a plain integer; the ERD calls it a “signed change” but no source states the sign convention per type | **Unresolved (B-3)** |
| Adjustment reasons | free-text `reason`; no enumerated reason list, no approval link | **Verified** (must not invent a list) |

### 4.4 Counts and adjustments

```sql
inventory_count(count_id, count_date date not null, recorded_by uuid not null)
count_line(count_line_id, count_id fk, product_id fk, system_quantity integer,
           counted_quantity integer not null,
           difference integer generated always as (counted_quantity - system_quantity) stored)
inventory_adjustment(adjustment_id, count_line_id fk null, reason text not null,
                     authorized_by uuid not null)
```

| Finding | Label |
| --- | --- |
| Session → lines structure matches ASSUMPTION G-9; `difference` is generated and stored (FR-034) | **Verified** |
| `system_quantity` is nullable → `difference` becomes NULL when the snapshot is omitted | **Verified**; **Derived**: any count RPC must write the snapshot |
| `(count_id, product_id)` uniqueness is **not** enforced (the ERD marks it a design recommendation, not a drawn constraint) → duplicate lines per product are possible | **Verified**; **Unresolved (B-7)** |
| `inventory_adjustment.count_line_id` is nullable, so an adjustment outside a count is representable | **Verified** |
| No link from `inventory_adjustment` to the movement it is “recorded as” | **Verified**; **Unresolved (B-4)** |
| Counts and adjustments have **no write path** (no policy, no grant, no function) | **Verified** |

### 4.5 The write surface — the central finding

**Verified** from the privilege and policy migrations:

| Table | SELECT | INSERT | UPDATE | DELETE |
| --- | --- | --- | --- | --- |
| `product` | all active accounts | Owner / Manager / Inventory Staff | Owner / Manager / Inventory Staff | none |
| `stock_movement` | all active accounts | **none** | **none** | none |
| `inventory_count` | all active accounts | **none** | **none** | none |
| `count_line` | all active accounts | **none** | **none** | none |
| `inventory_adjustment` | Owner / Manager | **none** | **none** | none |
| `authorization` | Owner / Manager | **none** | **none** | none |
| `audit_log` | Owner / Manager | **none** | blocked by trigger | blocked by trigger |

Table privileges reinforce this: `grant select` on product/movement/count/count-line, plus `grant insert, update on public.product` and sequence usage. Nothing else in the inventory domain is writable.

**Derived consequences — three real integrity gaps:**

1. **Quantity can be changed without a movement or audit.** `product_update_managers` plus `grant update on product` lets an Owner, Manager or Inventory Staff member set `recorded_quantity` to any integer directly through PostgREST. No `stock_movement` row, no `audit_log` row and no `recorded_by` attribution is produced. FR-032 (update quantity when sale/movement recorded), FR-043 (attribute each movement) and FR-096 (audit of controlled actions) are therefore **not enforceable** for quantity changes today. This is a **Blocker (B-1)** for any milestone that exposes product editing or a quantity field.
2. **Price/cost can be set freely on INSERT.** `enforce_price_change_authorization` is a `BEFORE UPDATE` trigger only. Inventory Staff hold `product_insert_managers`, so they can **create** a product with any `selling_price`/`cost`. FR-015/BR-05 speak of staff *changing* price/cost; whether initial price setting is a “price change” is **Unresolved (B-2)**, but the current asymmetry (blocked on update, allowed on insert) is not a deliberate documented rule.
3. **Every other product column is editable by Inventory Staff without authorization.** `product_name`, `brand_name`, `variant`, `low_stock_level`, `supplier` and `recorded_quantity` can be updated by staff. FR-021/BR-05 require Owner/Manager authorization before “a change is applied to recorded product information”. The implementation permits staff edits without any authorization record. This is a **Blocker (B-2)** for staff-facing product editing.

**Functions and triggers that do exist** (**Verified**): `current_app_role()`, `is_active_account()`, `is_owner_or_manager()`, `can_manage_products()`, `can_read_sale()`, `owns_chat_session()` (all `SECURITY DEFINER`, identity from `auth.uid()` only); `product_price_change_guard` (UPDATE only); `user_account_role_guard`; `audit_log_append_only`.

**Functions that do not exist** (**Verified**): any `record_stock_movement`, `record_stock_count`, `apply_inventory_adjustment`, `create_product`, `update_product`, `request_authorization` or `approve_authorization`. No business write transaction exists, exactly as Phase 1 documented.

**Derived note on `SECURITY DEFINER`:** an RPC owned by the table owner will bypass RLS. Any new function must therefore (a) derive the actor from `auth.uid()` and refuse a missing/inactive account, (b) perform its own role check, (c) validate every input server-side, and (d) write the audit row in the same transaction. That is the architecture Phase 0 prescribed and Phase 1 deliberately deferred.

### 4.6 Missing capabilities that would need a schema change

None of these is implemented here; each is recorded as a *proposal only*, per the brief.

| # | Requirement | Why a schema change is needed | Proposed migration shape (not written) | Status |
| --- | --- | --- | --- | --- |
| P-1 | Trace an adjustment to the movement it produced (REL-18) | No FK exists in either direction; an adjustment can exist without a movement and an `adjustment` movement without an adjustment record | `alter table inventory_adjustment add column movement_id bigint references stock_movement(movement_id)` **or** `stock_movement.adjustment_id`; requires owner approval because the ERD states no reverse FK is drawn | **Unresolved (B-4)** |
| P-2 | One count line per product per session | `(count_id, product_id)` uniqueness is an ERD recommendation marked `[uncertain]`, not a drawn constraint | `unique (count_id, product_id)` | **Unresolved (B-7)** |
| P-3 | Link an approval request to its target | `authorization.target_ref` is free text by design (G-25); no polymorphic FK exists | Would require a model change; **not recommended** without an owner decision | **Unresolved (B-8)** |
| P-4 | Prevent unaudited quantity edits structurally | RLS cannot compare old/new values per column; a trigger or an RPC-only policy would be needed | Either revoke `update(recorded_quantity)` from `authenticated` and expose an RPC, or add a guard trigger that rejects quantity changes outside a privileged context | **Blocker (B-1)**; a grant/trigger change, not necessarily a new table |
| P-5 | Idempotency for offline replay (FR-104) | No client key column exists | Later phase only; out of scope for inventory now | Deferred |
| P-6 | Product activation flag | No approved requirement exists | Do not add | Not required |
| P-7 | Category / SKU / barcode | Not in the ERD or RDR (Q-B) | Do not add | Not required |

### 4.7 Database readiness verdict

**Derived:** the *read* side of Inventory is ready today — every entity, column, relationship, index and read policy needed by I01/I02 exists. The *write* side is not ready: there is no atomic function, and the one open write path (`product` UPDATE) violates the audit/movement/attribution rules the approved documents require. The schema therefore **supports the approved workflows structurally but not yet safely**.

---

## 5. Role and permission assessment (D)

The application-layer matrix (`src/lib/auth/roles.ts`) and the database layer agree on intent; they differ in granularity. Both are **Verified** from source.

### 5.1 Application permission matrix

| Permission | Owner | Manager | Cashier | Inventory Staff |
| --- | --- | --- | --- | --- |
| `product.view` | ✓ | ✓ | ✓ | ✓ |
| `product.manage` | ✓ | ✓ | — | ✓ |
| `product.price.change` | ✓ | ✓ | — | — |
| `stock.record` | ✓ | ✓ | — | ✓ |
| `stock.count` | ✓ | ✓ | — | ✓ |
| `inventory.adjust` | ✓ | ✓ | — | — |
| `report.view` | ✓ | ✓ | — | — |
| `user.manage` | ✓ | ✓ | — | — |
| `audit.view` | ✓ | ✓ | — | — |
| `sale.record` | ✓ | ✓ | ✓ | — |

### 5.2 Three enforcement layers

| Layer | What it currently enforces | Confidence |
| --- | --- | --- |
| **UI visibility** | five tabs always rendered; `/inventory` shows the placeholder to all four roles (all hold `product.view`); dashboard quick actions filtered by permission (Cashier sees only “New Sale”) | **Verified**; cosmetic only |
| **Server-side authorization** | `requireAccount()` on every authenticated page; `can(role, …)` gates `/inventory`, `/pos`, `/reports`; no inventory mutation exists to guard | **Verified** |
| **Database authorization** | RLS on all 20 tables; product read = active account; product write = Owner/Manager/Staff; price guard on UPDATE; movement/count reads = active account; adjustment/authorization/audit reads = Owner/Manager; all inventory writes closed except `product` | **Verified** from migrations |

**Assessment:** the layering is correct in principle and the database is genuinely the authority. The weakness is not missing RLS but **missing write rules**: RLS grants row-level product UPDATE, which is broader than the business rules allow.

### 5.3 Role-by-role inventory findings

**Owner / Manager.** Read and write product rows; blocked only by the price guard on update (they pass it). No movement, count or adjustment write path exists, so “Record Stock” and “Inventory Count” cannot be performed even by them. **Verified.**

**Inventory Staff.** Can read products, movements, counts and count lines; can insert/update product rows; cannot change `selling_price`/`cost` on update (trigger `42501`); can change every other product column, including `recorded_quantity`, without a movement or audit (**B-1**); **cannot** read `inventory_adjustment` or `authorization` (Owner/Manager only). **Derived:** if the count flow asks staff to submit an adjustment request, they will be unable to see the request or its approval afterwards, because `authorization_select_owner_manager` excludes them. This is a real workflow gap (**B-5**).

**Cashier.** May open `/inventory` (holds `product.view`), may read **all** product columns including `cost`, `selling_price`, `supplier` and `low_stock_level`, may read all stock movements and count lines, but may not write anything. Whether a Cashier should see cost at all is an NFR-033 question (**Unresolved, B-6**). Because RLS is row-level, hiding `cost` in the UI would not remove it from the API response; genuine restriction would need a view or column privilege change.

**Manager vs Owner.** Identical capabilities everywhere (**Q-E / App D-2 unresolved**). Preserved, not decided.

### 5.4 Verified authorization discrepancies

| # | Discrepancy | Requirement | Severity |
| --- | --- | --- | --- |
| A-1 | Inventory Staff can change `recorded_quantity` directly, with no movement, audit or attribution | FR-032, FR-043, FR-096 | **Blocker** |
| A-2 | Inventory Staff can change product name/variant/threshold/supplier with no authorization record | FR-021, BR-05 | **Blocker** for staff editing |
| A-3 | Inventory Staff can set price/cost on INSERT (guard is UPDATE-only) | FR-015, BR-05 | **Unresolved / integrity gap** |
| A-4 | Cashier can read `cost` through the API | NFR-033 | **Unresolved** |
| A-5 | Requester cannot read `authorization` rows | FR-018/FR-094 workflow | **Unresolved** |
| A-6 | `stock_movement` read is granted to every active account, including sale-generated movements of other cashiers' sales (the movement is readable even when the parent sale is not) | FR-017 scoping | **Unresolved** (low severity, but noted) |

**Derived:** A-6 is a subtle leak — `sale` rows are scoped by `can_read_sale`, but `stock_movement` rows of type `sale` are readable by everyone active. The movement carries `sale_id`, `product_id`, `quantity` and `recorded_by`. No price is exposed, but another cashier's sales activity is partially visible.

---

## 6. Figma alignment assessment (E)

All eight inventory frames exist in `design-reference/figma/screenshots/` and are mapped in `FIGMA_FRAME_INVENTORY.md` (**Verified**). None has an implementation.

| Frame | Node | What it draws | App today |
| --- | --- | --- | --- |
| I01 Inventory List | `11:777` | 24 Bold title, `+` button, search field, Filter chip, product rows (name, brand • variant, price, In Stock/Low Stock pill, “N in stock”), bottom nav | **missing** — placeholder card |
| I02 Product Details | `11:1083` | back header, identity card, Current Stock card with status pill, Product Information rows (Selling Price, Cost, Low-Stock Threshold, Supplier), fixed two-button action bar (Record Stock / Edit Product) | **missing** |
| I03 Add Product | `11:1141` | Top Chrome, form: Product Name, Brand, Variant, Selling Price, Cost, Initial Quantity, Low-Stock Threshold, Supplier; Cancel / Add Product bar | **missing** |
| I04 Edit Product | `11:1345` | same field set, pre-filled; Cancel / Save Changes | **missing** |
| I05 Stock Movement | `11:1427` | product card, four type buttons (Received / Damaged / Missing / Adjustment), Quantity, Date, conditional Supplier / Purchase Cost / Reference; Cancel / Record Movement | **missing** |
| I06 Inventory Count | `11:1506` | per-product rows with Recorded Quantity and an editable Counted Quantity; Review Count | **missing** |
| I07 Count Details | `12:1599` | Products Counted / Discrepancies metrics, per-product Recorded / Counted / Difference and status pill; Continue | **missing** |
| I08 Inventory Adjustment | `12:1698` | discrepancy summary (Recorded 24 / Counted 23 / Difference −1), Reason field, “Authorization required” notice, Cancel / Authorize & Adjust | **missing** |

### 6.1 Visual requirements that remain relevant

Tokens and geometry from `COMPONENT_INVENTORY.md`: card radius 12 with 1 px border and no shadow; list rows separated by 1 px dividers; 48 px form fields with 14 px label above; 80 px bottom action bar above a 1 px divider; 26–30 px pills; tinted warning (`#FEF3C7`) and success (`#F0FDF4`) blocks; Inter only; 390 px portrait column. All are already available in `globals.css` except the action bar and row patterns.

### 6.2 Design-versus-model conflicts (must be raised, not silently resolved)

| # | Conflict | Why it matters | Status |
| --- | --- | --- | --- |
| D-1 | **I04 lets the user edit “Initial Quantity”** — i.e. type a new stock figure directly | FR-032 requires quantity to change through a recorded sale/movement; FR-043 requires attribution; the audit trail must show *why* stock changed. A direct edit satisfies none of them | **Unresolved (B-9)** — the field must not be implemented as a plain editable quantity |
| D-2 | **I05 offers an “Adjustment” type** in the generic movement form, with no reason field and no authorization notice | `stock_movement_adjustment_reason` rejects an adjustment without a reason; FR-018 requires Owner/Manager authorization; FR-042 requires a reason | **Unresolved (B-4)** — adjustment cannot be implemented from I05 as drawn |
| D-3 | **I08's primary button reads “Authorize & Adjust”** | The approved flow is request → approve → apply (UML `sequence_authorization`). I08 may depict the approver's own screen, but the frame does not say who is acting | **Unresolved (B-4)** |
| D-4 | **I02 displays Cost to any viewer** | Cashier and Inventory Staff both reach `/inventory`; NFR-033 treats cost as sensitive | **Unresolved (B-6)** |
| D-5 | **I05 dates the movement with a date only** | `movement_datetime` is a timestamptz; FR-095 requires date and time | **Unresolved (minor)** — default to now or capture both |
| D-6 | **I01 shows a Filter control with no filter panel drawn** | The design reference forbids inventing screens/states | **Assessment** — omit the filter or implement only what is drawn, with the owner's approval |
| D-7 | **No product category anywhere** | Neither design nor model contains one | Consistent; do not invent |

### 6.3 Deliberate Phase 2 placeholders that must be replaced, not deleted

`/inventory`'s `ModulePlanned` card, the dashboard “Attention → Low stock” line (“No stock data yet (Phase 2)”), the dashboard Inventory metric placeholders (“—”), and the dashboard Quick Actions “Add Stock” / “Inventory Count” all currently point at the placeholder. Each should be replaced by real behaviour as its milestone lands, not before.

---

## 7. Missing functionality

**Verified absence** of every item below.

| Area | Missing |
| --- | --- |
| Product read | list, search, detail view, low-stock badge |
| Product write | create, edit, validation, duplicate handling, success/error states |
| Stock read | current quantity display, per-product history |
| Stock write | received, damaged, missing, adjustment recording; quantity update; audit write |
| Counts | session creation, per-product counted entry, difference calculation surface, review |
| Adjustments | reason capture, authorization request, approval, application |
| Approvals | pending queue, approve action, requester visibility |
| Low stock | list/filter, dashboard attention content, counts |
| Server actions | none exist for any inventory operation |
| Database functions | no inventory RPC of any kind |
| Tests | no inventory test; no DB/RLS test runner for Phase 2 |
| Verification script | `scripts/verify-phase1.mjs` covers accounts/RLS only; no Phase 2 successor |

---

## 8. Unresolved requirements and blockers

### S-1 — Security: credentials were exposed during this assessment (Blocker, procedural)

While inspecting local configuration with a read-only command, the contents of `.env.local` were unintentionally printed into the tool output. That output contained the Supabase anon key, service-role key, database password, test-user password and a Vercel OIDC token. The values are **not** reproduced in this report.

Status: the owner has acknowledged the exposure and authorised this assessment to continue. Rotation was **not** performed by this task (it would be a credential/account change, explicitly out of scope).

Required owner action before any further database or deployment work: rotate/revoke those five values and update the legitimate consumers (local `.env.local`, Vercel environment variables for Preview/Production, any CLI session). Until then, treat the service-role key and DB password as compromised — the service-role key bypasses RLS entirely.

### 8.1 Blockers

| ID | Blocker | Evidence | Why it blocks |
| --- | --- | --- | --- |
| **B-1** | No atomic stock-write path; `product.recorded_quantity` is directly writable by Owner/Manager/Staff with no movement, audit or attribution | §4.5 | Any UI that lets a user set stock would either (a) use the unsafe direct update, or (b) have nothing to call. A `record_stock_movement`-style `SECURITY DEFINER` function (plus closing the direct quantity update) must exist first |
| **B-2** | FR-021 product-change authorization is not implemented, and its scope is ambiguous; staff can edit any non-price product field including quantity; price/cost can be set on INSERT | §4.5, §5.4 | Staff-facing product editing cannot be built without either an approval mechanism or an explicit decision that only Owner/Manager may edit |
| **B-3** | Quantity sign convention and movement-driven negative-stock rule are undefined | §4.3 | `quantity` is a bare integer; the ERD calls it “signed” without stating which types are positive/negative, and BR-04 covers sales only. Guessing would invent a business rule |
| **B-4** | Adjustment entry point and approval mechanics are ambiguous: I05 offers Adjustment, I08 says “Authorize & Adjust”, the UML requires request→approve, and no adjustment↔movement link exists | §4.4, §6.2 | Cannot implement adjustments without deciding who requests, who approves, what the requester sees, and how the movement is traced |
| **B-5** | A requester cannot read `authorization` or `inventory_adjustment` rows | §5.3 | The staff member who submits an adjustment request cannot see its status; the workflow would be one-way |
| **B-9** | “Initial Quantity” is editable on the edit screen; no decision on whether initial stock is a movement/audited event | §6.2 | Implementing it as drawn bypasses FR-032/FR-043 |
| **S-1** | Exposed credentials | above | Service-role access bypasses RLS; no database-affecting work should run before rotation |

### 8.2 Unresolved decisions (non-blocking for a read-only first milestone)

| ID | Decision needed | Current position |
| --- | --- | --- |
| U-1 | Report access for Cashier / Inventory Staff (affects low-stock report and R05 movement history) | Owner/Manager only (Phase 1 provisional) |
| U-2 | Cashier visibility of cost / supplier (NFR-033) | Currently readable through the API |
| U-3 | Whether staff may create/edit products at all, and under what approval | Currently permitted except price/cost on update |
| U-4 | One count line per product per session? | Not enforced; ERD recommendation only |
| U-5 | Adjustment reason: free text only, or an approved list? | Free text in schema; no list exists |
| U-6 | Does an adjustment outside a count require a count line? | `count_line_id` is nullable |
| U-7 | Counting-cycle prompts/scheduling (Appendix D-7 / G-18) | On-demand only |
| U-8 | Should `stock_movement` of type `sale` be scoped like its parent sale? | Currently readable by all active accounts |
| U-9 | Movement date/time granularity on I05 | Date-only frame vs timestamptz column |
| U-10 | Is the “Filter” control in scope, and what does it filter? | Not drawn; do not invent |
| U-11 | Which product fields are mandatory on save (brand, price, cost, supplier are nullable)? | Not decided by model or design |
| U-12 | Owner vs Manager capability difference (Q-E) | Identical |

### 8.3 Assumptions used in this report (explicitly labelled)

| ID | Assumption |
| --- | --- |
| AS-1 | The committed migrations equal the deployed schema, because remote migration history matches and no later migration exists. Live catalog was not re-read |
| AS-2 | Low stock means `recorded_quantity <= low_stock_level` (RDR FR-046 wording “at or below”) |
| AS-3 | `product_id` is the only product identifier available; a human-readable code is not required for V1 |
| AS-4 | “Inventory Staff” is the label for the ERD role `Inventory Staff`; Figma's “Admin” label is not a role |

---

## 9. Recommended implementation milestones

Sequencing principle: **read-only real data first**, then one atomic write at a time, each independently testable, each replacing a placeholder rather than adding a new one. Nothing below is authorised to start.

### M1 — Inventory read surface (recommended first milestone)

| Item | Detail |
| --- | --- |
| **Scope** | Replace the `/inventory` placeholder with a real product list and a read-only product detail view, including derived low-stock status. No writes of any kind |
| **Requirements** | FR-023, FR-024, FR-029, FR-030, FR-031, FR-044, FR-045, FR-046; FR-014/FR-017 (role scope) |
| **Entities** | `product` (read only) |
| **Routes / components** | `/inventory` (list), `/inventory/[productId]` (detail); search field, product row, status pill, metric row, back header; reuse `AppShell`, `AppNav`, `Card`, tokens, icons |
| **Permissions** | All four roles (`product.view`). No write controls rendered at all |
| **Acceptance criteria** | §10 |
| **Dependencies** | Product fixture data (owner-approved seed or manual insert via a privileged script — not part of M1); decision U-2 on cost display for roles without `product.manage` (default in §10 is to omit cost/supplier for those roles) |
| **Tests** | unit (low-stock predicate, search filter, formatting), route registration, server-render assertions, browser check at 390×844, empty state |
| **Blockers** | None. This milestone touches no write path and no schema |

### M2 — Product maintenance for Owner/Manager, through one atomic RPC

| Item | Detail |
| --- | --- |
| **Scope** | Create and edit products through `SECURITY DEFINER` functions (`create_product`, `update_product`) that validate input, enforce price/cost rules, and write `audit_log` in the same transaction. Inventory Staff stay read-only in this milestone |
| **Requirements** | FR-023…FR-028, FR-030, FR-044, FR-015, FR-021 (Owner/Manager path only), FR-093/FR-096 |
| **Entities** | `product`, `audit_log`, `user_account` |
| **Routes / components** | `/inventory/new`, `/inventory/[productId]/edit` (I03/I04); numeric/currency fields, bottom action bar, validation errors |
| **Permissions** | Owner/Manager only in the app and in the function; staff insert/update revoked or rejected |
| **Acceptance criteria** | Product created appears in the list with its initial quantity; price/cost change refused to staff; owner change audited; direct table update no longer able to set quantity (see P-4); no unaudited write path remains |
| **Dependencies** | **B-2** (decision on staff product rights), **B-9** (initial quantity semantics), **S-1** (credential rotation before any DB change), and the P-4 grant/trigger change |
| **Tests** | RPC success/rollback, negative authorization (staff rejected), audit row existence, render tests for both forms |
| **Blockers** | B-2, B-9 |

### M3 — Stock movements: received / damaged / missing

| Item | Detail |
| --- | --- |
| **Scope** | `record_stock_movement` RPC writing the movement, updating `product.recorded_quantity` and writing `audit_log` in one transaction; I05 form with the three non-adjustment types and the conditional received fields |
| **Requirements** | FR-032, FR-035…FR-043, FR-095, BR-04 analog |
| **Entities** | `product`, `stock_movement`, `audit_log` |
| **Routes / components** | `/inventory/[productId]/movement` (I05); segmented type selector, quantity/date fields, conditional fields, bottom action bar |
| **Permissions** | Owner/Manager/Inventory Staff (`stock.record`); Cashier refused in app and function |
| **Acceptance criteria** | Received adds stock and requires supplier + purchase cost + reference; damaged/missing subtract; every change has exactly one movement, one audit row and the acting account; direct quantity edits impossible; failure rolls back everything |
| **Dependencies** | **B-3** (sign convention and negative-stock rule), **S-1**; M2's function pattern |
| **Tests** | per-type delta assertions, constraint rejection (received without details), rollback on invalid quantity, staff allowed / cashier refused, audit attribution |
| **Blockers** | B-3 |

### M4 — Physical count, adjustment and authorization

| Item | Detail |
| --- | --- |
| **Scope** | Count session (I06) → per-line snapshot and counted quantity → difference review (I07) → adjustment request with reason → Owner/Manager approval → movement of type `adjustment` applied atomically (I08) |
| **Requirements** | FR-033, FR-034, FR-038, FR-042, FR-018, FR-094, BR-11, BR-05 |
| **Entities** | `inventory_count`, `count_line`, `inventory_adjustment`, `stock_movement`, `authorization`, `audit_log` |
| **Routes / components** | `/inventory/count`, `/inventory/count/[countId]`, `/inventory/count/[countId]/adjust`; count row, metric pair, warning banner, reason field |
| **Permissions** | Count recording: Owner/Manager/Staff. Approval/application: Owner/Manager only |
| **Acceptance criteria** | Difference always computed from a stored snapshot; adjustment impossible without reason; staff cannot apply; approval recorded with approver and timestamp; stock changes only through the resulting `adjustment` movement |
| **Dependencies** | **B-4**, **B-5**, **U-4**, **U-5**, **U-6**, P-1 (link), P-2 (uniqueness) |
| **Tests** | count math, duplicate-line behaviour, authorization negation, adjustment-without-reason rejection, end-to-end count→approve→quantity change |
| **Blockers** | B-4, B-5 |

### M5 — Inventory reporting surfaces

| Item | Detail |
| --- | --- |
| **Scope** | Low-stock list, current inventory report and per-product movement history (R02, R03, R05) built on read-only aggregates/views |
| **Requirements** | FR-046, FR-031, FR-039…FR-041 visibility, FR-077…FR-086 subset |
| **Entities** | `product`, `stock_movement`; optional SQL views |
| **Permissions** | Depends on **U-1** |
| **Dependencies** | U-1, and enough movement data from M3 |
| **Blockers** | U-1 (decision, not a technical blocker) |

### M6 — POS and automatic deduction

Out of inventory scope; depends on Q-K, P-2, Q-L, P-3 and the sale RPC. Listed only to fix the order: POS comes **after** the movement RPC, because it must reuse the same pattern.

### Why this order

**Assessment:** M1 proves the read path and the Figma list/detail geometry against real rows with zero database risk. M2 establishes the single audited write function and closes the unsafe quantity path. M3 adds the first stock-changing operation on top of that function. Counts and adjustments (M4) are deliberately last within inventory because they are the only area with genuinely unresolved product decisions (B-4, B-5) and a missing relationship (P-1).

This differs from the Phase 1/1.5 recommendation, which put the write-architecture proof first. That recommendation remains valid for the *database* action, but M1 is the safer first *deliverable*: it needs no decisions, no migration and no credentials beyond the normal anon-key read path, and it converts a placeholder into real functionality.

---

## 10. Detailed acceptance criteria — M1 (Inventory read surface)

### 10.1 Functional

| # | Criterion |
| --- | --- |
| 1 | `/inventory` lists every `product` row visible under RLS, ordered by `product_name` (case-insensitive, matching `product_name_idx`), with pagination or a bounded first page of at most 50 rows |
| 2 | Each row shows product name, “brand • variant” (brand omitted when NULL), selling price (omitted or “—” when NULL), stock count, and a status pill: **Low Stock** when `recorded_quantity <= low_stock_level`, otherwise **In Stock** |
| 3 | Search filters the list by product name, brand and variant, case-insensitively; it is server-driven so it works without JavaScript |
| 4 | `/inventory/[productId]` shows the identity card, current stock with status pill, and the product information rows drawn in I02 |
| 5 | A product id that does not exist renders `notFound()`; a product the role may not read renders the restriction treatment rather than an empty page |
| 6 | The empty state states plainly that no products exist yet and does not fabricate rows or counts |
| 7 | No create, edit, stock-record, count or adjust control is rendered, because no write path exists in this milestone; the detail view must not show dead buttons |
| 8 | The dashboard “Attention → Low stock” line and the Inventory metric card show real derived values (count of low-stock products, count of products) instead of “—” and “No stock data yet (Phase 2)” |
| 9 | Quick Actions “Add Stock” and “Inventory Count” keep their current honest destination (the placeholder reached from `/inventory`) until M3/M4, and must not appear to work before then |

### 10.2 Authorization

| # | Criterion |
| --- | --- |
| 10 | Owner, Manager, Cashier and Inventory Staff each see the list and detail (all hold `product.view`); an account without an active role is redirected by `requireAccount()` |
| 11 | No query in the milestone selects a table the role cannot read; the page reads only `product` |
| 12 | Cost and supplier are **not** rendered for roles lacking `product.manage` (default treatment pending U-2); the database still returns them, and the report records that UI omission is not a security boundary |
| 13 | Anonymous `/inventory` and `/inventory/[id]` requests still redirect to `/login` with `next` preserved |

### 10.3 Presentation

| # | Criterion |
| --- | --- |
| 14 | 390 × 844 geometry matches I01/I02 tokens: 16 px insets, 12 px card radius, 1 px `sw/border`, Inter, 24 Bold title, 26 px status pills |
| 15 | No horizontal overflow at 360, 390 and 1440 px; the five tabs remain fixed and in order |
| 16 | Keyboard: Tab order is logical, the 2 px focus ring is visible on every control, and the F-1 Shift-selection behaviour is preserved |
| 17 | Empty, loading (`loading.tsx`) and error states exist and use the approved language; no toast, modal or skeleton is invented beyond what the reference contains |
| 18 | Status is conveyed by text as well as colour (WCAG 1.4.1) |

### 10.4 Quality gates

| # | Criterion |
| --- | --- |
| 19 | `npm test`, `npm run typecheck`, `npm run lint` and `git diff --check` pass; existing 25 tests unchanged |
| 20 | New unit tests cover the low-stock predicate boundary (`<`, `=`, `>`) and the search matcher |
| 21 | No migration, no policy change, no environment change, no dependency added, and no write path introduced |

### 10.5 Explicitly out of scope for M1

Product creation/editing, stock recording, counts, adjustments, approvals, reports, CSV export, barcode scanning, images, categories, pagination beyond the first bounded page, and any change to `product` data.

---

## 11. Test strategy

### 11.1 Layers

| Layer | Tool | What it must prove |
| --- | --- | --- |
| Pure logic | Vitest (existing, `node` env) | low-stock predicate and boundary; search matching; number/currency formatting; movement sign helpers once B-3 is decided |
| Server-render | `react-dom/server` (pattern already used in `button-geometry.test.ts`) | list rows render the right status pill; detail renders not-found; no write controls when the permission is absent |
| Route registration | existing `routes.test.ts` style | `/inventory/[productId]` and later sub-routes are protected; lookalike prefixes are not |
| Database / RLS | SQL script invoked through the Supabase CLI or the existing `scripts/verify-phase*.mjs` pattern | staff can read; cashier cannot write; staff cannot change price on update; direct quantity update is refused once P-4 lands; RPC success and rollback; audit row written exactly once |
| End-to-end (browser) | existing Local browser panel | list → detail → back, search, empty state, role-specific restrictions, 390 × 844 geometry |

### 11.2 Rules

1. Every new write must have a **negative** test (wrong role, missing reason, missing received details, stale quantity) as well as a positive one.
2. Every RPC test must assert the **post-condition**, not only the return value: movement count, `recorded_quantity` delta, audit row count and `recorded_by`.
3. No test may depend on production data; fixtures use the fictional `@stockwise.test` accounts and product rows created and removed by the test script.
4. The Phase 1 verification script stays runnable; the Phase 2 successor extends it rather than replacing its assertions.
5. A passing build is not evidence of behaviour. Any acceptance claim must name the check that produced it.

### 11.3 Known gaps to close

There is no DOM environment and no database test harness in the repository today. M1 can be tested without either (server-render + pure logic + browser check). M2/M3 will require a database test path — either a CLI-driven SQL script or a small integration runner — to satisfy criteria about rollback and RLS. Adding that harness is a **prerequisite for M2**, not for M1.

---

## 12. Final readiness recommendation

### READY WITH DOCUMENTED BLOCKERS

**Why “ready”:** the approved model and the committed schema already contain every entity, attribute, key, constraint, index and read policy the Inventory module needs. The visual reference for all eight frames is in the repository and mapped. The application's shell, navigation, tokens, icons and permission matrix are in place. A read-only inventory list and detail view can be built and verified without a migration, a policy change, a dependency or a single business decision — it replaces a placeholder with real data and is independently testable.

**Why “with documented blockers”:** the write side is not safe to expose yet. There is no atomic stock function, and the one open write path lets an Owner, Manager or Inventory Staff member change `recorded_quantity` with no movement, no audit entry and no attribution (B-1). Product-change authorization (FR-021) is neither implemented nor scoped (B-2), the movement sign/negative-stock rule is undefined (B-3), and the count/adjustment workflow cannot be built without decisions on the request/approval model and a decision on linking adjustments to movements (B-4), nor without giving requesters visibility of their own requests (B-5). Separately, credentials exposed during this assessment must be rotated before any database work (S-1).

**Recommended first implementation milestone: M1 — Inventory read surface.** It carries no blocker, requires no schema or policy change, and converts `/inventory` from a placeholder into a real product list and detail view with correct low-stock status and role-appropriate presentation. M2 (audited product RPC) is the next step once B-2 and B-9 are answered and the credentials are rotated; M3 (stock movements) follows once B-3 is decided.

**No implementation was started. No file other than this report was created, and nothing was staged, committed, pushed, migrated or deployed.**

---

### Appendix A — Verification performed in this assessment

| Check | Result |
| --- | --- |
| Branch / HEAD / upstream divergence | **Verified** (`phase-1.5-final-review`, `c3b0f33`, ahead 1) |
| Working tree and index | **Verified** (no tracked or staged changes; nine untracked report artifacts) |
| `npm test` | **Verified** — 3 files, 25/25 passed |
| Remote migration history | **Verified** — 5/5 local versions present remotely |
| RDR/ERD/UML identity and versions | **Verified** from the PDFs' own title pages |
| Inventory route behaviour | **Verified** from source (placeholder, no query) |
| Schema, constraints, indexes, policies, grants | **Verified** from the five migration files |
| Figma frames I01–I08 | **Verified** — present, mapped, visually inspected |
| Live database catalog | **Not performed** (see S-1); conclusions rely on the migrations |
| Application behaviour in a browser | **Not performed** in this assessment |
| Credential rotation | **Not performed** (out of scope) |

### Appendix B — Non-actions

No source file edited · no new source, test or migration file · no approved document, ERD, UML or Figma asset modified · no `supabase start`, `db push`, `db reset`, `migration`, `gen types` or SQL statement executed · no Supabase Auth/RLS/project setting changed · no environment variable or credential read into this report or changed · no Vercel deployment, promotion or setting change · no Git stage, commit, push, reset, rebase or branch change · no dev server started or stopped · no secret values reproduced.
