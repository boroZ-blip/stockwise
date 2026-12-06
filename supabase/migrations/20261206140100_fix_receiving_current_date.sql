-- =============================================================================
-- Stockwise — forward fix for record_received_stock (20261206140000)
--
-- The applied migration failed at runtime with 42P01 "missing FROM-clause
-- entry for table pg_catalog": `pg_catalog.current_date` is not valid —
-- current_date is a SQL value-function keyword that cannot be
-- schema-qualified. The default received date is now derived from
-- pg_catalog.clock_timestamp()::date.
--
-- This migration only replaces the function body with that one expression
-- changed; everything else is identical to 20261206140000. Applied
-- migrations are immutable.
-- =============================================================================

create or replace function public.record_received_stock(
  p_product_id bigint,
  p_quantity integer,
  p_supplier text,
  p_purchase_cost numeric,
  p_reference_number text,
  p_received_date date default null,
  p_client_reference text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $func$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_supplier text := nullif(btrim(p_supplier), '');
  v_reference text := nullif(btrim(p_reference_number), '');
  v_date date := coalesce(p_received_date, (pg_catalog.clock_timestamp())::date);
  v_client_reference text := nullif(btrim(p_client_reference), '');
  v_before integer;
  v_after integer;
  v_movement_id bigint;
  v_existing_id bigint;
  v_inserted boolean;
  v_attempt int;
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
  if v_role not in ('Owner', 'Manager', 'Inventory Staff') then
    raise exception 'Access denied.' using errcode = '42501';
  end if;

  if p_product_id is null then
    raise exception 'A product is required.' using errcode = '22023';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Quantity received must be a positive whole number.' using errcode = '22023';
  end if;
  if v_supplier is null or char_length(v_supplier) > 120 then
    raise exception 'Supplier is required (1-120 characters).' using errcode = '22023';
  end if;
  if p_purchase_cost is null or p_purchase_cost < 0 or p_purchase_cost > 99999999.99 then
    raise exception 'Purchase cost is out of range.' using errcode = '22023';
  end if;
  if v_reference is null or char_length(v_reference) > 120 then
    raise exception 'Reference or receipt number is required (1-120 characters).' using errcode = '22023';
  end if;
  if v_client_reference is null then
    raise exception 'A receiving reference is required.' using errcode = '22023';
  end if;

  select p.recorded_quantity into v_before
  from public.product p
  where p.product_id = p_product_id
  for update;
  if not found then
    raise exception 'Product not found.' using errcode = 'P0002';
  end if;

  select sm.movement_id into v_existing_id
  from public.stock_movement sm
  where sm.client_reference = v_client_reference;
  if v_existing_id is not null then
    if exists (
      select 1 from public.stock_movement sm
      where sm.movement_id = v_existing_id
        and sm.product_id = p_product_id
        and sm.movement_type = 'received'
        and sm.quantity = p_quantity
        and sm.supplier = v_supplier
        and sm.purchase_cost = p_purchase_cost
        and sm.reference_number = v_reference
        and (sm.movement_datetime)::date = v_date
    ) then
      select p.recorded_quantity into v_after
      from public.product p
      where p.product_id = p_product_id;
      return jsonb_build_object(
        'movement_id', v_existing_id,
        'product_id', p_product_id,
        'quantity', p_quantity,
        'recorded_quantity', v_after,
        'idempotent_replay', true
      );
    else
      raise exception 'This receiving reference was already used with different details.' using errcode = '40001';
    end if;
  end if;

  v_inserted := false;
  for v_attempt in 1 .. 2 loop
    begin
      insert into public.stock_movement (
        product_id, sale_id, movement_type, quantity, movement_datetime,
        reason, supplier, purchase_cost, reference_number, recorded_by,
        client_reference
      ) values (
        p_product_id, null, 'received', p_quantity,
        (v_date)::timestamptz,
        null, v_supplier, p_purchase_cost, v_reference, v_actor,
        v_client_reference
      ) returning movement_id into v_movement_id;
      v_inserted := true;
      exit;
    exception
      when unique_violation then
        null;
    end;
  end loop;

  if not v_inserted then
    select sm.movement_id into v_existing_id
    from public.stock_movement sm
    where sm.client_reference = v_client_reference;
    if v_existing_id is not null then
      raise exception 'This receiving reference was already used with different details.' using errcode = '40001';
    else
      raise exception 'This receiving could not be recorded. Try again.' using errcode = '40001';
    end if;
  end if;

  v_after := v_before + p_quantity;
  update public.product p
  set recorded_quantity = v_after,
      updated_at = pg_catalog.greatest(
        pg_catalog.clock_timestamp(),
        p.updated_at + interval '1 microsecond'
      )
  where p.product_id = p_product_id;

  insert into public.audit_log (
    user_id, action_type, action_ref, actor_context, action_datetime,
    changed_fields, old_values, new_values
  ) values (
    v_actor,
    'Stock Received',
    'movement:' || v_movement_id::text,
    'human',
    pg_catalog.clock_timestamp(),
    array['stock_movement', 'recorded_quantity'],
    jsonb_build_object('recorded_quantity', v_before),
    jsonb_build_object(
      'movement_id', v_movement_id,
      'product_id', p_product_id,
      'movement_type', 'received',
      'quantity', p_quantity,
      'movement_datetime', (v_date)::text,
      'supplier', v_supplier,
      'purchase_cost', p_purchase_cost,
      'reference_number', v_reference,
      'recorded_quantity', v_after,
      'recorded_by', v_actor
    )
  );

  return jsonb_build_object(
    'movement_id', v_movement_id,
    'product_id', p_product_id,
    'quantity', p_quantity,
    'recorded_quantity', v_after,
    'idempotent_replay', false
  );
end;
$func$;

grant execute on function public.record_received_stock(
  bigint, integer, text, numeric, text, date, text
) to authenticated;
