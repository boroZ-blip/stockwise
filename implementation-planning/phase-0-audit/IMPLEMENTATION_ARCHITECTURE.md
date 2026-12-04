# Stockwise — Recommended Implementation Architecture

**Basis:** the actual workspace (empty of application code) + the approved baselines
(RDR V1.0 Final, ERD V1.1 2026-12-04, UML revised 2026-12-04).
**Constraint:** mobile-first responsive web app, browser as the presentation surface, Supabase for
PostgreSQL + backend services, Vercel for hosting. No existing framework needs preserving, so the stack is
chosen for fitness, not for migration cost.

---

## 1. Recommendation in one page

| Layer | Recommendation | Why |
|---|---|---|
| Frontend | **Next.js (App Router) + TypeScript** | Server components + server actions give the server-side transaction boundary the POS/audit rules need; Vercel-native; one deployable for UI + API; no separate backend service to host. |
| Styling | **Tailwind CSS**, mobile-first breakpoints | Fastest path to a phone-first UI (NFR-001..013) without a component-library dependency. Add **shadcn/ui** only for the handful of complex widgets (dialog, combobox) if time allows. |
| Data access | **`@supabase/supabase-js`** + **`@supabase/ssr`** | Cookie-based sessions that work in server components/actions and middleware. |
| Auth | **Supabase Auth — email + password** | Matches FR-001..007 (individual accounts, no sharing). Email reset satisfies FR-007's email channel; mobile-number reset is a decision (§B-4). |
| Authorization | **Two layers:** role check in server actions + **RLS** on every table | NFR-030/032 demand enforcement at the point of use; RLS alone cannot express "Owner/Manager approves an adjustment" workflow rules. |
| Schema changes | **Supabase CLI migrations**, SQL-first, committed | Reproducible, reviewable, and the only way to get RLS under version control. |
| Multi-table writes | **Postgres functions (`SECURITY DEFINER`)** called via `supabase.rpc` | A sale + lines + payment + movements + receipt + audit must be one transaction; the browser must not compose them. |
| API surface | **Server actions** for mutations, **route handlers** only where a stable URL is needed (receipt public view, PDF/print, webhooks) | Fewer moving parts than a REST layer; keeps authorization server-side. |
| Testing | **Vitest** (pure logic + validation), **Playwright** (3–4 critical journeys), **SQL-level checks** via `supabase test db`/pgTAP only if time allows | Right-sized: the money paths are the sale transaction, oversell prevention, and RLS. |
| Hosting | **Vercel** (preview per branch, production on main) with a **separate Supabase dev project** | Preview deployments must not touch production data with elevated privileges. |

Explicitly **not** recommended: a separate Express/Nest API, Prisma/Drizzle over Supabase (loses RLS as the
enforcement point and duplicates the schema), a mobile app shell (the brief says browser), Redux/Zustand
for a shop of this size, and any dependency from `connec/FMCP`.

---

## 2. Application structure

```
AppDev/                                  workspace root (git root)
├── app/
│   ├── (auth)/login/page.tsx            sign-in (FR-001..003)
│   ├── (auth)/reset/page.tsx            password reset (FR-007)
│   ├── (app)/layout.tsx                 authenticated shell + role-aware nav
│   ├── (app)/dashboard/page.tsx         Owner/Manager summary (FR-087..092)
│   ├── (app)/pos/page.tsx               sale entry (FR-048..058)
│   ├── (app)/sales/[id]/page.tsx        transaction detail (FR-075)
│   ├── (app)/receipts/[saleId]/page.tsx digital receipt (FR-073/074)
│   ├── (app)/products/…                 list / new / [id] (FR-023..030)
│   ├── (app)/inventory/…                movements, counts, adjustments (FR-031..043)
│   ├── (app)/reports/…                  the 8 reports (FR-077..086)
│   ├── (app)/audit/page.tsx             audit feed (FR-096)
│   ├── (app)/approvals/page.tsx         pending authorizations (FR-018..021)
│   ├── (app)/chat/…                     AI chat history (RA-3) — phase 2
│   └── api/health/route.ts              deploy smoke check
├── components/                          ui primitives, forms, tables
├── lib/
│   ├── supabase/{browser,server,middleware}.ts
│   ├── auth/{session,require-role}.ts
│   ├── validation/                      zod schemas shared by client + server
│   ├── money.ts, datetime.ts            single formatting/rounding source
│   └── offline/{queue,sync}.ts          IndexedDB queue (FR-099..104)
├── supabase/
│   ├── config.toml
│   ├── migrations/                      0001_schema … RLS, functions
│   ├── seed.sql
│   └── tests/                           (optional) pgTAP
├── types/database.types.ts              generated, committed
├── tests/{unit,e2e}/
├── middleware.ts                        session refresh + route guard
├── .env.example                         names only, no values
└── package.json, tsconfig.json, tailwind config, next.config.ts
```

Rules: `app/` never talks to the database directly except through `lib/` helpers; every mutation is a
server action that (1) authenticates, (2) authorizes, (3) validates with zod, (4) calls an RPC or a
scoped query. Role logic lives in exactly one module (`lib/auth`), never inline in components.

---

## 3. Supabase client setup

Three clients, no more:

1. **Browser client** (`lib/supabase/browser.ts`) — anon key, used only for realtime/chatty reads; all
   writes go through server actions.
2. **Server client** (`lib/supabase/server.ts`) — created per request from cookies via `@supabase/ssr`;
   carries the user's JWT so RLS evaluates as that user. **Never** uses the service-role key for ordinary
   request handling.
3. **Middleware** (`lib/supabase/middleware.ts`) — refreshes the session cookie and redirects
   unauthenticated users away from `(app)` routes.

Service-role key: server-only, used at most for seeding/admin scripts; must never appear in a
`NEXT_PUBLIC_` variable and never be imported into a client component.

Environment names to document in `.env.example`:
```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=      # scripts/tests only, never shipped to the browser
```

---

## 4. Authentication approach

- Supabase Auth email+password; no shared accounts (BR-13). Public sign-up **disabled** — the Owner creates
  accounts (FR-022), which is also how role assignment stays controlled.
- `user_account` row is created for each auth user, holding `full_name`, `username`, `role_id`,
  `status {active|deactivated}`. Deactivation (FR-008/009) must block sign-in *and* data access: the RLS
  helper function checks `status = 'active'`, and a deactivated user's sessions are revoked server-side.
- `middleware.ts` guards the `(app)` segment; a second check inside every server action prevents
  direct-call bypass.
- Password reset uses Supabase's email flow; the mobile-number channel is an open decision (§B-4).

## 5. Role-based authorization strategy

- Roles are **data** (`role` table: Owner, Manager, Cashier, Inventory Staff), not a hard-coded string in
  components — BR-05/BR-06 semantics ("Owner OR Manager approves") live in one policy module.
- Two enforcement points:
  1. **Server action guard**: `requireRole(['owner','manager'])` / `requirePermission('sale.create')`.
  2. **RLS**: policies call a `security definer` helper `current_app_user()` returning `(userId, role,
     status)` so policies stay short and consistent.
- UI-level hiding is cosmetic only; it is never the control.
- Per-role capability matrix (to be encoded once): Cashier → POS + own sales + receipt; Inventory Staff →
  products read, movements, counts, adjustments *requests*; Owner/Manager → everything + approvals +
  reports + audit + account management. This matrix is derived from FR-010..022 and BR-05..07 and should be
  written down as a single table before coding (§B-2).

## 6. RLS strategy

- **Enable RLS on every table. No exceptions, no "public" tables** except reference data
  (`payment_method`) which may be read-only to authenticated users.
- Baseline patterns:
  - `product`, `stock_movement`, `sale`, `sale_line_item`, `payment`, `receipt`: readable by all
    authenticated active users (staff need them to sell); writable **only** through RPC functions, so
    `INSERT/UPDATE/DELETE` policies are either absent or restricted to the RPC's owner.
  - `audit_log`: `INSERT` only from RPC/trigger paths; **no `UPDATE`/`DELETE` policy at all** — this is how
    FR-016/097 "records cannot be deleted by unauthorized users" becomes structural.
  - `authorization`, `inventory_adjustment`, `return_refund`, `correction`, `cancellation`: `SELECT` for
    Owner/Manager (+ the requester's own rows), `INSERT/UPDATE` via RPC only.
  - `chat_session`, `chat_message`: strictly `user_id = auth.uid()` (RA-3 owner-only access).
- Append-only tables must be protected by **revoking UPDATE/DELETE grants**, not only by policy absence,
  so a future policy mistake cannot silently open them.
- Every policy ships in the same migration as its table, and each one gets a negative test (Cashier cannot
  update `selling_price`; Cashier cannot read another user's chat; deactivated user gets nothing).

## 7. Database migration approach

Ordered, small, forward-only migrations (each independently reviewable):

1. `0001_extensions_and_enums.sql` — enums exactly as the ERD draws them (`movement_type`,
   `request_type`, `status`, `actor_context`, `sender_type`, `device_type`, `method_name`, `role_name`).
2. `0002_reference_and_identity.sql` — `role`, `payment_method` (+ seed rows cash/e-wallet),
   `user_account`, `user_device`.
3. `0003_product_and_inventory.sql` — `product`, `stock_movement`, `inventory_count`, `count_line`,
   `inventory_adjustment`.
4. `0004_sales.sql` — `sale`, `sale_line_item`, `payment`, `receipt` (unique `sale_id`), `payment` FK to
   `payment_method`.
5. `0005_reversals.sql` — `cancellation` (unique `sale_id`), `return_refund`, `correction` (XOR check
   constraint on the two nullable targets).
6. `0006_authorization_audit.sql` — `authorization` (`target_ref` text), `audit_log` (+ append-only grants).
7. `0007_chat.sql` — `chat_session`, `chat_message` (only if chat ships in this release).
8. `0008_functions.sql` — `confirm_sale`, `apply_inventory_adjustment`, `record_reversal`,
   `record_count`, `current_app_user()`.
9. `0009_rls.sql` — policies for every table.
10. `0010_views.sql` — report views (low stock, daily sales, payment summary, top sellers) so the UI does
    not hand-roll aggregates.

Conventions: `created_at timestamptz not null default now()`, money as `numeric(12,2)`, PKs as `bigint
generated always as identity` **except** `user_account.id` (see §8), FKs named `<table>_<col>_fkey`, and
one comment per table citing the FR it serves (keeps traceability visible in the database).

Types: `npx supabase gen types typescript --linked > types/database.types.ts`, committed, plus a CI check
that regeneration produces no diff.

## 8. The `UserAccount` ↔ `auth.users` decision (must be settled first)

The ERD's `UserAccount` has `password` with "not specified" type and a surrogate `user_id`. Supabase Auth
owns credentials. Recommended resolution: **`user_account.id uuid primary key references auth.users(id) on
delete restrict`**, with `password` deliberately **not** stored (credentials live in `auth.users`). This
makes RLS trivial and keeps one identity per person (BR-13). The alternative — keep an integer surrogate
plus a `auth_user_id unique` column — is more faithful to the drawing but adds a join to every policy.
**This is an owner decision, recorded in `OPEN_DECISIONS_AND_RISKS.md` §A-1; do not pick silently.**

## 9. Server-side transaction handling

The only safe design for BR-03/BR-04 (deduct exactly once, never oversell) is a single database
transaction. Implement as `SECURITY DEFINER` functions with `SET search_path = public, pg_temp`:

**`confirm_sale(payload jsonb)`**
1. `select … for update` the affected `product` rows (locks them; concurrent sales serialise).
2. Validate every line: product exists, `quantity > 0`, `quantity <= recorded_quantity` → else raise
   `insufficient_stock` (FR-056/057, BR-04).
3. Insert `sale` (`recorded_by = auth.uid()`, `payment_method_id`, `total_amount` computed server-side —
   never trust a client total, FR-053).
4. Insert `sale_line_item` with `unit_price` snapshotted from the product at sale time (G-11).
5. Insert `payment` (`amount_charged`, `amount_received`, conditional provider fields per decision).
6. Insert one `stock_movement` per line with `movement_type='sale'`, `sale_id`.
7. `update product set recorded_quantity = recorded_quantity - qty`.
8. Insert `receipt` (unique `sale_id`).
9. Insert `audit_log` with `actor_context` = `ai_assisted` when the action came through the AI proposal path.
10. Return the sale id + receipt id.

**`apply_inventory_adjustment(...)`** — requires an approved `authorization` row, reason non-empty, writes
the `stock_movement` of type `adjustment` + `audit_log`, updates quantity.
**`record_reversal(...)`** — writes cancellation/return/refund/correction; stock effect only after Q-A is
answered (see risks).
**`record_count(...)`** — writes `inventory_count` + `count_line` rows with `system_quantity` snapshot.

Idempotency: every offline-originated write carries a client-generated `idempotency_key uuid` (unique
index) so FR-104 ("no duplication or omission") is a database guarantee rather than a best effort.
Failure mode: functions raise typed errors (`insufficient_stock`, `not_authorized`, `already_cancelled`)
that the UI maps to plain-language messages (NFR-040).

## 10. API / server-action organisation

| Concern | Placement |
|---|---|
| Mutations (sale, movement, count, adjustment, reversal, product edit) | `app/**/actions.ts` server actions → RPC |
| Reads for pages | server components → RLS-scoped queries or views |
| Receipt sharing / print | `app/receipts/[saleId]/route.ts` (auth-checked) |
| AI proposal endpoint | `app/api/ai/propose-sale/route.ts` — returns a *transient* proposal; performs no writes (RA-2) |
| Chat | server actions + `chat_message` inserts; owner-scoped by RLS (RA-3) |
| Health/smoke | `app/api/health/route.ts` |

Conventions: every action file starts with `'use server'`, validates input with zod, returns a discriminated
result (`{ok:true, data}` / `{ok:false, code, message}`), never throws raw DB errors to the client, and
revalidates the affected paths.

## 11. Testing strategy

| Level | Tool | Minimum coverage |
|---|---|---|
| Unit | Vitest | money rounding, total computation, qty validation, role/permission matrix, date-period helpers |
| Database | `supabase start` + SQL scripts (or `supabase test db` with pgTAP) | `confirm_sale` deducts once; oversell raises; RLS denies Cashier price edits, denies deactivated users, denies foreign chat |
| E2E | Playwright | (1) sign in → sell 2 items → receipt shows correct totals; (2) oversell blocked; (3) Cashier cannot open reports; (4) count → difference → adjustment requires approval |
| Manual | — | mobile viewport check for the presentation device |

Keep the database tests as *SQL statements with expected errors*, not a framework, if time is short — the
value is in proving BR-03/BR-04/BR-13.

## 12. Vercel deployment configuration

- **No `vercel.json` needed** for a standard Next.js project; add one only for explicit requirements
  (e.g., a cron for nightly export, region pinning).
- Environments: **Preview** (every branch, pointing at the Supabase *dev* project) and **Production**
  (`main`, pointing at the production project). Set the three env vars per environment.
- Supabase Auth → URL configuration must allow the production domain and the preview domain(s).
- Build: `next build`; no custom build steps that require secrets at build time.
- First deploy smoke test: `/api/health` 200, sign-in works, one sale recorded, RLS denies a Cashier
  attempt to edit a product price.
- Backups (NFR-025..028) are a Supabase/platform concern: decide between Supabase's managed backups and a
  scheduled export; "restore" must be demonstrated once, or the requirement stays unmet.

## 13. Deliberate non-goals for the first implementation

PWA install prompts, push notifications, printer/barcode/e-wallet integrations (NFR-009/010 deferred),
deferred AI guidance (FR-105..109), multi-branch, offline conflict auto-merge heuristics, i18n beyond
English (NFR-039), and a custom design system. Nothing here is excluded from the product — it is sequenced
after the vertical slice in `PHASE_1_IMPLEMENTATION_PLAN.md`.
