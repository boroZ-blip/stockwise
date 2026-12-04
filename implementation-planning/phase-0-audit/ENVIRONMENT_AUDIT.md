# STOCKWISE — Phase 0 Environment Audit

**Audit date:** 2026-12-04
**Audit type:** Read-only. No files were modified, no packages installed, no migrations run, nothing deployed.
**Workspace root:** `C:\Users\iancr\Desktop\AppDev` (Windows, Git Bash shell)

---

## 1. Headline finding

**There is no Stockwise application in this workspace yet.** The folder contains the three approved
project documents (PDF) plus one unrelated third-party tool repository. There is no `package.json`, no
source directory, no framework, no database layer, no tests, and no git repository.

Every item below is therefore reported against that reality: nothing can be "verified as implemented"
because no implementation exists. This is a greenfield build inside an existing workspace folder, not
an audit of an existing codebase.

---

## 2. Repository and directory structure

```
AppDev/                                  (workspace root; also the freebuff project root)
├── .freebuff/                           freebuff tooling marker (project-id, .gitignore) — not Stockwise code
├── .cloud-attachments/                  freebuff attachment cache (imported conversation, unrelated)
├── .mcp.json                            MCP config — registers the `figwright` server (npx @figwright/mcp)
├── ERD_Documentation.pdf                approved revised ERD documentation, V1.1 (2026-12-04)
├── Stockwise_Requirements_Definition_Report.pdf   RDR V1.0 Final (2026-09-15, 36 pp.)
├── UML_DocumentationFinal.pdf           revised UML documentation, V1.0 (2026-12-04)
└── connec/FMCP/                         unrelated third-party Figma MCP toolkit (own package.json, docs, tests)
```

Verified properties:

| Item | Result |
|---|---|
| Git repository | **No.** `git rev-parse --is-inside-work-tree` → *fatal: not a git repository (or any of the parent directories)*. No `.git` folder, no root `.gitignore`, no branches, no remotes, no commit history. |
| Application source code | **None.** No `src/`, `app/`, `pages/`, `components/`, `lib/`, `api/` anywhere outside `connec/FMCP`. |
| `package.json` at root | **Absent.** The only `package.json` in the tree belongs to `connec/FMCP`. |
| Lockfile | **Absent.** No `package-lock.json`, `pnpm-lock.yaml`, `bun.lock`, `yarn.lock` for Stockwise. |
| `node_modules` | **Absent** at root. |
| Environment files | **None.** No `.env`, `.env.local`, `.env.example`, `.env.sample`, `.dev.vars` anywhere in the workspace. No environment variable names are documented for this project. |
| Build/CI configuration | **None.** No GitHub Actions, no `vercel.json`, no `Dockerfile`, no `Makefile`. |

### 2.1 The `connec/FMCP` directory

`connec/FMCP` is a self-contained third-party Figma MCP toolkit (own `package.json`, `tsconfig.json`,
~114 Markdown docs, its own test fixtures). It is **not** part of Stockwise, shares no dependencies with
it, and should not be treated as a Stockwise frontend or as a source of design tokens for this project.
Its presence means the workspace root is *not* a clean empty folder: a Stockwise scaffold must be
created at the root without disturbing `connec/`, `.freebuff/`, `.cloud-attachments/`, or the PDFs.

---

## 3. Toolchain actually available on this machine

| Tool | Version | Notes |
|---|---|---|
| Node.js | v24.15.0 | |
| npm | 11.12.1 | |
| Bun | 1.3.14 | runtime/packager available |
| Python | 3.14 (on PATH) | with `pypdf`, `pymupdf`; `pdftotext` present |
| Docker | CLI 29.8.0 installed | **daemon not running** — `docker` API pipe unreachable (`dockerDesktopLinuxEngine` not found). Local Supabase containers cannot start until Docker Desktop is started. |
| Supabase CLI | **not on PATH** (`where supabase` → not found). Resolvable through the npx cache: `npx --no-install supabase --version` → **2.117.0**. Current release is 3.5.0. | See `SUPABASE_READINESS.md` |
| Vercel CLI | **59.0.0**, installed globally via npm | See `VERCEL_READINESS.md` |

---

## 4. Frontend and backend frameworks

**None present.** No React/Next/Vue/Svelte/Astro dependency, no server framework, no ORM, no database
client, no CSS framework, no component library. There is nothing to "preserve" and therefore no
migration cost in choosing the stack — see `IMPLEMENTATION_ARCHITECTURE.md`.

---

## 5. UI components and design system

- No component library, design tokens, theme file, or CSS anywhere in the workspace.
- No Figma exports (`.fig`, `.svg`, `.png`, `.json` design tokens) for Stockwise. The only image in the
  tree is `connec/FMCP/assets/logo.png`, which belongs to the third-party toolkit.
- Design references exist **only as screen identifiers cited inside the PDFs** — e.g. `A01/A02` (login,
  recovery), `D01` (dashboard), `P01–P05` (POS flow), `I01–I08` (inventory flow), `M01–M07`
  (management/authorization/audit), `R01–R06` (reports). A Figma "Stockwise AI Experience — Phase 1
  Additions" prototype is referenced by title in the ERD source list, with no link and no date asserted.
- A Figma MCP bridge (`figma-mcp-bridge`) is configured for this machine, but a read-only check returned
  **no connected Figma files** ("No plugins connected"), so **no Figma file content was read** and the visual
  baseline remains unverified from inside the repository. The bridge can only see a file while the Figma
  plugin is open and attached.

**Consequence:** the approved screens are a behavioural confirmation source in the documents, but the
pixel-level design baseline is not in the repo. Phase 1 must either export the Figma frames or accept
that the UI will be designed from the documented flows.

---

## 6. Routes, pages, authentication, database integration

| Area | Status |
|---|---|
| Routes / pages | None. No route table can be audited. |
| Authentication implementation | None (no auth library, no middleware, no session handling, no Supabase client). |
| Database integration | None (no client, no schema, no connection string, no ORM). |
| Server API / server actions | None. |
| Background jobs / cron | None. |

---

## 7. Tests and test configuration

**None.** No test runner config (`vitest.config.*`, `jest.config.*`, `playwright.config.*`), no test
directory, no test scripts. The `connec/FMCP/tests` folder is unrelated third-party fixture data.

---

## 8. Documentation inventory (what actually exists, and its authority)

| File | Title / version inside the document | Size / pages | Date signal | Authority |
|---|---|---|---|---|
| `Stockwise_Requirements_Definition_Report.pdf` | Requirements Definition Report — **V1.0 Final** (36 pp.) | 786 KB | 2026-09-15 (corrected) | **Baseline requirements**: FR-001..114, NFR-001..047, BR-01..13, App B scope, App D clarifications |
| `ERD_Documentation.pdf` | ERD Documentation — **V1.1**, "author-approved revised version, 2026-12-04" | 2.26 MB, 28 pp. | 2026-12-04 | **Data-model baseline**: 20 entities, 29 relationships (REL-01..29), revision register RA-1..RA-4, provisional P-1..P-4, open Q-A..Q-N |
| `UML_DocumentationFinal.pdf` | UML Documentation — **V1.0**, "revised edition 2026-12-04" | 1.42 MB, 29 pp. | 2026-12-04 (latest file timestamp, 20:12) | **Behavioural baseline**: 7 rebuilt diagrams, synchronised to the revised ERD (REL-01..29), FR traceability |

Documented as existing but **not present in the workspace**:

- the interview transcript (`interview_qa1.pdf`, "Center Spot Garage organized Q&A, Q1..Q62");
- the editable diagram sources (`erd_stockwise.drawio`, `class_stockwise.drawio`, the other five diagrams);
- the gap log and extraction (`regenerateddiagrams/01-extraction.txt`, `02-gap-log.txt`);
- the Figma prototype and any exported frames;
- the "existing" legacy `UML.pdf` / `EDR.pdf` (correctly excluded as untrusted).

**Consequence:** the diagram *sources* cannot be edited or diffed from this workspace; only the rendered
PDFs are available. The interview transcript is not quotable beyond what the RDR/ERD/UML cite.

### 8.1 Consistency between the three documents

The ERD and UML were explicitly synchronised on 2026-12-04 (same entity/actor vocabulary, REL-01..29 in
both). The **RDR is not yet revised** for the four approved additions RA-1..RA-4 (Payment detail,
AI-assisted sale, persistent chat, ERD corrections); the ERD states this openly and marks the new items
as "project-author-approved, requirement ids pending". This is an intentional, documented gap — not a
defect to be silently patched during implementation.

Confirmed vs recommendation vs open — as the documents themselves classify them:

- **Confirmed:** all 104 FRs "Confirmed by Stakeholder Interview", 9 "Scope", 1 clarification (FR-072),
  plus NFRs (39 confirmed / 5 scope / 3 clarification) and BR-01..13.
- **Project-author-approved additions (not stakeholder requirements):** RA-1..RA-4 in the ERD;
  AI-01..AI-03 and NEW-01..03 identifiers in the UML, all marked "pending".
- **Open business decisions:** ERD Q-A..Q-N and UML Q-A..Q-J plus P-2/P-3/P-4 — see
  `OPEN_DECISIONS_AND_RISKS.md`.

---

## 9. Deployment configuration

**None.** No `vercel.json`, no `.vercel/` project link, no build script, no documented environment
variable names, no hosting configuration of any kind. Detail in `VERCEL_READINESS.md`.

---

## 10. Security / hygiene observations from the audit

- No secret files exist in the workspace, so nothing sensitive was found or disclosed. No values are
  reproduced in this report; no tokens were printed.
- The authenticated Supabase CLI and the (invalid) Vercel token live in user-level configuration outside
  the project, not in the repository.
- `.mcp.json` registers `npx -y @figwright/mcp@latest` — a *floating* version. Acceptable for local
  tooling, but it means the toolchain can change without notice; unrelated to the app's own dependencies.
- Because there is no git repository, there is currently **no history, no rollback point, and no
  review workflow** for implementation work.

---

## 11. Summary table — ready or not?

| Capability | State |
|---|---|
| Frontend framework | Absent — free choice |
| Backend / API layer | Absent |
| Database / Supabase project | Absent (no link, no schema) — CLI authenticated, see readiness doc |
| Auth | Absent |
| Tests | Absent |
| Design assets | Only PDF-embedded references; no Figma export |
| Git version control | **Absent** |
| Deployment configuration | Absent |
| Approved documentation | **Present and current** (RDR V1.0 + ERD V1.1 + UML revised) |

**Conclusion:** the *documentation* is implementation-ready; the *repository* is empty. Phase 1 starts
from scaffolding, not from modification.
