-- =============================================================================
-- Stockwise — authorization helpers, integrity guards
--
-- Helper functions are SECURITY DEFINER so that policies can read
-- user_account/role/chat_session without recursing through those tables' own
-- RLS policies. They are STABLE, take no user-supplied identity, and always
-- derive the caller from auth.uid().
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Role of the signed-in, active account (NULL when unknown or deactivated).
-- Deactivation therefore removes all data access (FR-008/FR-009).
-- -----------------------------------------------------------------------------
create or replace function public.current_app_role()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select r.role_name
  from public.user_account ua
  join public.role r on r.role_id = ua.role_id
  where ua.user_id = (select auth.uid())
    and ua.status = 'active'
$$;

create or replace function public.is_active_account()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.current_app_role() is not null
$$;

create or replace function public.is_owner_or_manager()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(public.current_app_role() in ('Owner', 'Manager'), false)
$$;

-- FR-013: Inventory Staff maintain product and stock records.
create or replace function public.can_manage_products()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(public.current_app_role() in ('Owner', 'Manager', 'Inventory Staff'), false)
$$;

-- Owner/Manager see every sale; a Cashier sees only sales they recorded (FR-017
-- scope is not defined by the RDR — see RLS report, provisional narrow reading).
create or replace function public.can_read_sale(p_sale_id bigint)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.is_owner_or_manager()
      or exists (
        select 1
        from public.sale s
        where s.sale_id = p_sale_id
          and s.recorded_by = (select auth.uid())
          and public.is_active_account()
      )
$$;

-- RA-3: a conversation is readable only by its owning account.
create or replace function public.owns_chat_session(p_session_id bigint)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.chat_session cs
    where cs.session_id = p_session_id
      and cs.user_id = (select auth.uid())
      and public.is_active_account()
  )
$$;

revoke all on function public.current_app_role() from public;
revoke all on function public.is_active_account() from public;
revoke all on function public.is_owner_or_manager() from public;
revoke all on function public.can_manage_products() from public;
revoke all on function public.can_read_sale(bigint) from public;
revoke all on function public.owns_chat_session(bigint) from public;

grant execute on function public.current_app_role() to authenticated;
grant execute on function public.is_active_account() to authenticated;
grant execute on function public.is_owner_or_manager() to authenticated;
grant execute on function public.can_manage_products() to authenticated;
grant execute on function public.can_read_sale(bigint) to authenticated;
grant execute on function public.owns_chat_session(bigint) to authenticated;

-- -----------------------------------------------------------------------------
-- FR-015 / BR-05: selling price and cost changes require Owner or Manager.
-- RLS is row-level, so this rule needs a column-aware guard.
-- A NULL auth.uid() means a trusted server-side context (migration, seeding or
-- a SECURITY DEFINER function), which is allowed.
-- -----------------------------------------------------------------------------
create or replace function public.enforce_price_change_authorization()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if (select auth.uid()) is null then
    return new;
  end if;

  if (new.selling_price is distinct from old.selling_price
      or new.cost is distinct from old.cost)
     and not public.is_owner_or_manager() then
    raise exception 'Changing selling price or cost requires Owner or Manager authorization (FR-015, BR-05).'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create trigger product_price_change_guard
  before update on public.product
  for each row
  execute function public.enforce_price_change_authorization();

-- -----------------------------------------------------------------------------
-- Privilege-escalation guards on user_account (Phase 1 requirement: a user must
-- not be able to escalate their own role).
-- -----------------------------------------------------------------------------
create or replace function public.enforce_role_assignment_rules()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor_role text;
begin
  if new.role_id is not distinct from old.role_id then
    return new;
  end if;

  -- Trusted server-side context: seeding and administrative provisioning.
  if (select auth.uid()) is null then
    return new;
  end if;

  actor_role := public.current_app_role();

  if new.user_id = (select auth.uid()) then
    raise exception 'An account cannot change its own role.' using errcode = '42501';
  end if;

  if actor_role is distinct from 'Owner'
     and exists (select 1 from public.role r where r.role_id = new.role_id and r.role_name = 'Owner') then
    raise exception 'Only an Owner may assign the Owner role.' using errcode = '42501';
  end if;

  return new;
end;
$$;

create trigger user_account_role_guard
  before update on public.user_account
  for each row
  execute function public.enforce_role_assignment_rules();

-- -----------------------------------------------------------------------------
-- FR-096 / FR-097 / FR-016: the audit trail is append-only.
-- -----------------------------------------------------------------------------
create or replace function public.enforce_audit_log_append_only()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Trusted maintenance context (no end-user JWT) may still correct history.
  if (select auth.uid()) is null then
    return coalesce(new, old);
  end if;

  raise exception 'audit_log is append-only: rows cannot be updated or deleted (FR-097).'
    using errcode = '42501';
end;
$$;

create trigger audit_log_append_only
  before update or delete on public.audit_log
  for each row
  execute function public.enforce_audit_log_append_only();

-- -----------------------------------------------------------------------------
-- Server-side sequencing helper for future atomic business transactions.
--
-- The POS write path (Sale + SaleLineItem + Payment + Receipt + StockMovement +
-- AuditLog) must be one transaction. Later phases implement it as a
-- SECURITY DEFINER function; this guard documents the intent and keeps the
-- append-only audit rule from blocking that privileged path.
-- Phase 1 intentionally implements NO business write transaction.
-- -----------------------------------------------------------------------------
