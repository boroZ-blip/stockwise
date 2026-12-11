-- =============================================================================
-- Stockwise — Phase 3 guards, grant helper, RLS and grants.
-- ADDITIVE ONLY. No existing table, policy or function behavior changes.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- has_action_grant(scope): true only for a live, unexpired, unrevoked grant
-- of the caller for exactly this scope (D3-2, O-5).
-- ---------------------------------------------------------------------------
create or replace function public.has_action_grant(p_scope text)
returns boolean
language sql stable security definer
set search_path to 'public', 'pg_temp'
as $function$
  select exists (
    select 1
    from public.staff_action_grant g
    where g.user_id = (select auth.uid())
      and g.action_scope = p_scope
      and g.revoked_at is null
      and g.expires_at > pg_catalog.clock_timestamp()
  )
$function$;

-- ---------------------------------------------------------------------------
-- guard_return_line_quantity: cumulative returned quantity per sale line
-- cannot exceed the sold quantity. Defence in depth behind the RPC lock.
-- ---------------------------------------------------------------------------
create or replace function public.guard_return_line_quantity()
returns trigger
language plpgsql security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_sold integer;
  v_prior integer;
begin
  select li.quantity into v_sold
  from public.sale_line_item li
  where li.line_id = new.sale_line_item_id;
  if not found then
    raise exception 'Sale line not found.' using errcode = 'P0002';
  end if;

  -- The referenced line's product must be the product being returned.
  if exists (
    select 1 from public.sale_line_item li
    where li.line_id = new.sale_line_item_id
      and li.product_id <> new.product_id
  ) then
    raise exception 'Returned product does not match the sale line.' using errcode = '22023';
  end if;

  select coalesce(sum(rl.quantity), 0) into v_prior
  from public.return_line rl
  where rl.sale_line_item_id = new.sale_line_item_id
    and rl.return_line_id is distinct from coalesce(new.return_line_id, -1);

  if v_prior + new.quantity > v_sold then
    raise exception 'Returned quantity exceeds the sold quantity for this line.' using errcode = '22023';
  end if;

  return new;
end;
$function$;

drop trigger if exists return_line_quantity_guard on public.return_line;

create trigger return_line_quantity_guard
  before insert or update on public.return_line
  for each row execute function public.guard_return_line_quantity();

-- ---------------------------------------------------------------------------
-- guard_refund_ceiling: cumulative refunds for one payment cannot exceed
-- amount_charged. amount_received (tender) is never used.
-- ---------------------------------------------------------------------------
create or replace function public.guard_refund_ceiling()
returns trigger
language plpgsql security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_charged numeric;
  v_payment_sale bigint;
  v_prior numeric;
begin
  if new.request_type <> 'refund' then
    return new;
  end if;

  select p.amount_charged, p.sale_id into v_charged, v_payment_sale
  from public.payment p
  where p.payment_id = new.payment_id
  for update;
  if not found then
    raise exception 'Payment not found.' using errcode = 'P0002';
  end if;

  if v_payment_sale <> new.sale_id then
    raise exception 'Refund payment does not belong to this sale.' using errcode = '22023';
  end if;

  select coalesce(sum(rr.amount), 0) into v_prior
  from public.return_refund rr
  where rr.payment_id = new.payment_id
    and rr.request_type = 'refund'
    and rr.return_refund_id is distinct from coalesce(new.return_refund_id, -1);

  if new.amount is null or v_prior + new.amount > v_charged then
    raise exception 'Refund exceeds the refundable amount.' using errcode = '22023';
  end if;

  return new;
end;
$function$;

drop trigger if exists return_refund_ceiling_guard on public.return_refund;

create trigger return_refund_ceiling_guard
  before insert or update on public.return_refund
  for each row execute function public.guard_refund_ceiling();

-- ---------------------------------------------------------------------------
-- guard_quarantine_bounds: a release must never drive quarantined_quantity
-- negative or above recorded_quantity. Also blocks direct quantity edits
-- that would break the invariant.
-- ---------------------------------------------------------------------------
create or replace function public.guard_quarantine_bounds()
returns trigger
language plpgsql security definer
set search_path to 'public', 'pg_temp'
as $function$
begin
  if new.quarantined_quantity < 0 then
    raise exception 'Quarantined quantity cannot be negative.' using errcode = '22023';
  end if;
  if new.quarantined_quantity > new.recorded_quantity then
    raise exception 'Quarantined quantity cannot exceed recorded quantity.' using errcode = '22023';
  end if;
  return new;
end;
$function$;

drop trigger if exists product_quarantine_guard on public.product;

create trigger product_quarantine_guard
  before insert or update on public.product
  for each row execute function public.guard_quarantine_bounds();

-- ---------------------------------------------------------------------------
-- RLS: new tables. Writes stay impossible for `authenticated` (no write
-- policy, no grant); RPCs are the only write path.
-- ---------------------------------------------------------------------------
alter table public.return_line enable row level security;
alter table public.staff_action_grant enable row level security;

drop policy if exists return_line_select_owner_manager on public.return_line;
create policy return_line_select_owner_manager
  on public.return_line for select
  to authenticated
  using (public.is_owner_or_manager());

drop policy if exists staff_action_grant_select_owner on public.staff_action_grant;
create policy staff_action_grant_select_owner
  on public.staff_action_grant for select
  to authenticated
  using (public.is_owner());

drop policy if exists staff_action_grant_select_self on public.staff_action_grant;
create policy staff_action_grant_select_self
  on public.staff_action_grant for select
  to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Grants: match the established pattern.
-- ---------------------------------------------------------------------------
revoke all on public.return_line from anon;
revoke all on public.staff_action_grant from anon;
revoke all on public.return_line from authenticated;
revoke all on public.staff_action_grant from authenticated;
grant select on public.return_line to authenticated;
grant select on public.staff_action_grant to authenticated;
