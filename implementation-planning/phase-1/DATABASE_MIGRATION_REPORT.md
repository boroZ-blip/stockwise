# Stockwise — Database Migration Report

**Project:** `Stockwise` — ref `jeqjkmeqailzmqngqqln` — Southeast Asia (Singapore)
**Baseline:** approved ERD V1.1 (2026-12-04), 20 entities, REL-01…REL-29
**Applied with:** Supabase CLI 3.5.0, `supabase db push --remote` (no local stack, no Docker)

---

## 1. Migration files (in application order)

| # | File | Purpose |
| --- | --- | --- |
| 1 | `20261204130000_initial_schema.sql` | 20 tables, PK/FK, uniqueness, CHECK constraints, indexes |
| 2 | `20261204130200_functions_and_guards.sql` | SECURITY DEFINER helpers, price guard, role-escalation guard, append-only audit guard |
| 3 | `20261204130400_rls_policies.sql` | RLS enabled on all 20 tables, policies, table privileges |
| 4 | `20261204130600_reference_data.sql` | Approved reference rows: 4 roles, 2 payment methods |
| 5 | `20261204140000_grant_product_writes.sql` | Restores the `product` INSERT/UPDATE grant the policies assume |

All five applied successfully to the fresh Stockwise project. No migration was
applied to any other Supabase project; `StudyBud` and `Dashboard Project` were
neither linked nor touched.

## 2. Tables created (20/20)

| ERD entity | Table | Primary key | Key foreign keys |
| --- | --- | --- | --- |
| Role | `role` | `role_id` | — |
| UserAccount | `user_account` | `user_id` (uuid) | `role_id` → `role`; `user_id` → `auth.users(id)` |
| UserDevice | `user_device` | `device_id` | `user_id` → `user_account` |
| Product | `product` | `product_id` | — |
| PaymentMethod | `payment_method` | `payment_method_id` | — |
| Sale | `sale` | `sale_id` | `recorded_by` → `user_account`; `payment_method_id` → `payment_method` |
| SaleLineItem | `sale_line_item` | `line_id` | `sale_id` → `sale`; `product_id` → `product` |
| Receipt | `receipt` | `receipt_id` | `sale_id` → `sale` (UNIQUE) |
| Payment | `payment` | `payment_id` | `sale_id` → `sale` (UNIQUE); `payment_method_id` → `payment_method` |
| StockMovement | `stock_movement` | `movement_id` | `product_id`, `sale_id` (nullable), `recorded_by` |
| InventoryCount | `inventory_count` | `count_id` | `recorded_by` → `user_account` |
| CountLine | `count_line` | `count_line_id` | `count_id`, `product_id` |
| InventoryAdjustment | `inventory_adjustment` | `adjustment_id` | `count_line_id` (nullable), `authorized_by` |
| ReturnRefund | `return_refund` | `return_refund_id` | `sale_id`, `recorded_by` |
| Correction | `correction` | `correction_id` | `target_sale_id` (0..1), `target_movement_id` (0..1), `recorded_by` |
| Cancellation | `cancellation` | `cancellation_id` | `sale_id` (UNIQUE), `recorded_by` |
| Authorization | `authorization` | `authorization_id` | `authorizing_account` |
| AuditLog | `audit_log` | `log_id` | `user_id` |
| ChatSession | `chat_session` | `session_id` | `user_id` |
| ChatMessage | `chat_message` | `message_id` | `session_id` |

Verified live through the PostgREST schema description: 20 tables introspected,
and the approved attributes of `user_account`, `product`, `payment`,
`stock_movement`, `count_line`, `correction` and `chat_message` all present
(`scripts/verify-phase1.mjs`).

## 3. Relationship verification (REL-01…REL-29)

| Relationship | Implementation | Cardinality enforced by |
| --- | --- | --- |
| REL-01 Role → UserAccount | `user_account.role_id NOT NULL` | NOT NULL FK |
| REL-02 UserAccount → UserDevice | `user_device.user_id NOT NULL` | NOT NULL FK |
| REL-03 UserAccount → Sale | `sale.recorded_by NOT NULL` | NOT NULL FK |
| REL-04 UserAccount → StockMovement | `stock_movement.recorded_by NOT NULL` | NOT NULL FK |
| REL-05 UserAccount → Authorization | `authorization.authorizing_account NOT NULL` | NOT NULL FK |
| REL-06 UserAccount → AuditLog | `audit_log.user_id NOT NULL` | NOT NULL FK |
| REL-07 UserAccount → ReturnRefund | `return_refund.recorded_by NOT NULL` | NOT NULL FK |
| REL-08 UserAccount → Correction | `correction.recorded_by NOT NULL` | NOT NULL FK |
| REL-09 UserAccount → Cancellation | `cancellation.recorded_by NOT NULL` | NOT NULL FK |
| REL-10 Sale → SaleLineItem (1 : 1..N) | `sale_line_item.sale_id NOT NULL` | FK; the "minimum one line" rule is enforced by the future POS RPC (a table cannot require at least one child) |
| REL-11 Product → SaleLineItem | `sale_line_item.product_id NOT NULL` | NOT NULL FK |
| REL-12 Sale → Receipt (1 : 1) | `receipt.sale_id NOT NULL UNIQUE` | NOT NULL + UNIQUE |
| REL-13 Sale → PaymentMethod | `sale.payment_method_id NOT NULL` | NOT NULL FK |
| REL-14 Product → StockMovement | `stock_movement.product_id NOT NULL` | NOT NULL FK |
| REL-15 Product → CountLine | `count_line.product_id NOT NULL` | NOT NULL FK |
| REL-16 InventoryCount → CountLine | `count_line.count_id NOT NULL` | NOT NULL FK |
| REL-17 CountLine → InventoryAdjustment (1 : 0..1) | `inventory_adjustment.count_line_id` nullable | nullable FK |
| REL-18 InventoryAdjustment → StockMovement (1 : 1) | Movement of type `adjustment` carries the reason; no reverse FK is drawn in the ERD, so none was invented | documented gap |
| REL-19 ReturnRefund → Sale | `return_refund.sale_id NOT NULL` | NOT NULL FK |
| REL-20 Correction → Sale (0..1) | `target_sale_id` + XOR CHECK | `correction_exactly_one_target` |
| REL-21 Correction → StockMovement (0..1) | `target_movement_id` + XOR CHECK | `correction_exactly_one_target` |
| REL-22 Cancellation → Sale (1 : 1) | `cancellation.sale_id NOT NULL UNIQUE` | NOT NULL + UNIQUE |
| REL-23 Sale → StockMovement | `sale_id` NULL unless type `sale` | `stock_movement_sale_link` |
| REL-24 UserAccount → InventoryCount | `inventory_count.recorded_by NOT NULL` | NOT NULL FK |
| REL-25 UserAccount → InventoryAdjustment | `inventory_adjustment.authorized_by NOT NULL` | NOT NULL FK |
| REL-26 Sale → Payment (1 : 1, **provisional**) | `payment.sale_id NOT NULL UNIQUE` | NOT NULL + UNIQUE (provisional, Q-K) |
| REL-27 Payment → PaymentMethod | `payment.payment_method_id NOT NULL` | NOT NULL FK |
| REL-28 UserAccount → ChatSession | `chat_session.user_id NOT NULL` | NOT NULL FK |
| REL-29 ChatSession → ChatMessage | `chat_message.session_id NOT NULL` | NOT NULL FK |

REL-18's reverse traceability and REL-10's "at least one line" are noted as
not enforceable at table level; both are documented in the ERD itself as
uncertain / edge-drawn.

## 4. Enum and conditional-constraint mapping

| ERD constraint | Implementation |
| --- | --- |
| `UserAccount.status {active, deactivated}` | `user_account_status_known` CHECK |
| `Role.role_name {Owner, Manager, Cashier, Inventory Staff}` | `role_name_known` CHECK + UNIQUE |
| `PaymentMethod.method_name` (**open set**, FR-063) | UNIQUE only — deliberately no CHECK |
| `StockMovement.movement_type {received, damaged, missing, adjustment, sale}` | `stock_movement_type_known` |
| `sale_id` required exactly when `movement_type = 'sale'` | `stock_movement_sale_link` |
| `reason` required for adjustments (FR-042/BR-11) | `stock_movement_adjustment_reason` |
| supplier + purchase_cost + reference_number required when received | `stock_movement_received_details` |
| `ReturnRefund.request_type {return, refund}` | `return_refund_request_type_known` |
| `ReturnRefund.status {processing, refunded}` | `return_refund_status_known` |
| `Authorization.request_type` (BR-05 categories) | `authorization_request_type_known` |
| `Authorization.status {pending, approved}` only | `authorization_status_known` (no denied state — G-10/G-26) |
| `AuditLog.actor_context {human, ai_assisted}` | `audit_log_actor_context_known` |
| `ChatMessage.sender_type {user, assistant}` | `chat_message_sender_type_known` |
| `UserDevice.device_type {business, personal}` | `user_device_type_known` |
| Correction: exactly one target (RA-4) | `correction_exactly_one_target` (`num_nonnulls(...) = 1`) |
| `CountLine.difference` computed | `GENERATED ALWAYS AS (counted_quantity - system_quantity) STORED` |

## 5. Data-type decisions (and why)

The ERD states in §5 that **no source specifies data types**; its types are
analyst defaults. The concrete choices below resolve only that type layer:

| ERD proposal | Implemented | Rationale |
| --- | --- | --- |
| `INTEGER` surrogate identifiers | `BIGINT GENERATED ALWAYS AS IDENTITY` | Same semantics, no overflow risk; identity removes client-chosen ids |
| `DATETIME` | `TIMESTAMPTZ` | Audit and sale timestamps must not be ambiguous; Postgres stores UTC |
| `DATE` (count_date) | `DATE` | Unchanged |
| `MONEY` / `DECIMAL(10,2)` | `NUMERIC(10,2)` | Exactly the ERD proposal |
| `TEXT (enum)` | `TEXT` + CHECK | Matches the drawn value sets; preserves the open `method_name` set |
| `BOOLEAN` | `BOOLEAN` | Unchanged |

No business rule was added as a CHECK constraint. In particular there is **no**
non-negative price check, no `quantity > 0` check and no `(count_id, product_id)`
uniqueness — the ERD marks those as behavioural or uncertain, so they are left to
the application/Phase 2 decisions.

## 6. User identity mapping (the one structural decision)

The approved `UserAccount` declares `user_id` as an `INTEGER` "structural
placeholder" (assumption G-24: all identifiers are analyst placeholders encoding
no business rule). Supabase Auth issues UUID identities in `auth.users.id`.

**Decision:** `public.user_account.user_id` is `UUID PRIMARY KEY REFERENCES
auth.users(id) ON DELETE RESTRICT ON UPDATE RESTRICT`, and application code uses
`auth.uid()` as that value. This is the preferred mapping in the Phase 1 brief.

What is preserved: every approved `UserAccount` attribute except `password`
(`full_name`, `username`, `email`, `mobile_number`, `status`, `role_id`), all
relationships that point at `UserAccount.user_id`, and the total participation of
every attribution edge.

**`UserAccount.password` is not duplicated.** The ERD notes that password
storage/protection is design-phase (App D-6, deferred). Credentials are owned by
Supabase Auth (`auth.users.encrypted_password`, never exposed through the API or
PostgREST). Storing a second password column would create a second credential
store with no defined protection. This is recorded as a mapping decision for the
owner to confirm, not as a silent model change.

`ON DELETE RESTRICT` was chosen on every FK: FR-016/FR-097 require that important
records are never lost, so deleting an account or product cannot cascade away
sales history.

## 7. Open and provisional decisions preserved

| ID | Decision | How the schema keeps it open |
| --- | --- | --- |
| P-1 / Q-K | Sale–Payment 1:1 is provisional | `payment.sale_id` is UNIQUE. Relaxing it to allow multiple payments is a one-line migration **if** the owner later answers Q-K |
| P-2 | Duplicate `payment_method_id` on Sale and Payment | Both columns exist, both NOT NULL, no rule forces them to match |
| P-3 | Cash change | Only `amount_charged` and `amount_received` exist; no change column and no calculation rule |
| Q-L / P-4 | Provider/account requiredness per method | `provider_name`, `reference_number`, `account_name`, `account_number` all nullable; no per-method matrix invented |
| Q-A | Return/refund stock effects | `return_refund` carries quantity/amount and **no** stock link; no movement is generated |
| Q-M | Chat soft vs hard deletion | No `deleted_at` / `is_deleted` column, and no DELETE policy (see RLS report §6) |
| Q-N | AI proposal persistence | No proposal table; provenance is intended for `audit_log.actor_context` |
| Q-B | Remaining Figma-only fields | No category, movement-notes, transaction-number or units-sold columns were added |
| Offline sync | Conflict resolution | Nothing modelled for pending-sync state |

## 8. Indexes and audit fields

Indexes were added on every foreign key plus the columns the approved flows
order by: `product (lower(product_name))`, `sale (sale_datetime desc)`,
`stock_movement (product_id, movement_datetime desc)`,
`inventory_count (count_date desc)`, `audit_log (action_datetime desc)`,
`chat_session (user_id, last_activity_at desc)`, `chat_message (session_id, sent_at)`.

The approved model has no generic `created_at`/`updated_at` columns; none were
invented. Time is carried by the approved datetime attributes
(`sale_datetime`, `movement_datetime`, `payment_datetime`, `issued_datetime`,
`action_datetime`, `request_datetime`, `decision_datetime`, `started_at`,
`last_activity_at`, `sent_at`) and by `count_date`.

## 9. Integrity guards implemented as triggers

| Guard | Requirement | Behaviour |
| --- | --- | --- |
| `product_price_change_guard` | FR-015, BR-05 | Rejects a change to `selling_price`/`cost` unless the caller is Owner/Manager (error `42501`) |
| `user_account_role_guard` | Phase 1 §10 (no self-escalation) | Rejects self-role changes; only an Owner may assign the Owner role |
| `audit_log_append_only` | FR-096/FR-097 | Rejects UPDATE/DELETE on `audit_log` from an end-user context |

Both guards allow a trusted server-side context (no `auth.uid()`): migrations,
seeding and future `SECURITY DEFINER` functions.

## 10. Verification performed before and after applying

1. Dependency order reviewed (reference lists → user account → product → sale →
   children → audit/chat).
2. Foreign keys, uniqueness, nullability and CHECK constraints re-read against
   ERD §4 and §6 before pushing.
3. `supabase db push --dry-run --remote` listed exactly the intended files.
4. Migrations applied to the Stockwise project only.
5. Live introspection confirmed 20 tables and the approved attributes.
6. RLS and guard behaviour exercised through real signed-in users (32 checks).
7. No destructive statement (`DROP`, `TRUNCATE`, `DELETE`) exists in any migration.
