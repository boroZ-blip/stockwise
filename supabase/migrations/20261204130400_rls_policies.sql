-- =============================================================================
-- Stockwise — Row Level Security
--
-- Model: deny by default. Every table has RLS enabled; a table with no policy
-- for an operation refuses that operation for every client role.
--
-- Deliberate Phase 1 position: business writes (sales, payments, receipts,
-- stock movements, counts, adjustments, returns, corrections, cancellations,
-- authorizations, audit entries) have NO client-facing INSERT/UPDATE policies.
-- They are implemented as atomic SECURITY DEFINER functions in later phases, so
-- that a browser cannot leave a half-written transaction behind (Part C §12).
--
-- Every policy is gated on an ACTIVE account, so deactivation removes access
-- even while a JWT is still valid (FR-008/FR-009).
-- =============================================================================

alter table public.role                 enable row level security;
alter table public.payment_method       enable row level security;
alter table public.user_account         enable row level security;
alter table public.user_device          enable row level security;
alter table public.product              enable row level security;
alter table public.sale                 enable row level security;
alter table public.sale_line_item       enable row level security;
alter table public.receipt              enable row level security;
alter table public.payment              enable row level security;
alter table public.stock_movement       enable row level security;
alter table public.inventory_count      enable row level security;
alter table public.count_line           enable row level security;
alter table public.inventory_adjustment enable row level security;
alter table public.return_refund        enable row level security;
alter table public.correction           enable row level security;
alter table public.cancellation         enable row level security;
alter table public.authorization        enable row level security;
alter table public.audit_log            enable row level security;
alter table public.chat_session         enable row level security;
alter table public.chat_message         enable row level security;

-- -----------------------------------------------------------------------------
-- Reference lists: readable by any active account, writable by none.
-- -----------------------------------------------------------------------------
create policy role_select_active_account
  on public.role for select to authenticated
  using (public.is_active_account());

create policy payment_method_select_active_account
  on public.payment_method for select to authenticated
  using (public.is_active_account());

-- -----------------------------------------------------------------------------
-- UserAccount: an account sees itself; Owner/Manager manage accounts (FR-022).
-- No INSERT policy: accounts are provisioned through a trusted admin path.
-- Role assignment is further guarded by the user_account_role_guard trigger.
-- -----------------------------------------------------------------------------
create policy user_account_select_self
  on public.user_account for select to authenticated
  using (user_id = (select auth.uid()));

create policy user_account_select_managed
  on public.user_account for select to authenticated
  using (public.is_owner_or_manager());

create policy user_account_update_managed
  on public.user_account for update to authenticated
  using (public.is_owner_or_manager())
  with check (public.is_owner_or_manager());

-- -----------------------------------------------------------------------------
-- UserDevice (NFR-005): own devices plus administrative visibility.
-- -----------------------------------------------------------------------------
create policy user_device_select_self
  on public.user_device for select to authenticated
  using (user_id = (select auth.uid()));

create policy user_device_select_managed
  on public.user_device for select to authenticated
  using (public.is_owner_or_manager());

create policy user_device_insert_self
  on public.user_device for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_active_account());

create policy user_device_update_self
  on public.user_device for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy user_device_update_managed
  on public.user_device for update to authenticated
  using (public.is_owner_or_manager())
  with check (public.is_owner_or_manager());

-- -----------------------------------------------------------------------------
-- Product: every active account may read; Owner/Manager/Inventory Staff may
-- create and update. Price/cost changes are blocked for staff by trigger.
-- No DELETE policy: staff must not delete records (FR-016).
-- -----------------------------------------------------------------------------
create policy product_select_active_account
  on public.product for select to authenticated
  using (public.is_active_account());

create policy product_insert_managers
  on public.product for insert to authenticated
  with check (public.can_manage_products());

create policy product_update_managers
  on public.product for update to authenticated
  using (public.can_manage_products())
  with check (public.can_manage_products());

-- -----------------------------------------------------------------------------
-- Sale and its children: Owner/Manager read everything; a Cashier reads only
-- their own sales. No write policies (POS transaction arrives later via RPC).
-- -----------------------------------------------------------------------------
create policy sale_select_own_or_managed
  on public.sale for select to authenticated
  using (public.can_read_sale(sale_id));

create policy sale_line_item_select_via_sale
  on public.sale_line_item for select to authenticated
  using (public.can_read_sale(sale_id));

create policy receipt_select_via_sale
  on public.receipt for select to authenticated
  using (public.can_read_sale(sale_id));

create policy payment_select_via_sale
  on public.payment for select to authenticated
  using (public.can_read_sale(sale_id));

-- -----------------------------------------------------------------------------
-- Stock movements, counts and count lines: Inventory Staff need these to do
-- their job (RDR Table 1.1). Writes are RPC-only.
-- -----------------------------------------------------------------------------
create policy stock_movement_select_active_account
  on public.stock_movement for select to authenticated
  using (public.is_active_account());

create policy inventory_count_select_active_account
  on public.inventory_count for select to authenticated
  using (public.is_active_account());

create policy count_line_select_active_account
  on public.count_line for select to authenticated
  using (public.is_active_account());

-- -----------------------------------------------------------------------------
-- Sensitive records (FR-017): adjustments, returns/refunds, corrections,
-- cancellations, approvals and the audit trail are Owner/Manager only.
-- -----------------------------------------------------------------------------
create policy inventory_adjustment_select_owner_manager
  on public.inventory_adjustment for select to authenticated
  using (public.is_owner_or_manager());

create policy return_refund_select_owner_manager
  on public.return_refund for select to authenticated
  using (public.is_owner_or_manager());

create policy correction_select_owner_manager
  on public.correction for select to authenticated
  using (public.is_owner_or_manager());

create policy cancellation_select_owner_manager
  on public.cancellation for select to authenticated
  using (public.is_owner_or_manager());

create policy authorization_select_owner_manager
  on public.authorization for select to authenticated
  using (public.is_owner_or_manager());

create policy audit_log_select_owner_manager
  on public.audit_log for select to authenticated
  using (public.is_owner_or_manager());

-- -----------------------------------------------------------------------------
-- Chat (RA-3): strictly owner-only. A user cannot reach another conversation by
-- changing an id, because every policy derives ownership from auth.uid().
-- No DELETE policy in Phase 1: soft vs hard deletion is OPEN (Q-M), so the
-- approved "owner may delete" right is intentionally not implemented yet.
-- -----------------------------------------------------------------------------
create policy chat_session_select_own
  on public.chat_session for select to authenticated
  using (user_id = (select auth.uid()) and public.is_active_account());

create policy chat_session_insert_own
  on public.chat_session for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_active_account());

create policy chat_session_update_own
  on public.chat_session for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy chat_message_select_own_session
  on public.chat_message for select to authenticated
  using (public.owns_chat_session(session_id));

create policy chat_message_insert_own_session
  on public.chat_message for insert to authenticated
  with check (public.owns_chat_session(session_id));

-- -----------------------------------------------------------------------------
-- Table privileges. RLS is the authority; these grants keep the surface small.
-- -----------------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on all tables in schema public from authenticated;

grant select on public.role, public.payment_method, public.product,
  public.stock_movement, public.inventory_count, public.count_line
  to authenticated;

grant select on public.user_account, public.user_device
  to authenticated;
grant insert, update on public.user_device to authenticated;
grant update on public.user_account to authenticated;

grant select on public.sale, public.sale_line_item, public.receipt, public.payment,
  public.inventory_adjustment, public.return_refund, public.correction,
  public.cancellation, public.authorization, public.audit_log
  to authenticated;

grant select, insert, update on public.chat_session to authenticated;
grant select, insert on public.chat_message to authenticated;
