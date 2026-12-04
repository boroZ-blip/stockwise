# Stockwise — Project Structure

```
AppDev/                                  ← workspace root = repository root
├── ERD_Documentation.pdf                ← approved baseline (unmodified)
├── Stockwise_Requirements_Definition_Report.pdf
├── UML_DocumentationFinal.pdf
├── implementation-planning/
│   ├── phase-0-audit/                   ← 7 audit reports (unmodified)
│   └── phase-1/                         ← these reports
├── docs/
│   └── DEVELOPMENT.md                   ← toolchain versions, CLI pin, conventions
├── src/
│   ├── app/
│   │   ├── layout.tsx                   ← root layout, metadata, viewport
│   │   ├── page.tsx                     ← "/" resolves to dashboard or login
│   │   ├── globals.css                  ← Tailwind entry + design tokens
│   │   ├── loading.tsx / error.tsx / not-found.tsx
│   │   ├── login/
│   │   │   ├── page.tsx                 ← public sign-in page
│   │   │   ├── login-form.tsx           ← client form (useActionState)
│   │   │   └── actions.ts               ← signIn / signOut server actions
│   │   ├── dashboard/
│   │   │   ├── layout.tsx               ← server-side gate (requireAccount)
│   │   │   ├── page.tsx                 ← role-aware dashboard, empty states
│   │   │   └── loading.tsx
│   │   └── unauthorized/page.tsx        ← no-account / deactivated / wrong role
│   ├── components/
│   │   ├── app-shell.tsx                ← header, desktop nav, mobile bottom bar
│   │   ├── icons.tsx                    ← inline SVG icon set
│   │   └── ui/                          ← button, input, card, badge,
│   │                                       empty-state, submit-button
│   ├── lib/
│   │   ├── env.ts                       ← zod validation of public env
│   │   ├── auth/
│   │   │   ├── roles.ts                 ← roles, permissions, nav, open notes
│   │   │   ├── routes.ts                ← protected paths, safe redirects
│   │   │   └── session.ts               ← getCurrentAccount / requireAccount /
│   │   │                                  requirePermission
│   │   └── supabase/
│   │       ├── client.ts                ← browser client
│   │       ├── server.ts                ← server client (cookie session)
│   │       └── proxy.ts                 ← session refresh + route guard
│   ├── proxy.ts                         ← Next.js 16 proxy entry (middleware)
│   └── types/database.ts                ← row/enum types used in Phase 1
├── supabase/
│   ├── config.toml                      ← CLI project config (cloud only)
│   ├── seed.sql                         ← intentionally empty of users
│   └── migrations/
│       ├── 20261204130000_initial_schema.sql
│       ├── 20261204130200_functions_and_guards.sql
│       ├── 20261204130400_rls_policies.sql
│       ├── 20261204130600_reference_data.sql
│       └── 20261204140000_grant_product_writes.sql
├── scripts/
│   ├── seed-test-users.mjs              ← provisions the four fictional accounts
│   └── verify-phase1.mjs                ← 32 live schema/auth/RLS checks
├── tests/
│   ├── roles.test.ts                    ← permission matrix unit tests
│   └── routes.test.ts                   ← route-guard unit tests
├── public/                              ← static assets (placeholder only)
├── next.config.ts                       ← Turbopack CSS rule, project root
├── vercel.json                          ← framework preset + sin1 region
├── eslint.config.mjs                    ← Next core-web-vitals + TS rules
├── vitest.config.mts                    ← unit-test config
├── tsconfig.json                        ← strict TS, "@/*" alias
├── .env.example                         ← variable names and descriptions only
├── .gitignore                           ← env files, secrets, build output
└── README.md
```

## Notes on the layout

- **No route groups.** Phase 1 has exactly one protected area (`/dashboard`), so
  route groups would add nesting without benefit. Adding `/pos`, `/products`,
  etc. under `dashboard/` or as sibling protected routes is a Phase 2 decision.
- **`src/proxy.ts`, not `middleware.ts`.** Next.js 16 renamed the middleware file
  convention to `proxy`; the exported function is `proxy`.
- **Two supabase modules, three call sites.** `lib/supabase/client.ts` is for
  Client Components only; `server.ts` is used by Server Components, Server
  Actions; `proxy.ts` handles the request-time session refresh.
- **Business logic is absent by design.** Every module link in the shell is
  rendered as disabled text with a "Phase 2+" / "Soon" marker, and no dashboard
  figure is invented.
- **Preserved material.** The three approved PDFs and the Phase 0 audit folder
  are untouched. Unrelated workspace material (`connec/`, `.cloud-attachments/`,
  `.freebuff/`, `.mcp.json`) is excluded from Git but left on disk.
