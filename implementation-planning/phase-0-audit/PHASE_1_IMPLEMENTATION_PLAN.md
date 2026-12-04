# Stockwise — Phase 1 Implementation Plan

**Precondition:** the owner reviews `implementation-planning/phase-0-audit/` and authorises Phase 1.
**Objective of Phase 1:** a deployable, authenticated, mobile-first application shell with the approved
database schema under version control, RLS proven, and the product/inventory read-write basics working —
**not** the full POS. The POS sale transaction is Phase 2.

Why this boundary: every later feature (POS, reversals, reports, AI) depends on identity, roles, the
schema, and the atomic write path. Phase 1 delivers those foundations plus one honest vertical slice
(product list → product edit under authorization), so the riskiest unknowns (identity model, RLS, role
enforcement, deploy pipeline) are settled before feature work piles on top.

---

## 0. Blocking owner decisions (must be answered before M1)

| # | Decision | Blocks | Reference |
|---|---|---|---|
| D-1 | `UserAccount` identity: `uuid = auth.users.id` vs integer surrogate + `auth_user_id` | Every migration, RLS policy, FK | `OPEN_DECISIONS_AND_RISKS.md` §A-1 |
| D-2 | Supabase topology: single project vs dev + production projects | Env vars, linking, Vercel envs | `SUPABASE_READINESS.md` §9 |
| D-3 | Create/link the Stockwise Supabase project | Any migration | `SUPABASE_READINESS.md` §7.1 |
| D-4 | Pin the Supabase CLI version (2.117.0 cached vs 3.5.0 current) | Reproducible migrations/types | `SUPABASE_READINESS.md` §7.1 B-4 |
| D-5 | Payment model stance for Phase 1 (write both `payment_method_id`s provisionally) | `payment` table shape | `OPEN_DECISIONS_AND_RISKS.md` §A-2/A-3 |

Owner actions that are physical, not code: start Docker Desktop; run `vercel login`.

---

## 1. Milestones, tasks, dependencies

### M0 — Repository baseline (no app code)

| Task | Depends on | Verification |
|---|---|---|
| 0.1 `git init` at workspace root; add a root `.gitignore` covering `node_modules`, `.next`, `.env*`, `supabase/.temp`, `.vercel` | — | `git status` shows a clean tree after the first commit |
| 0.2 First commit containing the three PDFs + `implementation-planning/` (no application code) | 0.1 | `git log --oneline` shows one commit; PDFs tracked |
| 0.3 Confirm `connec/`, `.freebuff/`, `.cloud-attachments/` are ignored or tracked deliberately — **do not delete** | 0.1 | `git ls-files` review |
| 0.4 Write `docs/permissions-matrix.md`: one table, capabilities × {Owner, Manager, Cashier, Inventory Staff}, each cell citing FR/BR | 0.2 | Every capability row cites an FR or BR; no invented capability |

*Files likely created:* `.gitignore`, `docs/permissions-matrix.md`.
*Exit criteria:* version control exists and the authorization table is written **before** any role check is coded.

### M1 — Application scaffold

| Task | Depends on | Verification |
|---|---|---|
| 1.1 `package.json` (Next.js App Router, TypeScript strict, Tailwind), `tsconfig.json`, `next.config.ts`, ESLint/Prettier | M0 | `npm run build` succeeds on the untouched scaffold |
| 1.2 App shell: `app/layout.tsx`, `app/(app)/layout.tsx`, mobile-first navigation, `app/page.tsx` redirect | 1.1 | `npm run dev` serves the shell at 127.0.0.1; layout renders at 390 px width without horizontal scroll |
| 1.3 `lib/supabase/{browser,server,middleware}.ts`, `middleware.ts` session refresh | 1.1, D-2 | Unauthenticated request to `/(app)/…` redirects to `/login`; authenticated request passes |
| 1.4 `.env.example` (names only) + `.env.local` for the dev project | D-2 | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` documented; no value committed |
| 1.5 `app/api/health/route.ts` returning app + DB reachability | 1.3 | `GET /api/health` → 200 with `{app:true, db:true}` |

*Files likely created:* `package.json`, `package-lock.json`, `tsconfig.json`, `next.config.ts`,
`tailwind.config.ts`, `postcss.config.mjs`, `app/layout.tsx`, `app/page.tsx`, `app/globals.css`,
`middleware.ts`, `lib/supabase/browser.ts`, `lib/supabase/server.ts`, `lib/supabase/middleware.ts`,
`app/api/health/route.ts`, `.env.example`, `.env.local`.
*Exit criteria:* build passes, session middleware works, health endpoint proves DB connectivity.

### M2 — Database baseline (schema only, no feature code)

| Task | Depends on | Verification |
|---|---|---|
| 2.1 `npx supabase init`; commit `supabase/config.toml` | D-3, Docker running | `supabase start` brings the stack up; `config.toml` committed |
| 2.2 `0001` enums + `0002` role/payment_method/user_account/user_device | D-1 | `supabase db reset` applies cleanly; enums match the ERD exactly (`movement_type`, `request_type`, `status`, `actor_context`, `sender_type`, `device_type`, `method_name`, `role_name`) |
| 2.3 `0003` product/stock_movement/inventory_count/count_line/inventory_adjustment | 2.2 | Tables created with FKs per REL-14/15/16/17/18/24/25; unique `(count_id, product_id)` recorded as a deliberate design recommendation |
| 2.4 `0004` sale/sale_line_item/payment/receipt | 2.3 | `receipt.sale_id` **NOT NULL UNIQUE**; minimum one line enforced in the write path, not by a DB constraint that the model does not draw |
| 2.5 `0005` cancellation/return_refund/correction | 2.4 | `cancellation.sale_id` UNIQUE; `correction` has a CHECK enforcing exactly one of the two targets (RA-4) |
| 2.6 `0006` authorization/audit_log | 2.5 | `audit_log` has no UPDATE/DELETE grant; `authorization.status` only `pending|approved` |
| 2.7 `seed.sql`: roles, `payment_method` (cash, e-wallet) | 2.2 | `supabase db reset` seeds both; a fresh reset is reproducible |
| 2.8 `npx supabase gen types typescript` → `types/database.types.ts`, committed | 2.6 | Regeneration produces no diff |

*Files likely created:* `supabase/config.toml`, `supabase/migrations/0001…0006_*.sql`,
`supabase/seed.sql`, `types/database.types.ts`.
*Exit criteria:* a reviewer can read the migration set top-to-bottom and map every table to an ERD entity;
no table exists that is not in the ERD (and none of the 20 is missing).

### M3 — RLS and role enforcement

| Task | Depends on | Verification |
|---|---|---|
| 3.1 `current_app_user()` security-definer helper returning (id, role, status) | 2.6, D-1 | Callable by `authenticated`; returns null for anonymous |
| 3.2 `0009_rls.sql`: enable RLS on all tables; read policies for active users; write paths restricted | 3.1 | `select` denied when unauthenticated; denied when `status='deactivated'` |
| 3.3 Chat table policies (only if chat ships in Phase 1; otherwise defer to Phase 3) | 3.2 | owner-only select/delete |
| 3.4 Negative tests: Cashier cannot update `selling_price`, cannot delete `audit_log`, cannot read another user's chat | 3.2 | SQL assertions fail with permission denied / 0 rows |
| 3.5 `lib/auth/{session,require-role}.ts` using the permissions matrix from 0.4 | 3.2, 0.4 | Unit tests cover every role × capability cell |

*Files likely created:* `supabase/migrations/0009_rls.sql`, `lib/auth/session.ts`,
`lib/auth/require-role.ts`, `tests/db/rls.test.sql` (or pgTAP), `tests/unit/permissions.test.ts`.
*Exit criteria:* RLS is the enforcement point, server-side guards mirror it, and denial is tested rather
than assumed.

### M4 — Authentication slice (sign in / sign out / reset / deactivation)

| Task | Depends on | Verification |
|---|---|---|
| 4.1 `app/(auth)/login/page.tsx` + server action (email+password) | M1, M3 | Wrong password shows a plain-language error (NFR-040); correct sign-in lands on the role home |
| 4.2 Sign-out action + session teardown (FR-006) | 4.1 | After sign-out, back-navigation to an `(app)` route redirects to login |
| 4.3 `app/(auth)/reset/page.tsx` using Supabase email recovery (FR-007) | 4.1 | Reset email sent; new password accepted; expired link handled |
| 4.4 Deactivation enforcement (FR-008/009) | 4.3 | A deactivated account cannot sign in and cannot read data even with a live token |
| 4.5 Owner-only account list + role assignment (FR-022) | 4.1 | Cashier receives 403 on the action; Owner can change a role |

*Files likely created:* `app/(auth)/login/page.tsx`, `app/(auth)/login/actions.ts`,
`app/(auth)/reset/page.tsx`, `app/(auth)/reset/actions.ts`, `app/(app)/settings/accounts/page.tsx`,
`app/(app)/settings/accounts/actions.ts`.
*Exit criteria:* all four actors can sign in; role distinguishes their home screen; deactivation is
demonstrably effective.

### M5 — Product & inventory vertical slice (first real business feature)

| Task | Depends on | Verification |
|---|---|---|
| 5.1 `app/(app)/products/page.tsx` (list + search) + `[id]` detail | M3, M4 | Inventory Staff and Owner see the list; unauthenticated does not |
| 5.2 Create/edit product (name, brand, variant, price, cost, qty, low-stock, supplier) with zod validation | 5.1 | Invalid price/qty rejected server-side; Cashier cannot reach the edit action (403) |
| 5.3 Price/cost change goes through the authorization path (FR-015/021) — minimum: Owner/Manager only | 5.2 | Cashier price edit is refused with a clear message |
| 5.4 `record_movement` RPC for received/damaged/missing (FR-035..043) writing movement + quantity update + `recorded_by` | 5.2 | Recording a movement changes `recorded_quantity` by exactly the signed quantity; `recorded_by` is the signed-in user |
| 5.5 `app/(app)/inventory/movements/page.tsx` list | 5.4 | Movement history reflects RPC writes with attributed user |
| 5.6 Money/qty helpers (`lib/money.ts`, integer-cents) used everywhere | 5.2 | Unit tests: rounding, totals, negative/zero rejection |

*Files likely created:* `app/(app)/products/page.tsx`, `app/(app)/products/[id]/page.tsx`,
`app/(app)/products/actions.ts`, `app/(app)/inventory/movements/page.tsx`,
`app/(app)/inventory/movements/actions.ts`, `lib/money.ts`, `lib/validation/product.ts`,
`supabase/migrations/0008_functions.sql` (movement part), tests.
*Exit criteria:* one true end-to-end business write exists with attribution, validation, and RLS — the
template the POS transaction will follow.

### M6 — Deployment pipeline (preview first)

| Task | Depends on | Verification |
|---|---|---|
| 6.1 Push the repository to a remote; connect it to Vercel | M0, Vercel login | Vercel builds the branch |
| 6.2 Set env vars per environment (Preview → dev Supabase, Production → prod) | 6.1, D-2 | No secret in the repo; names match `.env.example` |
| 6.3 Add the Vercel domains to Supabase Auth redirect allow-list | 6.2 | Sign-in works on the preview URL |
| 6.4 Smoke test on the deployed preview | 6.2/6.3 | `/api/health` 200; sign-in; product list loads; a Cashier cannot edit a price (RLS proven on the real origin) |

*Files likely created:* none beyond possible `vercel.json` (only if a real override is needed).
*Exit criteria:* a preview URL that a second person can open and use — the presentation's safety net.

---

## 2. Suggested commit/PR sequence

1. `chore: initialise repository with approved documentation`
2. `docs: add role permission matrix derived from FR-010..022 / BR-05..07`
3. `feat: scaffold Next.js app shell with Supabase session middleware`
4. `feat(db): add enum and identity schema`
5. `feat(db): add product and inventory schema`
6. `feat(db): add sales, payment and receipt schema`
7. `feat(db): add reversals, authorization and audit schema`
8. `feat(db): enable RLS with role-aware policies`
9. `feat(auth): sign in, sign out, password reset, deactivation`
10. `feat(products): list, detail, create, edit with authorization`
11. `feat(inventory): record received/damaged/missing movements`
12. `chore: deploy preview with per-environment configuration`

Each PR should state which FR/BR it satisfies, so the traceability survives into code review.

---

## 3. Verification criteria for Phase 1 as a whole

Phase 1 is done when **all** of the following are true and demonstrated (not asserted):

1. `npm run build` and `npm run lint` pass; TypeScript strict with no `any` in `lib/`.
2. `supabase db reset` reproduces the schema from scratch, seeds roles and payment methods, and applies all
   RLS policies.
3. `types/database.types.ts` regenerates with no diff.
4. Negative RLS tests pass: anonymous, deactivated, Cashier-price-edit, foreign-chat-read.
5. Drawer of checks on the running app: sign in as each of the four seeded roles; role home differs;
   Cashier cannot open product edit; Owner can; movement recording updates quantity and attribution.
6. Deployed preview: `/api/health` 200, sign-in works on the Vercel origin, and one RLS denial reproduces
   there (proving the deployed environment is not using a permissive key).
7. `docs/permissions-matrix.md` matches the implemented guards cell-for-cell.
8. No open decision from §0 has been silently resolved in code (grep the codebase for the provisional
   markers: `payment_method_id` dual-write, conditional provider fields, no change column, no rejection
   status).

---

## 4. Explicitly out of Phase 1

POS sale transaction and `confirm_sale` (Phase 2), receipts UI and printing (Phase 2), physical counts and
adjustment approval workflow (Phase 2), reversals (Phase 3), all eight reports + dashboard (Phase 3),
audit review UI (Phase 3), AI-assisted sale and chat (Phase 4), offline queue (Phase 4), automated daily
backup/restore demonstration (Phase 3/4, partly platform work).

Sequencing rationale: the sale transaction is the single highest-risk piece (locks, oversell prevention,
idempotency, audit) and it should be built on a proven schema and RLS foundation, not alongside it.

---

## 5. Safest first milestone (single answer)

**M0 + M1 + M2 with a deployed preview and no business features.** Concretely: initialise git, scaffold
Next.js + Supabase clients, create the migration set for the approved 20-entity ERD with RLS, seed roles and
payment methods, and deploy a preview that shows a login screen and an empty authenticated shell. It is
small, reversible, proves the identity/RLS/deploy trio, and every subsequent feature lands on a foundation
that has already been verified once.

---

## 6. What must be true before the live presentation

- Seeded demo data: ~8–12 products across variants, two payment methods, four accounts (one per role),
  and one completed sale so every screen has content.
- The demonstrated sale must be executed **once** end-to-end and shown to deduct stock atomically.
- Anything provisional (one payment per sale, no cash-change rule, no return stock effect, no offline
  conflict handling, no rejected-authorization state) is disclosed in the demo script rather than papered
  over. This keeps the presentation consistent with the approved documents.
