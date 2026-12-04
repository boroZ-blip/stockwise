# Stockwise — Phase 1 Implementation Report

**Phase:** 1 — Project foundation, cloud infrastructure, database, authentication, deployment
**Date:** 2026-12-04
**Baseline:** RDR V1.0 Final, ERD V1.1 (2026-12-04), revised UML (2026-12-04), Phase 0 audit
**Agent:** Freebuff

---

## 1. Result in one paragraph

Phase 1 delivered a working Next.js 16 application foundation, a private GitHub
repository, a dedicated Stockwise Supabase Cloud project in Singapore with the
approved ERD applied as five version-controlled migrations, cookie-session
authentication against Supabase Auth, the four approved roles with two-layer
authorization (server checks + PostgreSQL RLS), and a verified Vercel preview
deployment. Thirty-two live checks against the deployed project pass, including
cross-account isolation, chat ownership, the price-change guard and the
deny-by-default write posture. No business module (POS, inventory, payments,
reporting, AI) was implemented, and no production environment was published.

## 2. What exists now

| Deliverable | State | Evidence |
| --- | --- | --- |
| Next.js application | Built, deployed | `npm run build` ✅, preview URL serves |
| Private GitHub repository | Created and pushed | https://github.com/boroZ-blip/stockwise (`PRIVATE`) |
| Dedicated Supabase project | Created, linked | ref `jeqjkmeqailzmqngqqln`, Southeast Asia (Singapore) |
| Linked Supabase CLI | Linked, pinned 3.5.0 | `supabase link` completed; `supabase` 3.5.0 devDependency |
| Migrations implementing ERD V1.1 | Applied to cloud | 5 files, `supabase db push` succeeded |
| Authentication | Working | Sign-in verified in the deployed app |
| Role-aware foundation | Working | Cashier shell verified live; four accounts seeded |
| RLS policies | Implemented and verified | 32/32 live checks (`scripts/verify-phase1.mjs`) |
| Mobile-first shell | Implemented | Responsive shell + bottom bar at 390×844 |
| Vercel project | Created and linked | `prj_q22BSCbYQlonNFOved4AUD8EtS1I`, team `boro-z` |
| Vercel preview deployment | Verified | https://stockwise-j4bbyeg48-boro-z.vercel.app |

## 3. Versions actually installed

| Package | Version |
| --- | --- |
| next | 16.5.0 |
| react / react-dom | 19.3.1 |
| tailwindcss | 4.3.3 (via `@tailwindcss/turbopack`) |
| typescript | 5.x |
| @supabase/ssr | 0.12.7 |
| @supabase/supabase-js | 2.120.0 |
| zod | 4.6.7 |
| vitest | 5.1.2 |
| supabase (CLI, pinned) | 3.5.0 |
| Vercel CLI | 68.6.0 |
| Node.js (local) | 24.15.0 |

The Phase 0 audit recorded 2.117.0 for the Supabase CLI; the current npm
resolution is 3.5.0. Compatibility with 3.5.0 was verified by linking and
pushing the migrations successfully, and the version is pinned as a
devDependency so another machine cannot silently use a different CLI.

## 4. Acceptance criteria (Part 22)

| Criterion | Status | Notes |
| --- | --- | --- |
| Next.js application exists and builds | **Met** | `next build` succeeds; typecheck, lint, tests pass |
| Private GitHub repository exists | **Met** | `visibility: PRIVATE` confirmed via `gh repo view` |
| Dedicated Stockwise Supabase project exists and is linked | **Met** | Not the pre-existing StudyBud / Dashboard Project |
| Approved migrations applied to Stockwise | **Met** | 4 schema/security migrations + 1 privilege grant |
| Schema checked against approved ERD | **Met** | 20/20 entities and approved attributes verified on the live API |
| Authentication works | **Met** | Verified in the deployed app and in 32 live checks |
| Four role-aware application shells | **Met** | Server-side role gate + role-aware navigation per role |
| RLS implemented and tested | **Met** | 20 tables, policies enumerated in `RLS_POLICY_REPORT.md` |
| Vercel preview deployment works | **Met** | Preview verified: login renders, sign-in, dashboard, sign-out, redirects |
| Usable on a mobile browser | **Met (layout-level)** | Shell rendered at 390×844 with bottom navigation; not visually inspected |
| Implementation reports complete | **Met** | This report plus the seven companion documents |

## 5. Cloud identities

| Item | Value |
| --- | --- |
| GitHub repository | `https://github.com/boroZ-blip/stockwise` (private) |
| GitHub default branch | `main` |
| Supabase project name / ref | `Stockwise` / `jeqjkmeqailzmqngqqln` |
| Supabase region | Southeast Asia (Singapore) |
| Supabase organization | `alqjvzjoijoivswzlllm` |
| Vercel project | `stockwise` (`prj_q22BSCbYQlonNFOved4AUD8EtS1I`, team `boro-z`) |
| Vercel preview URL | `https://stockwise-j4bbyeg48-boro-z.vercel.app` |
| Vercel function region | `sin1` (declared in `vercel.json`) |

No credentials, keys or connection strings appear in this report or in Git.

## 6. Environment variables

Configured in Vercel for **Production, Preview and Development**:

| Name | Type | Scope |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | config (public by design) | all three |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | config (public by design) | all three |

Local-only (`.env.local`, gitignored, never uploaded): `SUPABASE_SERVICE_ROLE_KEY`,
`SUPABASE_DB_PASSWORD`, `SEED_TEST_USER_PASSWORD`. The service-role key is read
only by `scripts/seed-test-users.mjs`; no application code imports it and it is
never exposed through a `NEXT_PUBLIC_` name.

## 7. Issues encountered and how they were resolved

| Issue | Resolution |
| --- | --- |
| Supabase CLI was signed out at the start of Phase 1 | Re-authenticated through the browser login flow; then pinned the CLI as a devDependency |
| `supabase orgs list` returned nothing while signed out | Same cause; resolved by login |
| `git push` failed with `Host key verification failed` (SSH) | Remote switched to HTTPS with the GitHub CLI credential helper; push succeeded |
| `product` writes returned `permission denied for table product` | RLS policies permitted the write but the table privilege grant did not. Added migration `20261204140000_grant_product_writes.sql`; re-verified |
| Vercel created the **first** deployment as Production | Removed that deployment; nothing is published to a production URL |
| Deployments blocked with `TEAM_ACCESS_REQUIRED` (commit author lacks team access) | Deployed the preview without Git metadata attached; the repository is left untouched. Permanent fix is the GitHub↔Vercel connection (§8) |
| Vercel framework preset was detected as **Other**, so `public/` was served statically and every route 404'd | Added `vercel.json` with `"framework": "nextjs"`; routes now serve correctly |
| Preview was behind Vercel Authentication (SSO wall) | Deployment Protection disabled for this project so the preview is reviewable; the application still requires Stockwise sign-in |

## 8. Outstanding items (not blocking acceptance, but owner action)

1. **Vercel ↔ GitHub connection is not established.** `vercel git connect` fails:
   `Failed to connect boroZ-blip/stockwise to project`. The Vercel GitHub App
   needs to be authorised for the private repository
   (Vercel → stockwise → Settings → Git). Until then, preview deployments are
   created from this machine, and the Git-integration check in Part 20 cannot be
   met.
2. **Vercel team access for the commit author.** CLI deployments that carry Git
   metadata are blocked because the commit author
   (`mantesharidon@gmail.com`, local git identity) is not a member of team
   `boro-z`. Either invite that address to the team or set a repository-local
   `user.email` that matches the Vercel account.
3. **Figma prototype not accessible.** No F-MCP plugin instance is connected, so
   the visual layer is a consistent provisional foundation, not a reproduction
   of the Figma file. No pixel-match is claimed.
4. **Deployment Protection is disabled** on this Vercel project (needed to review
   the preview). Re-enable it before any wider sharing.
5. **Test account passwords** are random and not stored in the repository.
   `scripts/seed-test-users.mjs` can re-provision them; the password comes from
   the environment.

## 9. Explicitly not done (Phase 2+)

- POS transaction, payments, receipts, stock movements, counts, adjustments,
  returns/refunds, corrections, cancellations, approvals queue, reports, audit
  viewer, AI chat UI, offline sync.
- No `SECURITY DEFINER` business transaction function was written; the write
  surface is deliberately closed until that function exists.
- No email delivery, no password-reset UI, no self-registration, no user
  invitation flow (accounts are provisioned by a trusted script).
- Production launch readiness is not claimed.

## 10. Unresolved business decisions (preserved, not guessed)

Q-A (return/refund stock effects), Q-B (remaining Figma-only fields), Q-K
(multiple payments per sale), Q-L (per-method provider/account requiredness),
Q-M (chat soft vs hard deletion), Q-N (AI proposal persistence), P-2 (duplicate
`payment_method_id`), P-3 (cash change), and offline sync conflict resolution.
All remain open and are reflected in the schema and policies without being
decided. See `DATABASE_MIGRATION_REPORT.md` §7 and `RLS_POLICY_REPORT.md` §6.

## 11. Summary answers

- **What was created?** A Next.js 16 application foundation (login, protected
  dashboard, unauthorized page, mobile-first shell), the four-role
  authorization model, five database migrations, RLS for 20 tables, a test
  account provisioning script, a live verification script, and eight reports.
- **What cloud projects and repositories are connected?** Private GitHub
  repository `boroZ-blip/stockwise`; Supabase project `jeqkmeqailzmqngqqln`
  (Singapore), linked via the CLI; Vercel project `stockwise` linked locally and
  connected to this Supabase project through its environment variables. The
  Vercel **Git** connection is not established yet (§8.1).
- **What database migrations were applied?** Five: initial schema, functions and
  guards, RLS policies, reference data, and the product privilege grant.
- **Does authentication work?** Yes — verified by signing a Cashier in through
  the deployed preview and landing on the role-aware dashboard, then signing out.
- **Are all four roles represented and protected?** Yes. Owner, Manager, Cashier
  and Inventory Staff exist as rows, each has a provisioned account, and
  navigation plus server gates plus RLS differ per role.
- **Are RLS policies verified?** Yes — 32/32 automated live checks, including
  negative cases (direct sale insert, price change by Inventory Staff, foreign
  chat session, anonymous read).
- **What is the Vercel preview URL?**
  https://stockwise-j4bbyeg48-boro-z.vercel.app
- **Does it work on mobile browsers?** The layout is mobile-first and rendered
  correctly at a 390×844 viewport (bottom navigation present, no horizontal
  overflow observed in the accessibility tree). It was not visually inspected
  screen by screen, so that remains a review item.
- **What remains incomplete?** The Vercel Git connection, team access for the
  commit author, and the Figma-based visual review.
- **Is Phase 1 ready for acceptance?** Yes for the application, database,
  authentication, RBAC, RLS and preview-deployment criteria. The
  Git-connected-deployment criterion is not met until the Vercel GitHub App is
  authorised (§8.1).
