-- =============================================================================
-- Stockwise — initial schema
-- Baseline: approved ERD V1.1 (2026-12-04) — 20 entities, REL-01..REL-29.
--
-- The ERD states (Section 5) that all data types are PROPOSED analyst defaults;
-- no source specifies types. The concrete PostgreSQL types below keep every
-- approved attribute, nullability, uniqueness and conditional constraint, and
-- resolve only the type layer:
--
--   * surrogate identifiers : BIGINT GENERATED ALWAYS AS IDENTITY
--                             (ERD proposed INTEGER placeholders, G-24)
--   * DATETIME              : TIMESTAMPTZ (timezone-safe audit/storage)
--   * DATE                  : DATE (InventoryCount.count_date)
--   * MONEY                 : NUMERIC(10,2) (exactly the ERD proposal)
--   * TEXT enums            : TEXT + CHECK, matching the drawn value sets
--   * user_account.user_id  : UUID referencing auth.users(id) — identity mapping,
--                             see implementation-planning/phase-1/
--                             DATABASE_MIGRATION_REPORT.md
--   * user_account.password : NOT duplicated. Credential material is owned by
--                             Supabase Auth (auth.users.encrypted_password, never
--                             exposed through the API). See the same report.
--
-- Open decisions are preserved as-is: no change amount, no Sale.status, no AI
-- proposal table, no Supplier entity, no soft-delete column (Q-A, Q-B, Q-K,
-- Q-L, Q-M, Q-N, P-2, P-3).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 4.15 Role — reference list of roles (REL-01 assigns UserAccount)
-- -----------------------------------------------------------------------------
create table public.role (
  role_id   bigint generated always as identity primary key,
  role_name text   not null unique,
  constraint role_name_known check (role_name in ('Owner', 'Manager', 'Cashier', 'Inventory Staff'))
);

comment on table public.role is
  'ERD 4.15. Four approved roles (RDR Table 1.1). "Admin" is a Figma label only (conflict C1-2).';

-- -----------------------------------------------------------------------------
-- 4.11 PaymentMethod — reference list of payment methods
-- method_name is an OPEN set (FR-063): deliberately no CHECK constraint.
-- -----------------------------------------------------------------------------
create table public.payment_method (
  payment_method_id bigint generated always as identity primary key,
  method_name       text   not null unique
);

comment on column public.payment_method.method_name is
  'Open set per FR-063 (V1: cash, e-wallet). No CHECK: future methods must be addable.';

-- -----------------------------------------------------------------------------
-- 4.19 UserAccount — one account per user; individual credentials (BR-13)
-- user_id mirrors auth.users.id 1:1 (identity mapping, documented).
-- -----------------------------------------------------------------------------
create table public.user_account (
  user_id       uuid        primary key
                            references auth.users (id) on delete restrict on update restrict,
  full_name     text        not null,
  username      text        not null unique,
  email         text        not null unique,
  mobile_number text,
  status        text        not null default 'active',
  role_id       bigint      not null references public.role (role_id) on delete restrict on update restrict,
  constraint user_account_status_known check (status in ('active', 'deactivated'))
);

comment on table public.user_account is
  'ERD 4.19. user_id reuses auth.users.id (approved identity mapping). Password lives in auth.users only.';
comment on column public.user_account.status is
  'FR-008/FR-009: deactivated accounts cannot sign in or access recorded data.';

-- -----------------------------------------------------------------------------
-- 4.20 UserDevice — usage context (NFR-005; ASSUMPTION G-1) — REL-02
-- -----------------------------------------------------------------------------
create table public.user_device (
  device_id        bigint  generated always as identity primary key,
  user_id          uuid    not null references public.user_account (user_id) on delete restrict on update restrict,
  device_type      text    not null,
  owner_authorized boolean not null default false,
  constraint user_device_type_known check (device_type in ('business', 'personal'))
);

-- -----------------------------------------------------------------------------
-- 4.12 Product (variant item) — one row per sellable variant (G-1, BR-01)
-- -----------------------------------------------------------------------------
create table public.product (
  product_id        bigint        generated always as identity primary key,
  product_name      text          not null,
  brand_name        text,
  variant           text          not null,
  selling_price     numeric(10,2),
  cost              numeric(10,2),
  recorded_quantity integer       not null,
  low_stock_level   integer       not null,
  supplier          text
);

comment on table public.product is
  'ERD 4.12. Each variant is its own record (BR-01). Negative stock is prevented behaviorally (BR-04), not by a drawn constraint.';
comment on column public.product.supplier is
  'Free text: a Supplier entity is deliberately not modelled (G-5 / Q-F).';

-- -----------------------------------------------------------------------------
-- 4.16 Sale — one completed sales transaction. No Sale.status exists (G-26).
-- P-2: payment_method_id retained alongside Payment.payment_method_id.
-- -----------------------------------------------------------------------------
create table public.sale (
  sale_id           bigint        generated always as identity primary key,
  sale_datetime     timestamptz   not null,
  recorded_by       uuid          not null references public.user_account (user_id) on delete restrict on update restrict,
  payment_method_id bigint        not null references public.payment_method (payment_method_id) on delete restrict on update restrict,
  total_amount      numeric(10,2) not null
);

comment on column public.sale.payment_method_id is
  'Retained as drawn (P-2). May be redundant with Payment.payment_method_id; no rule guarantees the two match.';

-- -----------------------------------------------------------------------------
-- 4.17 SaleLineItem — per-product line, REL-10 (1 : 1..N) / REL-11
-- unit_price is captured at sale time (G-11/G-12). Same-variant-twice is open
-- (G-22 / Q-G): deliberately no unique constraint on (sale_id, product_id).
-- -----------------------------------------------------------------------------
create table public.sale_line_item (
  line_id    bigint        generated always as identity primary key,
  sale_id    bigint        not null references public.sale (sale_id) on delete restrict on update restrict,
  product_id bigint        not null references public.product (product_id) on delete restrict on update restrict,
  quantity   integer       not null,
  unit_price numeric(10,2) not null,
  line_total numeric(10,2) not null
);

-- -----------------------------------------------------------------------------
-- 4.13 Receipt — derived document; 1:1 with Sale (REL-12, correction E-02)
-- -----------------------------------------------------------------------------
create table public.receipt (
  receipt_id      bigint      generated always as identity primary key,
  sale_id         bigint      not null unique references public.sale (sale_id) on delete restrict on update restrict,
  issued_datetime timestamptz not null
);

comment on table public.receipt is
  'ERD 4.13. Derived view: no line data duplicated; amounts and provider detail live on Payment.';

-- -----------------------------------------------------------------------------
-- 4.10 Payment — RA-1. Sale-Payment is provisionally 1:1 (REL-26, Q-K).
-- Provider/account fields are CONDITIONAL (Q-L, P-4): all nullable, no matrix.
-- No change attribute (P-3).
-- -----------------------------------------------------------------------------
create table public.payment (
  payment_id        bigint        generated always as identity primary key,
  sale_id           bigint        not null unique references public.sale (sale_id) on delete restrict on update restrict,
  payment_method_id bigint        not null references public.payment_method (payment_method_id) on delete restrict on update restrict,
  provider_name     text,
  reference_number  text,
  account_name      text,
  account_number    text,
  amount_charged    numeric(10,2),
  amount_received   numeric(10,2),
  payment_datetime  timestamptz   not null
);

comment on column public.payment.sale_id is
  'UNIQUE = provisional 1:1 with Sale (REL-26). Multiple payments per sale are undecided (Q-K).';
comment on column public.payment.amount_received is
  'Stored as approved (RA-1). Cash change is a calculated UI value, not a column (P-3).';

-- -----------------------------------------------------------------------------
-- 4.18 StockMovement — REL-14 / REL-23 / REL-18
-- -----------------------------------------------------------------------------
create table public.stock_movement (
  movement_id       bigint        generated always as identity primary key,
  product_id        bigint        not null references public.product (product_id) on delete restrict on update restrict,
  sale_id           bigint        references public.sale (sale_id) on delete restrict on update restrict,
  movement_type     text          not null,
  quantity          integer       not null,
  movement_datetime timestamptz   not null,
  reason            text,
  supplier          text,
  purchase_cost     numeric(10,2),
  reference_number  text,
  recorded_by       uuid          not null references public.user_account (user_id) on delete restrict on update restrict,
  constraint stock_movement_type_known
    check (movement_type in ('received', 'damaged', 'missing', 'adjustment', 'sale')),
  -- RA-4 / REL-23: sale_id is set exactly for sale-generated deductions.
  constraint stock_movement_sale_link
    check ((movement_type = 'sale') = (sale_id is not null)),
  -- FR-042 / BR-11: an adjustment always carries a reason.
  constraint stock_movement_adjustment_reason
    check (movement_type <> 'adjustment' or reason is not null),
  -- FR-039..FR-041: received entries carry supplier, purchase cost, reference.
  constraint stock_movement_received_details
    check (
      movement_type <> 'received'
      or (supplier is not null and purchase_cost is not null and reference_number is not null)
    )
);

-- -----------------------------------------------------------------------------
-- 4.9 InventoryCount — physical count session (ASSUMPTION G-9) — REL-24
-- -----------------------------------------------------------------------------
create table public.inventory_count (
  count_id    bigint generated always as identity primary key,
  count_date  date   not null,
  recorded_by uuid   not null references public.user_account (user_id) on delete restrict on update restrict
);

-- -----------------------------------------------------------------------------
-- 4.7 CountLine — per-product counted quantity — REL-15 / REL-16
-- (count_id, product_id) uniqueness is an ERD design RECOMMENDATION ([uncertain]),
-- not a drawn constraint, so it is not enforced here.
-- -----------------------------------------------------------------------------
create table public.count_line (
  count_line_id    bigint  generated always as identity primary key,
  count_id         bigint  not null references public.inventory_count (count_id) on delete restrict on update restrict,
  product_id       bigint  not null references public.product (product_id) on delete restrict on update restrict,
  system_quantity  integer,
  counted_quantity integer not null,
  difference       integer generated always as (counted_quantity - system_quantity) stored
);

comment on column public.count_line.difference is
  'ERD 4.7: computed = counted - system (FR-034).';

-- -----------------------------------------------------------------------------
-- 4.8 InventoryAdjustment — REL-17 / REL-18 / REL-25
-- -----------------------------------------------------------------------------
create table public.inventory_adjustment (
  adjustment_id bigint generated always as identity primary key,
  count_line_id bigint references public.count_line (count_line_id) on delete restrict on update restrict,
  reason        text   not null,
  authorized_by uuid   not null references public.user_account (user_id) on delete restrict on update restrict
);

-- -----------------------------------------------------------------------------
-- 4.14 ReturnRefund — REL-19. Stock effect is OPEN (Q-A): no stock column.
-- -----------------------------------------------------------------------------
create table public.return_refund (
  return_refund_id bigint        generated always as identity primary key,
  sale_id          bigint        not null references public.sale (sale_id) on delete restrict on update restrict,
  request_type     text          not null,
  quantity         integer,
  amount           numeric(10,2),
  status           text,
  recorded_by      uuid          not null references public.user_account (user_id) on delete restrict on update restrict,
  constraint return_refund_request_type_known check (request_type in ('return', 'refund')),
  constraint return_refund_status_known check (status is null or status in ('processing', 'refunded'))
);

-- -----------------------------------------------------------------------------
-- 4.6 Correction — REL-20 / REL-21, exactly one target (RA-4 XOR)
-- -----------------------------------------------------------------------------
create table public.correction (
  correction_id        bigint generated always as identity primary key,
  target_sale_id       bigint references public.sale (sale_id) on delete restrict on update restrict,
  target_movement_id   bigint references public.stock_movement (movement_id) on delete restrict on update restrict,
  original_values      text   not null,
  corrected_values     text   not null,
  reason               text   not null,
  recorded_by          uuid   not null references public.user_account (user_id) on delete restrict on update restrict,
  constraint correction_exactly_one_target
    check (num_nonnulls(target_sale_id, target_movement_id) = 1)
);

-- -----------------------------------------------------------------------------
-- 4.3 Cancellation — REL-22, 1:1 with Sale
-- -----------------------------------------------------------------------------
create table public.cancellation (
  cancellation_id bigint generated always as identity primary key,
  sale_id         bigint not null unique references public.sale (sale_id) on delete restrict on update restrict,
  reason          text   not null,
  recorded_by     uuid   not null references public.user_account (user_id) on delete restrict on update restrict
);

-- -----------------------------------------------------------------------------
-- 4.1 Authorization — approval record (BR-05/BR-06, FR-094/095)
-- status {pending | approved} ONLY: no denied/rejected state exists (G-10, G-26).
-- target_ref is a single reference — no polymorphic FK (G-25).
-- -----------------------------------------------------------------------------
create table public.authorization (
  authorization_id    bigint      generated always as identity primary key,
  authorizing_account uuid        not null references public.user_account (user_id) on delete restrict on update restrict,
  request_type        text        not null,
  target_ref          text,
  request_datetime    timestamptz not null,
  decision_datetime   timestamptz,
  status              text        not null default 'pending',
  constraint authorization_request_type_known
    check (request_type in ('inventory adjustment', 'refund', 'correction', 'price change', 'product change')),
  constraint authorization_status_known check (status in ('pending', 'approved'))
);

comment on column public.authorization.status is
  'Only pending/approved exist in any source (G-10/G-26). A rejected request stays pending.';

-- -----------------------------------------------------------------------------
-- 4.2 AuditLog — append-only trail (FR-093..FR-097, RA-2)
-- -----------------------------------------------------------------------------
create table public.audit_log (
  log_id          bigint      generated always as identity primary key,
  user_id         uuid        not null references public.user_account (user_id) on delete restrict on update restrict,
  action_type     text        not null,
  action_ref      text,
  actor_context   text        not null,
  action_datetime timestamptz not null,
  constraint audit_log_actor_context_known check (actor_context in ('human', 'ai_assisted'))
);

comment on table public.audit_log is
  'ERD 4.2. Append-only (FR-097/FR-016) — enforced by trigger in 20261204130200_functions_and_guards.sql.';

-- -----------------------------------------------------------------------------
-- 4.5 ChatSession — REL-28, owner-only access (RA-3)
-- No deletion mechanism: soft vs hard deletion is OPEN (Q-M).
-- -----------------------------------------------------------------------------
create table public.chat_session (
  session_id       bigint      generated always as identity primary key,
  user_id          uuid        not null references public.user_account (user_id) on delete restrict on update restrict,
  session_title    text,
  started_at       timestamptz not null,
  last_activity_at timestamptz
);

-- -----------------------------------------------------------------------------
-- 4.4 ChatMessage — REL-29, sender_type {user | assistant}
-- -----------------------------------------------------------------------------
create table public.chat_message (
  message_id      bigint      generated always as identity primary key,
  session_id      bigint      not null references public.chat_session (session_id) on delete restrict on update restrict,
  sender_type     text        not null,
  message_content text        not null,
  sent_at         timestamptz not null,
  constraint chat_message_sender_type_known check (sender_type in ('user', 'assistant'))
);

-- -----------------------------------------------------------------------------
-- Indexes on foreign keys and the ordering columns the application needs.
-- -----------------------------------------------------------------------------
create index user_account_role_idx on public.user_account (role_id);
create index user_device_user_idx on public.user_device (user_id);

create index product_name_idx on public.product (lower(product_name));

create index sale_recorded_by_idx on public.sale (recorded_by);
create index sale_datetime_idx on public.sale (sale_datetime desc);
create index sale_payment_method_idx on public.sale (payment_method_id);

create index sale_line_item_sale_idx on public.sale_line_item (sale_id);
create index sale_line_item_product_idx on public.sale_line_item (product_id);

create index payment_payment_method_idx on public.payment (payment_method_id);

create index stock_movement_product_idx on public.stock_movement (product_id, movement_datetime desc);
create index stock_movement_sale_idx on public.stock_movement (sale_id);
create index stock_movement_recorded_by_idx on public.stock_movement (recorded_by);

create index inventory_count_count_date_idx on public.inventory_count (count_date desc);
create index inventory_count_recorded_by_idx on public.inventory_count (recorded_by);

create index count_line_count_idx on public.count_line (count_id);
create index count_line_product_idx on public.count_line (product_id);

create index inventory_adjustment_count_line_idx on public.inventory_adjustment (count_line_id);
create index inventory_adjustment_authorized_by_idx on public.inventory_adjustment (authorized_by);

create index return_refund_sale_idx on public.return_refund (sale_id);
create index return_refund_recorded_by_idx on public.return_refund (recorded_by);

create index correction_target_sale_idx on public.correction (target_sale_id);
create index correction_target_movement_idx on public.correction (target_movement_id);
create index correction_recorded_by_idx on public.correction (recorded_by);

create index cancellation_recorded_by_idx on public.cancellation (recorded_by);

create index authorization_authorizing_account_idx on public.authorization (authorizing_account);
create index authorization_status_idx on public.authorization (status);

create index audit_log_user_idx on public.audit_log (user_id);
create index audit_log_action_datetime_idx on public.audit_log (action_datetime desc);

create index chat_session_user_idx on public.chat_session (user_id, last_activity_at desc);
create index chat_message_session_idx on public.chat_message (session_id, sent_at);
