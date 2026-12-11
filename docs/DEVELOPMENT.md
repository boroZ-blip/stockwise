# Development reference

Toolchain actually used for the Phase 1 foundation on the project owner's machine
(Windows 11, Git Bash). Recorded from the real environment, not from assumptions.

## Versions

| Tool | Version | Notes |
| --- | --- | --- |
| Node.js | v24.15.0 | matches the Vercel project's Node setting family |
| npm | 11.12.1 | npm lockfile is committed (`package-lock.json`) |
| Next.js | 16.5.0 | App Router with Turbopack builds |
| React | 19.3.1 | |
| Tailwind CSS | 4.3.3 | compiled through `@tailwindcss/turbopack` |
| TypeScript | 5.x | `strict: true` |
| @supabase/ssr | 0.12.7 | cookie-based session handling |
| @supabase/supabase-js | 2.120.0 | |
| zod | 4.6.7 | environment validation |
| Vitest | 5.1.2 | unit tests |
| **Supabase CLI** | **3.5.0 (pinned)** | run via `npx supabase@3.5.0` or the installed 3.5.0 |
| Vercel CLI | 68.6.0 | |

### Supabase CLI pin

The Phase 0 audit found the CLI resolving from the npm cache at 2.117.0 while
3.5.0 was the latest release. `npx supabase --version` now resolves **3.5.0**, and
that version was used for `link` and `db push`. Pin it in CI and on other
machines:

```bash
npx supabase@3.5.0 --version
```

Do not silently upgrade the CLI: migration behaviour and `config.toml` keys are
version-sensitive, and this project's migrations were applied and verified with
3.5.0.

## Supabase workflow (cloud only)

Docker is installed on this machine but is **not** part of the workflow.
`supabase start` and any local stack are explicitly out of scope.

```bash
npx supabase@3.5.0 login
npx supabase@3.5.0 link --project-ref <stockwise-ref>
npx supabase@3.5.0 db push          # apply supabase/migrations to the cloud project
```

Schema changes are made **only** through new files in `supabase/migrations`. The
Supabase dashboard is never used to create or alter tables.

## Environment variables

Copy `.env.example` to `.env.local`. Never commit `.env.local`; it is ignored.

| Variable | Scope | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | browser + server | project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | browser + server | publishable/anon key; RLS is the gate |
| `SUPABASE_SERVICE_ROLE_KEY` | local tooling only | test-account seeding; never imported by app code |
| `SUPABASE_DB_PASSWORD` | local tooling only | database password for CLI operations |
| `SEED_TEST_USER_PASSWORD` | local tooling only | password for the fictional test accounts |

`src/lib/env.ts` validates the two public values with zod and fails with a
readable message, rather than letting a missing variable surface as an opaque
runtime error.

## Commands

```bash
npm run dev         # http://127.0.0.1:3000
npm run build       # production build (Turbopack)
npm run typecheck   # tsc --noEmit
npm run lint        # eslint
npm run test        # vitest run
```

## Conventions

- `src/app` holds routes; route groups are not used because Phase 1 has a single
  protected area (`/dashboard`).
- Authorization is always re-checked on the server (`requireAccount`,
  `requirePermission`) — a hidden UI control is never treated as security.
- Business writes are reserved for atomic PostgreSQL functions; the browser does
  not perform multi-table writes.
- Products always start with `recorded_quantity = 0` (`create_product` accepts
  no quantity parameter; verified live for every role in Phase 0). Opening
  stock increases quantity only through `record_received_stock`; no UI accepts
  an initial quantity and no migration may relax the Phase C revokes on
  `product` without a revision note.
- Comments cite requirement ids (FR-/BR-/NFR-) or ERD/assumption ids (REL-, G-,
  Q-, P-, RA-) so decisions stay traceable to the approved baseline.
