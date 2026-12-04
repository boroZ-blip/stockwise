# STOCKWISE — Supabase Readiness

**Audit date:** 2026-12-04 · **Read-only.** No project was linked, unlinked, reset, created, migrated,
seeded or modified. No credential value is reproduced anywhere in this document.

---

## 1. Verdict

The Supabase **CLI is installed and authenticated**, but **this workspace is not linked to any Supabase
project**, and **no Stockwise Supabase project was found among the projects visible to the
authenticated account**. There is no local `supabase/` directory, no `config.toml`, no migrations, no
generated types, no seeds, no functions and no RLS policies.

In short: the *tool* is ready; the *project link and schema* do not exist.

---

## 2. CLI installation and health

| Check | Command | Result |
|---|---|---|
| On PATH | `where supabase` | **Not found.** The CLI is not globally installed (`npm ls -g` contains no `supabase`). |
| Runnable | `npx --no-install supabase --version` | **2.117.0** — resolvable from the npx cache |
| Up to date? | CLI self-check | Latest is **3.5.0**; installed is 2.117.0 |
| Authenticated | `npx --no-install supabase projects list` | **Yes** — the command returned the project list for the signed-in account (so an access token exists in user-level config, outside the repository) |
| Local stack | `npx --no-install supabase status` | `Not linked.` and Docker API unreachable |
| Docker | `docker --version` → 29.8.0; daemon | **Daemon not running** (`npipe:////./pipe/dockerDesktopLinuxEngine` not found). `supabase start` cannot work until Docker Desktop is launched. |

Practical consequences:

1. Commands must be invoked as `npx supabase …` (or the global package installed) until the CLI is on PATH.
2. Two CLI generations are in play. Migrations and `gen types` behaviour is broadly stable across 2.x/3.x,
   but the version must be pinned before Phase 1 so that generated files and CI match. **Decision needed**
   (see §9).
3. Local development requires Docker Desktop to be started by the user; it is not currently running.

---

## 3. Project linkage

```
$ npx supabase projects list
Cannot find project ref. Have you run supabase link?

   LINKED | ORG ID              | REFERENCE ID        | NAME              | REGION                 | CREATED AT (UTC)
   -------|---------------------|---------------------|-------------------|------------------------|---------------------
          | alqjvz…             | rrqn…               | StudyBud          | Oceania (Sydney)       | 2026-09-07
          | alqjvz…             | clae…               | Dashboard Project | Northeast Asia (Tokyo) | 2026-09-04
```

- **No project is linked** in this workspace (`Cannot find project ref`, `supabase status` → `Not linked.`).
- No `.temp/project-ref`, no `supabase/.temp`, no `supabase/config.toml` anywhere in the workspace.
- The two visible projects belong to other work (StudyBud, Dashboard Project). **Neither is Stockwise.**
  Project references are masked in this report; they are identifiers, not secrets, but they are not needed
  here.

**Therefore the current environment points to neither a development nor a production Stockwise
database.** There is no Stockwise Supabase project to point at. Creating one is an owner decision and was
explicitly out of scope for this audit.

---

## 4. Local Supabase configuration

| Item | Result |
|---|---|
| `supabase/` directory | **Absent** |
| `supabase/config.toml` | **Absent** (no `config.toml` anywhere outside `connec/FMCP`) |
| `supabase/migrations/` | **Absent** — 0 migration files |
| `supabase/seed.sql` / `supabase/seeds/` | **Absent** |
| `supabase/functions/` (edge functions) | **Absent** |
| `supabase/tests/` | **Absent** |
| Generated DB types (`database.types.ts` or equivalent) | **Absent** |
| Local stack state (`.branches`, `.temp`, volumes) | **Absent** |

`supabase init` has never been run in this workspace.

---

## 5. Remote database, auth, tables, functions, RLS

| Question | Answer |
|---|---|
| Database tables present? | **Cannot verify.** No project is linked, and linking was prohibited by the audit scope. Nothing was queried against a remote database. |
| Functions / triggers present? | **Cannot verify** (same reason). |
| RLS policies present? | **Cannot verify** remotely. **Locally: none exist** — there is no migration and no SQL file in the workspace, so no RLS is version-controlled anywhere. |
| Authentication configured? | **Local: no** (`config.toml` absent, so no local auth settings, no site URL, no redirect allow-list, no email templates). **Remote: cannot verify.** |
| Seed/demo data? | **None.** |
| Environments (dev/prod separation) | **None.** No project, no branch, no preview/production split. |

Nothing about the remote state is asserted in this document; every remote row above is honestly
"cannot verify" rather than "absent".

---

## 6. Credentials and environment variables found

- Workspace environment files: **none** (no `.env`, `.env.local`, `.env.example`, `.dev.vars`).
- No environment-variable *names* are documented anywhere for Stockwise, so the expected Supabase keys
  (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and any server-only key) are **not yet
  defined in this project**.
- No Supabase key, service-role key, JWT secret, database password, access token or project reference was
  read, printed, or stored by this audit. The CLI's own token lives in the user's home configuration and
  is correctly outside the repository.

---

## 7. What this means for implementation

Because nothing exists, the Supabase work in Phase 1 is entirely additive and must be *designed* from the
approved ERD rather than discovered:

1. `supabase init` to create `config.toml` (local dev, auth settings, seed hook).
2. One baseline migration that creates the 20 entities and 29 relationships from
   `ERD_Documentation.pdf` V1.1 — **including the approved corrections** (mandatory-unique
   `Receipt.sale_id`, nullable `StockMovement.sale_id`, `Correction` XOR targets, count/adjustment
   attribution FKs, minimum one line per sale enforced in the write path).
3. RLS enabled on every table, with role-aware policies driven by a `UserAccount`↔`auth.users` link and a
   role lookup (Owner / Manager / Cashier / Inventory Staff).
4. `seed.sql` with the seeded PaymentMethod rows (cash, e-wallet) and a demo role set.
5. RPC functions for the multi-table atomic operations (sale confirmation, adjustment application,
   reversal application) — see `IMPLEMENTATION_ARCHITECTURE.md`.
6. Type generation into the app's types directory, and a CI check that types are current.

### 7.1 Blocking dependencies (must be resolved before schema work starts)

| # | Blocker | Owner action required |
|---|---|---|
| B-1 | No Stockwise Supabase project exists in the account | Owner creates (or authorises creation of) the project, or confirms an existing project ref to link |
| B-2 | Workspace not linked | `supabase link --project-ref …` after B-1 |
| B-3 | Docker Desktop not running | Start Docker Desktop for the local stack |
| B-4 | CLI version gap (2.117.0 vs 3.5.0) and not on PATH | Decide and pin a CLI version (recommend installing a pinned version locally as a dev dependency so the version is reproducible) |
| B-5 | Service-role key / DB URL not yet held in the project | Create `.env.example` with the required *names* and set values locally (never committed) |

---

## 8. Confirmations of what was NOT done (scope discipline)

- Did not run `supabase init`, `link`, `unlink`, `start`, `stop`, `db reset`, `db push`, `migration new`,
  `migration up`, `gen types`, or `secrets set`.
- Did not apply or generate any migration.
- Did not create, rename, pause, or delete any Supabase project, branch, table, function, or policy.
- Did not read or print any credential. The only network call made was the read-only
  `projects list`, needed to answer "is the CLI authenticated and is a Stockwise project present?".

---

## 9. Supabase decisions required before Phase 1 coding

1. **Project topology**: one project for both preview and production, or two (recommended: dev project +
   production project, or production + Supabase branching). *Owner decision.*
2. **Auth strategy**: Supabase Auth (email/password) as the identity provider, with `UserAccount` as the
   application profile table (`user_account.id = auth.users.id`) — or keep a separate surrogate key and a
   link column. This choice determines every RLS policy and every FK. See `OPEN_DECISIONS_AND_RISKS.md`
   §A-1.
3. **Where authorization lives**: RLS-only, or RLS + server-side checks (recommended: both).
4. **CLI version pinning** (§7.1 B-4).
5. **Local development model**: full local stack (`supabase start`) vs. a hosted dev project. Docker must
   run for the former.
