# STOCKWISE — Feature Implementation Matrix

**Audit date:** 2026-12-04 · Status assessed by inspection of the workspace only.

Status vocabulary, applied strictly:

- **Already implemented** — working code exists in the repository.
- **Partially implemented** — some code exists and covers part of the feature.
- **Not implemented** — no code exists.
- **Cannot verify** — the artefact is remote or unavailable, so no claim can be made.

**Governing rule applied:** UI mockups, Figma references, and requirement statements do **not** count as
implementation. A documented requirement is a specification, not a feature.

---

## 1. Repository-wide result

The workspace contains **no application code** (`ENVIRONMENT_AUDIT.md` §2–§7). Therefore:

- **0 features are Already implemented.**
- **0 features are Partially implemented.**
- Every application-level feature is **Not implemented**.
- Database-side state (tables, RLS, auth configuration) is **Cannot verify** remotely, and **absent**
  locally (no migrations, no `supabase/` directory).

There is no git history, so there is no evidence of prior partial work that could have been reverted or
stashed. The only non-Stockwise code in the tree (`connec/FMCP`) is a third-party Figma toolkit and
implements none of these features.

---

## 2. Feature matrix

| # | Feature | Approved baseline (source) | Status | Evidence / notes |
|---|---|---|---|---|
| 1 | Authentication (sign in/out, individual accounts, session) | FR-001..006, BR-13, NFR-029 | **Not implemented** | No auth library, no Supabase client, no middleware, no login page. |
| 2 | Password reset via registered email or mobile | FR-007, NFR-034 | **Not implemented** | Figma screen A02 referenced in docs only; no code. |
| 3 | Account deactivation (lost device) | FR-008/009 | **Not implemented** | No code; the `UserAccount.status {active\|deactivated}` enum exists only on paper. |
| 4 | User account & role management | FR-022 | **Not implemented** | No admin screen, no role tables. |
| 5 | Owner role | FR-010, BR-06, NFR-031 | **Not implemented** | Roles exist only as a documented enum (`Role.role_name`). |
| 6 | Manager role ("where appointed") | FR-011, BR-06, App D-2 | **Not implemented** | Same. Scope difference Owner vs Manager still open (Q-E). |
| 7 | Cashier role (POS, sales, payment) | FR-012, FR-014 | **Not implemented** | Same. |
| 8 | Inventory Staff role (products, movements, counts) | FR-013, FR-014..017, BR-07 | **Not implemented** | Same. |
| 9 | Role-based authorization / restricted staff access | FR-014..017, NFR-030/032, BR-05/07 | **Not implemented** | No authorization layer of any kind. |
| 10 | Sensitive-action approval workflow (pending/approved) | FR-018..021, FR-094, BR-05; `Authorization` entity + `sequence_authorization` | **Not implemented** | No pending queue, no approver flow. |
| 11 | Product & variant management (one row per variant) | FR-023..030, BR-01 | **Not implemented** | No tables, no CRUD, no search. |
| 12 | Price / cost change with authorization | FR-015, FR-021, NFR-033 | **Not implemented** | No code. |
| 13 | Inventory management (current recorded quantity) | FR-031/032, BR-03 | **Not implemented** | No code. |
| 14 | Stock movements (received / damaged / missing) | FR-035..043 | **Not implemented** | No movement-recording screen or write path. |
| 15 | Received-stock detail (supplier, purchase cost, reference no.) | FR-039..041 | **Not implemented** | No code. |
| 16 | Physical stock counts (session + per-product lines) | FR-033/034; `InventoryCount` + `CountLine` | **Not implemented** | No code. |
| 17 | Inventory adjustments with reason + Owner/Manager authorization | FR-018/038/042, BR-11 | **Not implemented** | No code. |
| 18 | Low-stock levels per product + monitoring | FR-044..047, BR-02 | **Not implemented** | No code. |
| 19 | POS sale flow (search, select, qty, totals) | FR-048..053/058 | **Not implemented** | No POS UI, no cart, no server action. |
| 20 | Oversell prevention | FR-056/057, BR-04 | **Not implemented** | No validation, and no atomic stock check exists to enforce it. |
| 21 | Automatic stock deduction on sale confirmation | FR-055, BR-03 | **Not implemented** | No write path; no transaction function. |
| 22 | Payment records (method, amount charged, amount received) | FR-060..065; `Payment` (RA-1) | **Not implemented** | No `Payment` table; method only exists as documented enum. |
| 23 | Payment method reference list (cash, e-wallet, future) | FR-060..063, BR-08 | **Not implemented** | No reference data, no seed. |
| 24 | Digital receipt per completed sale | FR-073/074; `Receipt` 1:1 (unique `sale_id`) | **Not implemented** | No receipt generation, no printable/exportable view. |
| 25 | Transaction retrieval / sales history | FR-075/076 | **Not implemented** | No queries, no screens. |
| 26 | Cancellations / returns / refunds / corrections | FR-066..071; `Cancellation`, `ReturnRefund`, `Correction` | **Not implemented** | No code; return stock effect open (Q-A). |
| 27 | Audit trail (who did what, when) | FR-093..098, NFR-036; `AuditLog` | **Not implemented** | No audit table, no append-only protection, no review screen. |
| 28 | Reports (8 types, period selection, role-gated) | FR-077..086 | **Not implemented** | No reporting queries or screens. |
| 29 | Owner/Manager summary dashboard (inventory, low stock, recent sales, arrivals, attention) | FR-087..092 | **Not implemented** | No dashboard. |
| 30 | AI-assisted sale workflow (proposal → human confirm → ordinary POS validation) | RA-2 (ERD), AI-01..03 (UML, pending) | **Not implemented** | No AI integration, no proposal path, no `actor_context = ai_assisted` write. |
| 31 | Persistent AI chat history (owner-scoped, owner-deletable) | RA-3 (ERD), NEW-01..03 (UML, pending) | **Not implemented** | No `ChatSession`/`ChatMessage`, no chat UI, no provider. |
| 32 | Deferred AI guidance (summaries, unusual-activity flags, reorder suggestions, NL Q&A) | FR-105..114 (deferred, RDR App B) | **Not implemented** (and explicitly deferred from V1) | Documented as deferred; nothing built and nothing should be built in the core phase. |
| 33 | Offline recording + automatic sync (no duplication/omission) | FR-099..104, NFR-006..008/019..023 | **Not implemented** | No service worker, no IndexedDB queue, no idempotency keys, no sync UI. **Scope confirmation still needed** — see §3. |
| 34 | Automatic daily backup + secure storage + restore | NFR-025..028, BR-09 | **Not implemented** | No backup configuration; restore path undecided (platform concern). |
| 35 | Mobile-first responsive UI | NFR-001..013 | **Not implemented** | No UI at all. |
| 36 | Database schema (20 entities, 29 relationships) applied to Supabase | ERD V1.1 | **Cannot verify** remotely; **not implemented** locally | No migrations, no project link. |
| 37 | Row Level Security policies | NFR-029..038 (mechanism not prescribed) | **Cannot verify** remotely; **not implemented** locally | No SQL in repo. |
| 38 | Supabase Auth configuration (site URL, providers, email templates) | FR-001..007 | **Cannot verify** | No `config.toml`, no linked project. |
| 39 | Automated tests (unit / integration / e2e) | Project practice; not an RDR requirement | **Not implemented** | No runner, no config, no tests. |
| 40 | CI / deployment pipeline | — | **Not implemented** | No `.git`, no CI, no Vercel project. |
| 41 | Seeded demo data for the presentation | Not a requirement; presentation need | **Not implemented** | No seed file. |

---

## 3. Scope classification and caveats

- **Offline synchronization (item 33).** It *is* in the approved V1 scope (RDR §1.2.1, FR-099..104,
  Appendix B "Offline operation … None deferred"), so it cannot be dropped from the product. It is *not*
  currently in the presentation's stated deployment shape (browser on Vercel + Supabase), and the documents
  leave **conflict resolution** undefined (ERD R-10 / UML §6.4 list it as deliberately undrawn). Treat it
  as: in scope, architecture-affecting, partially underspecified. See `OPEN_DECISIONS_AND_RISKS.md` §B-9.
- **AI sale workflow and persistent chat.** Approved by the project author (RA-2/RA-3) but *not* RDR
  requirements, with pending identifiers (AI-01..03, NEW-01..03). They are presentation-relevant additions,
  not stakeholder-confirmed features. Build them only after the core sale path is correct.
- **Deferred AI guidance (item 32).** Explicitly deferred per RDR Appendix B. Implementing it is out of
  scope for V1 unless the owner re-scopes.
- **"Cannot verify" is not "missing".** Items 36–38 are remote Supabase state; no project exists to point
  at, so no claim either way is made. The local evidence (no migrations, no policies) means none of it is
  version-controlled in this repository.
- **Presentation readiness ≠ requirement coverage.** For a live demo, the minimum credible vertical slice
  is: sign in → product list → POS sale (with stock deduction, payment, receipt) → dashboard/report +
  audit entry. Everything else can be staged after that slice works.
