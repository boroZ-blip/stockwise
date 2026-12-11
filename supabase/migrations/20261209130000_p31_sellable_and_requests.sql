-- =============================================================================
-- Stockwise — Phase 3.1: sellable-stock consistency + delegated request workflow
-- ADDITIVE ONLY. No row of business data is changed.
--
-- 3.1.4 Sellable stock:
--   list_products()/get_product() now expose quarantined_quantity and compute
--   is_low_stock from sellable quantity (recorded_quantity - quarantined_quantity)
--   instead of raw on-hand. Callers that need physical on-hand (inventory
--   counts, adjustments, non-sale movements) keep recorded_quantity unchanged.
--   POS availability already used sellable server-side (create_sale); the app
--   layer is updated in this milestone to mirror it in the cart preview.
--
-- 3.1.2 Quarantine release:
--   list_quarantined_lines() supports the release screen. Release itself still
--   goes through release_quarantine (whole return line, restock/writeoff).
--
-- 3.1.3 Delegated requests:
--   list_pending_reversals() lets an Owner/Manager review pending reversal
--   requests and lets delegated staff see their own. reject_reversal() records
--   an explicit rejection; authorization.status is widened to allow
--   'rejected' (existing pending/approved rows are untouched).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. list_products(): sellable-based low-stock flag + quarantined_quantity
-- ---------------------------------------------------------------------------
create or replace function public.list_products()
returns json
language plpgsql
stable
security definer
set search_path = pg_catalog
as $func$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_rows json;
begin
  if v_actor is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not public.is_active_account() then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  v_role := public.current_app_role();
  if v_role is null or v_role not in ('Owner', 'Manager', 'Inventory Staff', 'Cashier') then
    raise exception 'Access denied.' using errcode = '42501';
  end if;

  select coalesce(
    json_agg(
      json_build_object(
        'product_id', p.product_id,
        'product_name', p.product_name,
        'brand_name', p.brand_name,
        'variant', p.variant,
        'selling_price', case when v_role in ('Owner', 'Manager', 'Inventory Staff', 'Cashier') then p.selling_price else null end,
        'recorded_quantity', p.recorded_quantity,
        'quarantined_quantity', p.quarantined_quantity,
        'low_stock_level', case when v_role = 'Cashier' then null else p.low_stock_level end,
        'is_low_stock', ((p.recorded_quantity - p.quarantined_quantity) <= p.low_stock_level),
        'cost', case when v_role = 'Owner' then p.cost else null end,
        'supplier', case when v_role in ('Owner', 'Manager') then p.supplier else null end,
        'updated_at', p.updated_at
      )
      order by p.product_name asc, p.product_id asc
    ), '[]'::json)
  into v_rows
  from public.product p;

  return v_rows;
end
$func$;

comment on function public.list_products() is
  'Phase 3.1: is_low_stock compares sellable (recorded - quarantined) to low_stock_level. quarantined_quantity is exposed so screens can label sellable vs on-hand. Cost remains Owner-only (D2-1).';

-- ---------------------------------------------------------------------------
-- 2. get_product(): same sellable rule for one product
-- ---------------------------------------------------------------------------
create or replace function public.get_product(p_product_id bigint)
returns json
language plpgsql
stable
security definer
set search_path = pg_catalog
as $func$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_row record;
begin
  if v_actor is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not public.is_active_account() then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  v_role := public.current_app_role();
  if v_role is null or v_role not in ('Owner', 'Manager', 'Inventory Staff', 'Cashier') then
    raise exception 'Access denied.' using errcode = '42501';
  end if;

  select *
  into v_row
  from public.product p
  where p.product_id = p_product_id;

  if not found then
    raise exception 'Product not found.' using errcode = 'P0002';
  end if;

  return json_build_object(
    'product_id', v_row.product_id,
    'product_name', v_row.product_name,
    'brand_name', v_row.brand_name,
    'variant', v_row.variant,
    'selling_price', case when v_role in ('Owner', 'Manager', 'Inventory Staff', 'Cashier') then v_row.selling_price else null end,
    'recorded_quantity', v_row.recorded_quantity,
    'quarantined_quantity', v_row.quarantined_quantity,
    'low_stock_level', case when v_role = 'Cashier' then null else v_row.low_stock_level end,
    'is_low_stock', ((v_row.recorded_quantity - v_row.quarantined_quantity) <= v_row.low_stock_level),
    'cost', case when v_role = 'Owner' then v_row.cost else null end,
    'supplier', case when v_role in ('Owner', 'Manager') then v_row.supplier else null end,
    'updated_at', v_row.updated_at
  );
end
$func$;

comment on function public.get_product(p_product_id bigint) is
  'Phase 3.1: is_low_stock compares sellable (recorded - quarantined) to low_stock_level. Cost remains Owner-only (D2-1).';

-- ---------------------------------------------------------------------------
-- 3. Widen authorization.status to allow an explicit 'rejected' decision.
-- Only the CHECK is widened; every existing row keeps its value.
-- ---------------------------------------------------------------------------
alter table public.authorization
  drop constraint if exists authorization_status_known;
alter table public.authorization
  add constraint authorization_status_known
  check (status in ('pending', 'approved', 'rejected'));

comment on constraint authorization_status_known on public.authorization is
  'Phase 3.1: pending | approved | rejected. Rejected is written only by reject_reversal (Owner/Manager).';

-- ---------------------------------------------------------------------------
-- 4. reject_reversal(): Owner/Manager records an explicit rejection.
-- ---------------------------------------------------------------------------
create or replace function public.reject_reversal(p_authorization_id bigint)
returns jsonb
language plpgsql security definer
set search_path to 'pg_catalog'
as $function$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_auth record;
begin
  if v_actor is null or not public.is_active_account() then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  v_role := public.current_app_role();
  if v_role not in ('Owner', 'Manager') then
    raise exception 'Access denied.' using errcode = '42501';
  end if;

  select a.authorization_id, a.status, a.request_payload
    into v_auth
  from public.authorization a
  where a.authorization_id = p_authorization_id
  for update;
  if not found then
    raise exception 'Authorization not found.' using errcode = 'P0002';
  end if;
  if v_auth.status <> 'pending' then
    raise exception 'This authorization has already been decided.' using errcode = '40001';
  end if;
  if v_auth.request_payload is null then
    raise exception 'This authorization has no reversal payload.' using errcode = '22023';
  end if;

  update public.authorization a
  set status = 'rejected', decision_datetime = pg_catalog.clock_timestamp(),
      authorizing_account = v_actor
  where a.authorization_id = p_authorization_id;

  insert into public.audit_log (
    user_id, action_type, action_ref, actor_context, action_datetime,
    changed_fields, old_values, new_values
  ) values (
    v_actor, 'Reversal Rejected', 'authorization:' || p_authorization_id::text,
    'human', pg_catalog.clock_timestamp(),
    array['authorization'],
    jsonb_build_object('status', 'pending'),
    jsonb_build_object('status', 'rejected', 'authorization_id', p_authorization_id,
      'decided_by', v_actor)
  );

  return jsonb_build_object('authorization_id', p_authorization_id, 'status', 'rejected');
end;
$function$;

revoke all on function public.reject_reversal(bigint) from public;
grant execute on function public.reject_reversal(bigint) to authenticated;

comment on function public.reject_reversal(bigint) is
  'Phase 3.1: Owner/Manager rejects a pending reversal request. Delegated staff cannot call it.';

-- ---------------------------------------------------------------------------
-- 5. list_pending_reversals(): request review list.
-- Owner: all. Manager: all pending (needed to approve/reject). Other roles:
-- only their own requests. Reversal requests are identified by a payload with
-- a reversal 'kind'. Inventory-adjustment requests are never included.
-- ---------------------------------------------------------------------------
create or replace function public.list_pending_reversals(p_include_decided boolean default false)
returns jsonb
language plpgsql stable security definer
set search_path to 'pg_catalog'
as $function$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_out jsonb := '[]'::jsonb;
  r record;
begin
  if v_actor is null or not public.is_active_account() then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  v_role := public.current_app_role();
  if v_role is null or v_role not in ('Owner', 'Manager', 'Inventory Staff', 'Cashier') then
    raise exception 'Access denied.' using errcode = '42501';
  end if;

  for r in
    select a.authorization_id, a.request_type, a.target_ref, a.status,
           a.requested_by, ua.username as requested_by_username,
           a.request_datetime, a.decision_datetime, a.request_reason,
           a.request_payload, a.authorizing_account
    from public.authorization a
    join public.user_account ua on ua.user_id = a.requested_by
    where a.request_payload is not null
      and a.request_payload ->> 'kind' in ('return', 'cancellation', 'correction')
      and (
        v_role in ('Owner', 'Manager')
        or a.requested_by = v_actor
      )
      and (
        a.status = 'pending'
        or (p_include_decided and v_role = 'Owner')
        or (p_include_decided and a.requested_by = v_actor)
      )
    order by a.request_datetime desc
    limit 200
  loop
    v_out := v_out || jsonb_build_object(
      'authorization_id', r.authorization_id,
      'request_type', r.request_type,
      'target_ref', r.target_ref,
      'kind', r.request_payload ->> 'kind',
      'sale_id', nullif(r.request_payload ->> 'sale_id', '')::bigint,
      'status', r.status,
      'requested_by', r.requested_by,
      'requested_by_username', r.requested_by_username,
      'request_datetime', r.request_datetime,
      'decision_datetime', r.decision_datetime,
      'request_reason', r.request_reason,
      'authorizing_account', r.authorizing_account,
      'request_payload', r.request_payload
    );
  end loop;

  return v_out;
end;
$function$;

revoke all on function public.list_pending_reversals(boolean) from public;
grant execute on function public.list_pending_reversals(boolean) to authenticated;

comment on function public.list_pending_reversals(boolean) is
  'Phase 3.1: reversal approval queue. Owner/Manager see all pending; staff see only their own. Decided rows only for Owner (or the requester).';

-- ---------------------------------------------------------------------------
-- 6. list_quarantined_lines(): quarantined return lines awaiting release.
-- Owner/Manager only, matching release_quarantine.
-- ---------------------------------------------------------------------------
create or replace function public.list_quarantined_lines()
returns jsonb
language plpgsql stable security definer
set search_path to 'pg_catalog'
as $function$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_out jsonb := '[]'::jsonb;
  r record;
begin
  if v_actor is null or not public.is_active_account() then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  v_role := public.current_app_role();
  if v_role not in ('Owner', 'Manager') then
    raise exception 'Access denied.' using errcode = '42501';
  end if;

  for r in
    select rl.return_line_id, rl.return_refund_id, rl.product_id,
           p.product_name, p.variant p_variant, p.recorded_quantity, p.quarantined_quantity,
           rl.quantity, rl.sale_line_item_id,
           rr.sale_id, rr.recorded_by, rr.recorded_at, rl.recorded_at as line_recorded_at
    from public.return_line rl
    join public.product p on p.product_id = rl.product_id
    join public.return_refund rr on rr.return_refund_id = rl.return_refund_id
    where rl.disposition = 'quarantine'
      and rl.released_at is null
    order by rr.recorded_at desc, rl.return_line_id desc
    limit 200
  loop
    v_out := v_out || jsonb_build_object(
      'return_line_id', r.return_line_id,
      'return_refund_id', r.return_refund_id,
      'product_id', r.product_id,
      'product_name', r.product_name,
      'product_variant', r.p_variant,
      'product_recorded_quantity', r.recorded_quantity,
      'product_quarantined_quantity', r.quarantined_quantity,
      'quantity', r.quantity,
      'sale_line_item_id', r.sale_line_item_id,
      'sale_id', r.sale_id,
      'returned_by', r.recorded_by,
      'returned_at', r.recorded_at
    );
  end loop;

  return v_out;
end;
$function$;

revoke all on function public.list_quarantined_lines() from public;
grant execute on function public.list_quarantined_lines() to authenticated;

comment on function public.list_quarantined_lines() is
  'Phase 3.1: quarantined return lines awaiting release. Owner/Manager only, matching release_quarantine.';
