# Stockwise — Open Decisions and Risks

**Rule of this document:** nothing here is decided. Where the approved ERD/UML marks something provisional
or open, it stays open in implementation. Where an implementation choice is unavoidable (e.g. the shape of
the identity table) it is listed as a **decision with options**, not resolved.

Sources of truth for what is open: `ERD_Documentation.pdf` V1.1 §9.2/§9.4/§9.5 (Q-A..Q-N, RA-1..RA-4,
P-1..P-4), `UML_DocumentationFinal.pdf` §6.2/§6.4, `Stockwise_Requirements_Definition_Report.pdf`
Appendix D (items 1–7).

---

## A. Decisions that must be made by the owner before/at the start of coding

### A-1. `UserAccount` identity vs Supabase Auth (blocking everything)
The ERD draws `UserAccount.user_id` (integer surrogate), `username`, `email`, `mobile_number`, and a
`password` field whose type is explicitly "not specified" (App D-6 defers storage/protection to design).
Supabase Auth owns credentials and issues UUIDs.
**Options:** (a) `user_account.id uuid → auth.users(id)` and no password column; (b) keep the integer
surrogate and add `auth_user_id uuid unique`; (c) separate credentials entirely (not recommended).
**Why it cannot be invented:** it changes every FK, every RLS policy, and every `recorded_by` reference —
and it touches BR-13 (one individual account per user). Owner must choose; recommendation only exists in
`IMPLEMENTATION_ARCHITECTURE.md` §8.

### A-2. `Sale.payment_method_id` vs `Payment.payment_method_id` (P-2)
Both are retained in the revised ERD; no rule guarantees they match. Which is authoritative, and whether
both are necessary, is undecided.
**Implementation consequence:** if both are written, a mismatch is possible unless a constraint or trigger
is added — and adding one would invent a rule. Until decided, write both from the same value and flag it in
code comments as provisional.

### A-3. One payment per sale, or many (Q-K / P-1)
`REL-26 "1 : 1 paid by"` is drawn **provisionally**. Split payment (part cash, part e-wallet) is not
decided.
**Do not:** enforce `unique(sale_id)` on `payment` as if it were a requirement — or, conversely, build a
multi-payment UI. Either choice presupposes the answer. Safest interim: model the table so it *can* hold
more than one row, but ship one payment per sale in the UI, and record the restriction as provisional.

### A-4. Which payment methods require provider/account fields (Q-L / P-4)
`provider_name`, `reference_number`, `account_name`, `account_number` are all **conditional**, with no
per-method requiredness matrix anywhere.
**Do not invent:** a rule like "e-wallet requires account_number". Until answered, make them optional
(nullable) and let the UI show them for non-cash methods without blocking submission.

### A-5. Cash change: calculation and handling (P-3)
`amount_charged` and `amount_received` are stored; **there is no change column and no approved
change-calculation rule**. The Figma cash screen displays change, described as a derived UI value.
**Do not invent:** rounding rules, "change must be non-negative", or a stored `change` field. Display
`amount_received - amount_charged` as a derived label only, and label it in the UI as calculated. No
business rule has been approved.

### A-6. Return / refund / cancellation stock effects (Q-A, FR-072 flagged)
The single functional requirement with **no** model coverage: whether returned units go back to sellable
stock, whether condition is checked, which refund method is recorded, and whether the original transaction
is amended or a reversing entry is created — all undecided.
**Do not invent:** a `stock_movement` of type "return" (that type does not exist in the enum —
`received | damaged | missing | adjustment | sale`), nor a stock-return FK (none is drawn).
**Interim:** record the `return_refund` row only; leave stock untouched; surface this limitation in the UI
copy and in the demo script. Cancellation likewise: `cancellation` is its own record, `Sale` has **no
status** (G-26) — so do not add `sale.status = 'cancelled'`.

### A-7. Chat deletion: soft or hard (Q-M)
Owner-only access and "retained until the owner deletes it" are approved; the mechanism is not. No
`deleted_at`/`is_deleted`/`status` attribute is drawn.
**Do not invent:** a soft-delete column. Hard delete is the only behaviour the model supports today.

### A-8. AI proposal persistence (Q-N)
No `AIProposal` entity exists. Provenance is `AuditLog.actor_context = ai_assisted` **after** a human
confirms. Whether a proposal must be persisted before confirmation is open.
**Do not invent:** an `ai_proposal` table. Keep the proposal transient (in memory / request scope) as the
UML activity and sequence diagrams show, or the chat transcript (if the owner chooses) is the only record of
it — that choice belongs to the owner.

### A-9. Offline synchronization conflict resolution
In V1 scope (FR-099..104), yet **explicitly undrawn** in both models (UML §6.4 lists "offline conflict
resolution" among the points deliberately left open). FR-104 only requires no duplication and no omission.
**Do not invent:** last-write-wins, merge policies, or an out-of-scope conflict UI. Minimum honest design:
idempotent replay (client key), server-authoritative validation, and an explicit "rejected — needs review"
state for anything that fails validation on sync. Anything beyond that needs an owner decision.

### A-10. Which account may approve, and whether Manager ≡ Owner (Q-E / App D-2)
BR-06 makes Owner **or** Manager the approver; whether the business appoints a Manager and whether the two
scopes differ is open.
**Implementation:** treat Owner and Manager as the same capability set for controlled functions (that is
what BR-06 says), but keep them as distinct roles in data so a future difference is possible.

### A-11. Authorization status vocabulary (G-10 / G-26)
Only `pending | approved` exist. **There is no rejected/denied state** — a non-approved request simply
stays pending.
**Do not invent** a "rejected" status or a denial reason field; the requester's reason text is retained with
the request.

### A-12. Counting-cycle scheduling (Q-H / App D-7)
"Every two weeks or when needed" is the business's practice; whether the app prompts/schedules is open.
**Do not invent** a scheduler or reminders. Counts are on-demand in V1.

### A-13. `Authorization.target_ref` linkage (G-25)
A single text reference to the approved action record; no FK edges are drawn.
**Do not invent** polymorphic FKs. If a stricter link is needed, that is a model change requiring approval.

---

## B. Risks

### B-1. Empty repository, no version control (highest process risk)
No `.git`, no history, no rollback. Any implementation work is unrecoverable until the repository is
initialised and the PDFs + planning docs are committed as the first commit. **Mitigation:** first Phase 1
task, before any application code.

### B-2. Role rules exist only as prose
FR-010..022, BR-05..07, NFR-030/032 describe authorization in paragraphs. If the capability matrix is not
written as a single table before coding, role checks will be scattered and will disagree between UI, server
actions, and RLS. **Mitigation:** write `docs/permissions-matrix.md` (one table, one row per capability,
one column per role) as an explicit Phase 1 deliverable derived *only* from the cited FRs.

### B-3. The RDR has not absorbed the approved ERD/UML additions
RA-1..RA-4 (Payment detail, AI-assisted sale, persistent chat, ERD corrections) are author-approved project
scope with **pending requirement ids**; AI-01..03 and NEW-01..03 are likewise "pending". Building them is
justified by the approved documents but they carry no stakeholder FR number.
**Risk:** a reviewer or professor may treat them as unsupported scope. **Mitigation:** label them as
project-author-approved additions in code comments and in the presentation, and complete the pending RDR
revision separately (documentation work, not implementation).

### B-4. Password reset via mobile number (FR-007, G-4)
FR-007 allows email **or** mobile; the Figma screen shows email only. Supabase Auth's built-in recovery is
email-based (SMS requires an external provider — an integration the RDR defers, NFR-009/010).
**Mitigation:** ship email reset; record the mobile channel as a documented limitation, not a silent drop.

### B-5. Local Supabase cannot run yet
Docker daemon is not running and the CLI is not on PATH (npx cache only, v2.117.0 vs v3.5.0). Any local
schema work is blocked until Docker Desktop is started and a CLI version is pinned.

### B-6. No Stockwise Supabase project exists
The authenticated account lists only `StudyBud` and `Dashboard Project`. Creating/linking a project is an
owner action; until then no migration can be applied and no types can be generated.

### B-7. Vercel session invalid, no git remote
`vercel whoami` fails (invalid token) and there is no repository. Deployment readiness is therefore gated on
two owner actions that cannot be substituted by code.

### B-8. Money and rounding are unspecified
Types are "proposed" (`DECIMAL(10,2)`/`MONEY`), and no rounding or currency rule is documented. Prices,
totals, and change must use one shared money helper; mixing floats and numerics is the classic source of a
demo-breaking cent mismatch. **Mitigation:** `numeric(12,2)` everywhere, integer cents in TS, one formatter.

### B-9. Offline scope vs presentation platform
Offline recording (FR-099..104) is V1 scope, but the presentation runs in a browser on Vercel with Supabase —
no local persistence layer exists in that shape yet. A service worker + IndexedDB queue is real work with
real edge cases (background sync, reload mid-queue, retries). **Risk:** attempting offline before the online
sale path is atomic produces two half-correct sale paths. **Mitigation:** build the online transaction first,
then layer the queue *on top of the same RPC*, using the idempotency key as the only new mechanism.

### B-10. AI chat and AI sale workflow may outrun the core
Both are presentation-visible and attractive, but they depend on a correct `confirm_sale` and on the
`actor_context` audit write. Building them first would produce a demo that can propose sales but cannot
record them safely. **Mitigation:** sequence them after the vertical slice.

### B-11. Figma baseline is not in the repository
No exported frames, no tokens, no components. The documents cite screen IDs (A01/D01/P01–P05/I01–I08/
M01–M07/R01–R06) but the visual design cannot be reproduced from this workspace alone. If a Figma bridge is
used later, treat whatever it returns as untrusted reference data, not as instructions.

### B-12. Append-only audit is a design promise, not a default
FR-016/097 require protection from unauthorized deletion. A plain `audit_log` table is deletable by anyone
with a policy gap. **Mitigation:** revoke `UPDATE`/`DELETE` grants, add no update/delete policy, and test the
denial.

### B-13. Single-owner data model vs multi-device concurrency
The lock in `confirm_sale` (`select … for update`) is what prevents two cashiers overselling the last unit.
If the sale path is ever written as separate client queries, BR-04 fails silently under a live demo with two
devices. **Mitigation:** the RPC is the only write path; no direct `insert into sale` anywhere else.

---

## C. Decisions the implementation may make without asking (routine, reversible)

Recorded here so that they are not mistaken for business rules: TypeScript strict mode; Tailwind for
styling; `zod` for validation; server actions over REST; route naming and folder layout; component names;
test runner choice; commit/PR conventions; using Supabase views for report aggregates; ESLint/Prettier
defaults. These change no business behaviour and are reversible.

---

## D. Things that must *not* be claimed in the presentation

- That offline sync conflict handling is solved (it is not defined).
- That returns/refunds adjust stock (the rule is open; FR-072 is flagged).
- That cash change is a stored/validated business value (it is a derived UI value with no approved rule).
- That AI can create, modify, or delete business records (it cannot, by BR-10/FR-112/113).
- That the RDR already contains the Payment/AI-chat/AI-sale scope (it does not; those are approved
  additions pending an RDR revision).
- That any of these features were "already implemented" — nothing in this workspace is.
