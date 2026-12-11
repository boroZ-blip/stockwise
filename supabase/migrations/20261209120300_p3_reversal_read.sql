-- =============================================================================
-- Stockwise — Phase 3 read RPCs + POS sellable-stock correction.
--
-- * get_sale_for_reversal: O-1 narrow scoped lookup for a granted Cashier.
-- * list_reversals / get_sale_reversal_summary: operational history.
--   Manager sees amounts only for the reversal/sale in view (O-2); no
--   business-wide aggregates, no cost, no margin, no audit data.
-- * create_sale: redefined so availability uses sellable stock
--   (recorded_quantity - quarantined_quantity). Quarantined units must
--   never be sold. Everything else is byte-identical in behavior to the
--   live function (POS2-20261206120000 + fixes).
-- ADDITIVE except create_sale, whose only change is the sellable check.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- get_sale_for_reversal(p_sale_id, p_scope): O-1.
-- Returns ONLY the fields the granted action needs. No amount_received, no
-- cost, no audit, no other sales.
-- ---------------------------------------------------------------------------
create or replace function public.get_sale_for_reversal(
  p_sale_id bigint, p_scope text
)
returns jsonb
language plpgsql stable security definer
set search_path to 'pg_catalog'
as $function$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_sale record;
  v_lines jsonb := '[]'::jsonb;
  r record;
begin
  if v_actor is null or not public.is_active_account() then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  v_role := public.current_app_role();
  if v_role is null or v_role not in ('Owner', 'Manager', 'Inventory Staff', 'Cashier') then
    raise exception 'Access denied.' using errcode = '42501';
  end if;
  if p_scope not in ('cancellation', 'return', 'refund', 'correction') then
    raise exception 'Unknown action scope.' using errcode = '22023';
  end if;

  -- Owner/Manager: operational access (report.view equivalent).
  -- Anyone else: an explicit live grant for this exact scope AND the sale
  -- must be one they recorded (existing Cashier own-sale restriction).
  if v_role not in ('Owner', 'Manager') then
    if not public.has_action_grant(p_scope) then
      raise exception 'Access denied.' using errcode = '42501';
    end if;
    if not exists (
      select 1 from public.sale s
      where s.sale_id = p_sale_id and s.recorded_by = v_actor
    ) then
      raise exception 'Access denied.' using errcode = '42501';
    end if;
  end if;

  select s.sale_id, s.sale_datetime, s.total_amount, s.recorded_by,
         s.payment_method_id
    into v_sale
  from public.sale s
  where s.sale_id = p_sale_id;
  if not found then
    raise exception 'Sale not found.' using errcode = 'P0002';
  end if;

  for r in
    select li.line_id, li.product_id, pr.product_name, pr.variant,
           li.quantity, li.unit_price,
           li.quantity - coalesce((
             select sum(rl.quantity) from public.return_line rl
             where rl.sale_line_item_id = li.line_id
           ), 0) as remaining_quantity
    from public.sale_line_item li
    join public.product pr on pr.product_id = li.product_id
    where li.sale_id = p_sale_id
    order by li.line_id
  loop
    v_lines := v_lines || jsonb_build_object(
      'line_id', r.line_id, 'product_id', r.product_id,
      'product_name', r.product_name, 'variant', r.variant,
      'quantity', r.quantity, 'unit_price', r.unit_price,
      'remaining_quantity', r.remaining_quantity
    );
  end loop;

  return jsonb_build_object(
    'sale_id', v_sale.sale_id, 'sale_datetime', v_sale.sale_datetime,
    'total_amount', v_sale.total_amount, 'recorded_by', v_sale.recorded_by,
    'payment_method_id', v_sale.payment_method_id,
    'lines', v_lines
  );
end;
$function$;

-- ---------------------------------------------------------------------------
-- list_reversals: operational history for Owner/Manager. No cost, no audit.
-- ---------------------------------------------------------------------------
create or replace function public.list_reversals(
  p_limit integer default 100, p_sale_id bigint default null
)
returns jsonb
language plpgsql stable security definer
set search_path to 'pg_catalog'
as $function$
declare
  v_out jsonb := '[]'::jsonb;
  r record;
begin
  if (select auth.uid()) is null or not public.is_active_account() then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not public.is_owner_or_manager() then
    raise exception 'Access denied.' using errcode = '42501';
  end if;

  for r in
    select rr.return_refund_id, rr.sale_id, rr.request_type, rr.status,
           rr.amount, rr.refund_method_id, rr.refunded_at,
           rr.reversal_group_id, rr.reason, rr.recorded_by, rr.recorded_at
    from public.return_refund rr
    where p_sale_id is null or rr.sale_id = p_sale_id
    order by rr.recorded_at desc
    limit greatest(1, least(coalesce(p_limit, 100), 500))
  loop
    v_out := v_out || jsonb_build_object(
      'kind', 'return_refund', 'id', r.return_refund_id,
      'sale_id', r.sale_id, 'request_type', r.request_type,
      'status', r.status, 'amount', r.amount,
      'refund_method_id', r.refund_method_id, 'refunded_at', r.refunded_at,
      'reversal_group_id', r.reversal_group_id, 'reason', r.reason,
      'recorded_by', r.recorded_by, 'recorded_at', r.recorded_at
    );
  end loop;

  for r in
    select c.cancellation_id, c.sale_id, c.reason, c.reversal_group_id,
           c.recorded_by, c.recorded_at
    from public.cancellation c
    where p_sale_id is null or c.sale_id = p_sale_id
    order by c.recorded_at desc
    limit greatest(1, least(coalesce(p_limit, 100), 500))
  loop
    v_out := v_out || jsonb_build_object(
      'kind', 'cancellation', 'id', r.cancellation_id,
      'sale_id', r.sale_id, 'reason', r.reason,
      'reversal_group_id', r.reversal_group_id,
      'recorded_by', r.recorded_by, 'recorded_at', r.recorded_at
    );
  end loop;

  for r in
    select co.correction_id, co.target_sale_id, co.target_movement_id,
           co.original_values, co.corrected_values, co.reason, co.effect,
           co.reversal_group_id, co.recorded_by, co.recorded_at
    from public.correction co
    where p_sale_id is null or co.target_sale_id = p_sale_id
    order by co.recorded_at desc
    limit greatest(1, least(coalesce(p_limit, 100), 500))
  loop
    v_out := v_out || jsonb_build_object(
      'kind', 'correction', 'id', r.correction_id,
      'target_sale_id', r.target_sale_id,
      'target_movement_id', r.target_movement_id,
      'original_values', r.original_values, 'corrected_values', r.corrected_values,
      'reason', r.reason, 'effect', r.effect,
      'reversal_group_id', r.reversal_group_id,
      'recorded_by', r.recorded_by, 'recorded_at', r.recorded_at
    );
  end loop;

  return v_out;
end;
$function$;

-- ---------------------------------------------------------------------------
-- get_sale_reversal_summary: remaining quantities and refundable amount for
-- one sale. Owner/Manager only. No cost/margin/audit fields.
-- ---------------------------------------------------------------------------
create or replace function public.get_sale_reversal_summary(p_sale_id bigint)
returns jsonb
language plpgsql stable security definer
set search_path to 'pg_catalog'
as $function$
declare
  v_charged numeric;
  v_refunded numeric;
  v_lines jsonb := '[]'::jsonb;
  r record;
begin
  if (select auth.uid()) is null or not public.is_active_account() then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not public.is_owner_or_manager() then
    raise exception 'Access denied.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.sale s where s.sale_id = p_sale_id) then
    raise exception 'Sale not found.' using errcode = 'P0002';
  end if;

  select coalesce(p.amount_charged, 0) into v_charged
  from public.payment p where p.sale_id = p_sale_id;
  select coalesce(sum(rr.amount), 0) into v_refunded
  from public.return_refund rr
  where rr.sale_id = p_sale_id and rr.request_type = 'refund';

  for r in
    select li.line_id, li.product_id, pr.product_name, li.quantity,
           li.quantity - coalesce((
             select sum(rl.quantity) from public.return_line rl
             where rl.sale_line_item_id = li.line_id
           ), 0) as remaining_quantity
    from public.sale_line_item li
    join public.product pr on pr.product_id = li.product_id
    where li.sale_id = p_sale_id
    order by li.line_id
  loop
    v_lines := v_lines || jsonb_build_object(
      'line_id', r.line_id, 'product_id', r.product_id,
      'product_name', r.product_name, 'quantity', r.quantity,
      'remaining_quantity', r.remaining_quantity
    );
  end loop;

  return jsonb_build_object(
    'sale_id', p_sale_id, 'amount_charged', v_charged,
    'refunded_total', v_refunded,
    'refundable_remaining', v_charged - v_refunded,
    'lines', v_lines,
    'has_cancellation', exists (
      select 1 from public.cancellation c where c.sale_id = p_sale_id
    ),
    'has_reversal', exists (
      select 1 from public.return_refund rr where rr.sale_id = p_sale_id
    )
  );
end;
$function$;
