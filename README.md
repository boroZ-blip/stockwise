# Stockwise

Mobile-first inventory management and a basic point of sale for a small retail
business, built with Next.js (App Router), TypeScript, Tailwind CSS, Supabase
(PostgreSQL, Auth, RLS) and deployed on Vercel.

This repository currently contains the **Phase 1 foundation**: application
shell, authentication, the four-role authorization model, the approved database
schema as version-controlled migrations, and a preview deployment. The POS,
inventory, payment, reporting and AI modules are not implemented yet.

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

## Documentation

- `implementation-planning/phase-0-audit/` — pre-implementation audit
- `implementation-planning/phase-1/` — Phase 1 implementation reports
- `docs/DEVELOPMENT.md` — toolchain versions and local conventions
- `ERD_Documentation.pdf`, `Stockwise_Requirements_Definition_Report.pdf`,
  `UML_DocumentationFinal.pdf` — approved baselines (do not edit)
