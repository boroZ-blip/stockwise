# Stockwise

Mobile-first inventory management and a basic point of sale for a small retail
business, built with Next.js (App Router), TypeScript, Tailwind CSS, Supabase
(PostgreSQL, Auth, RLS) and deployed on Vercel.

This repository contains a working inventory and point-of-sale application, not
a foundation. Sign-in with four roles, product management, stock movements,
inventory counts, POS with an atomic sale record and a receipt, returns and
quarantine, approval workflows, operational reports, a daily closing summary, an
append-only audit trail and an advisory assistant are implemented, and an
automated test suite covers the rules.

Some Version 1 requirements are deliberately **not** built. They are listed under
**Known limitations** and traced one by one in
`implementation-planning/wave-6/WAVE-6_REQUIREMENTS_TRACEABILITY.md`.

## Current status

| Area | State | Evidence |
| --- | --- | --- |
| Authentication, sessions, four roles | Implemented | `src/lib/auth/`, `supabase/migrations/20261208100000_d2_1_owner_manager_capability_split.sql`, `tests/roles.test.ts` |
| Password recovery by email | Implemented (live proof pending project settings) | `src/app/auth/confirm/route.ts`, `src/app/account/password/`, `tests/account-recovery.test.ts` |
| Products, prices, low-stock levels | Implemented | `src/app/inventory/`, `list_products()` / `get_product()`, `tests/inventory-management.test.ts` |
| Stock movements, counts, adjustments | Implemented | `src/app/inventory/{movements,count,adjustments}/`, `tests/inventory-count.test.ts` |
| POS, sale record, receipt | Implemented | `src/app/pos/`, `create_sale`, `tests/pos-sale.test.ts` |
| Receipt re-open and print | Implemented | `src/app/reports/sales/[saleId]/receipt/`, `tests/receipt-view.test.ts` |
| Returns, refunds, cancellations, corrections, quarantine | Implemented | `src/lib/reversals/`, `src/app/inventory/quarantine/`, `tests/reversals.test.ts` |
| Reports and the daily closing summary | Implemented | `src/app/reports/`, `src/app/reports/closing/`, `tests/reports-closing.test.ts` |
| Audit trail with before/after values and paging | Implemented | `src/app/more/audit-trail/`, `tests/audit-presentation.test.ts`, `tests/audit-pagination.test.ts` |
| Advisory assistant (read-only) | Implemented, advisory only | `src/lib/ai/`, `implementation-planning/wave-6/evidence/AI-EVALUATION.md` |
| Offline recording and sync | **Deferred** | `WAVE-6_REQUIREMENTS_TRACEABILITY.md` (FR-099 to FR-104) |
| Account creation / provisioning UI | **Deferred** | `src/app/more/users/actions.ts`; accounts are seeded by `scripts/seed-test-users.mjs` |
| Payment-method administration | **Deferred** | needs SQL today; see the traceability row for FR-063 |
| Backup and restore | Procedure written, drill pending | `implementation-planning/wave-6/BACKUP_AND_RESTORE.md` |
| Cash-drawer reconciliation | **Not implemented, by design** | no cash count is stored; the closing summary says so |

## Stack

| Concern | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router, TypeScript) |
| Styling | Tailwind CSS v4 |
| Database | Supabase Cloud (PostgreSQL 17) |
| Auth | Supabase Auth, email + password, `@supabase/ssr` cookie sessions |
| Authorization | Server-side checks **and** PostgreSQL RLS |
| Hosting | Vercel |
| Supabase CLI | pinned in `docs/DEVELOPMENT.md` |

## Getting started

```bash
npm install
cp .env.example .env.local   # fill in the Supabase project URL and anon key
npm run dev
```

The app runs at http://127.0.0.1:3000.

There is **no local Supabase stack**: Docker is not required and `supabase start`
is out of scope. All schema changes are applied to the Stockwise cloud project
with `supabase db push`.

## Scripts

```bash
npm run dev         # development server
npm run build       # production build
npm run start       # serve the production build
npm run lint        # ESLint
npm run typecheck   # tsc --noEmit
npm run test        # vitest unit tests
```

## Database

Migrations live in `supabase/migrations` and are the source of truth for the
schema; the dashboard is never used to create tables.

```bash
npx supabase link --project-ref <ref>
npx supabase db push
```

Test accounts (fictional `.test` addresses) are provisioned with:

```bash
node scripts/seed-test-users.mjs
node scripts/seed-test-users.mjs --cleanup
```

## Known limitations

- **No offline mode.** Recording sales without a connection, and synchronising later, is not built.
- **No account-creation screen.** Accounts are provisioned with the seed script or by an administrator.
- **No cash-count reconciliation.** The system records charged, received and change; it does not count a
  drawer and must not be read as if it did.
- **Recovery needs project settings.** The email link must be allowed by the Supabase Redirect URLs, and
  the recovery template should use the token-hash form. The application handles both link shapes.
- **Movement history covers the newest 500 movements**, because the date and cursor arguments live in a
  migration that is prepared and not applied. The screen states this.
- **The assistant is rule-based and advisory.** Intent detection is keyword matching, and an optional
  language model only rephrases an answer that was already computed from permitted records.
- **No automated accessibility audit and no CI workflow.** Accessibility has been checked by hand.

## Documentation

- `implementation-planning/phase-0-audit/` — pre-implementation audit
- `implementation-planning/phase-1/` — Phase 1 implementation reports
- `implementation-planning/wave-6/` — current implementation plan, execution runbook, requirements
  traceability, decisions, implementation report and evidence
- `docs/DEVELOPMENT.md` — toolchain versions and local conventions
- `ERD_Documentation.pdf`, `Stockwise_Requirements_Definition_Report.pdf`,
  `UML_DocumentationFinal.pdf` — approved baselines (do not edit)
