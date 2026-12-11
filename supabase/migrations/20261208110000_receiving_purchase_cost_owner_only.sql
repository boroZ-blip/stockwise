-- =============================================================================
-- Stockwise — Phase 2.1 remediation A: receiving separated from purchase-cost
-- access (D2-1 follow-up).
--
-- Before this migration, `record_received_stock` required a purchase cost from
-- every role that could receive stock (Owner, Manager, Inventory Staff). That
-- let a Manager — who may not read `product.cost` under D2-1 — enter and have
-- recorded a purchase-cost value on every receiving.
--
-- After this migration, stock receiving is unchanged for every receiving role
-- (permission, quantity, supplier, reference, date, idempotency, audit,
-- movement), and only the purchase-cost value is Owner-only:
--
--   * Owner: MUST supply a purchase cost (existing FR-041 behaviour, unchanged);
--     it is recorded on the movement and in the audit row exactly as before.
--   * Manager / Inventory Staff: MUST NOT supply one. A submitted value is
--     rejected with 42501. The movement stores purchase_cost as NULL and the
--     audit row records NULL — never a submitted value echoed back, and never a
--     fabricated zero. Receiving does not touch `product.cost` (it never did;
--     cost changes go through `update_product`, which D2-1 already gates), so
--     an existing recorded cost is preserved and a product with no cost gets
--     no cost from a non-Owner receiving.
--
-- Everything else in the function body is identical to the live definition in
-- 20261206140200_fix_receiving_greatest.sql.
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
  v_is_owner boolean := false;
  v_effective_cost numeric;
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

  -- D2-1 (Phase 2.1 remediation A): receiving is operational; the purchase-cost
  -- value is Owner-only. A non-Owner caller who submits one is refused, never
  -- silently ignored, so a manipulated request cannot influence the record.
  v_is_owner := public.is_owner();

  if p_product_id is null then
    raise exception 'A product is required.' using errcode = '22023';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Quantity received must be a positive whole number.' using errcode = '22023';
  end if;
  if v_supplier is null or char_length(v_supplier) > 120 then
    raise exception 'Supplier is required (1-120 characters).' using errcode = '22023';
  end if;
  if v_is_owner then
    if p_purchase_cost is null or p_purchase_cost < 0 or p_purchase_cost > 99999999.99 then
      raise exception 'Purchase cost is out of range.' using errcode = '22023';
    end if;
    v_effective_cost := p_purchase_cost;
  else
    if p_purchase_cost is not null then
      raise exception 'Purchase cost is Owner-only (BR-06, D2-1).' using errcode = '42501';
    end if;
    v_effective_cost := null;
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
        -- IS NOT DISTINCT FROM so a Manager/Staff retry with a NULL effective
        -- cost still replays (NULL = NULL would never match).
        and sm.purchase_cost is not distinct from v_effective_cost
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
        null, v_supplier, v_effective_cost, v_reference, v_actor,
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
      updated_at = greatest(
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
      'purchase_cost', v_effective_cost,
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

comment on function public.record_received_stock(bigint, integer, text, numeric, text, date, text) is
  'Stock receiving (Owner/Manager/Inventory Staff). D2-1: purchase cost is Owner-only — non-Owner callers must not submit one (42501) and the movement/audit store NULL; receiving never updates product.cost.';

-- ---------------------------------------------------------------------------
-- FR-041 vs D2-1: the initial schema constraint requires a non-null
-- purchase_cost on every "received" movement. A Manager/Staff receiving now
-- stores NULL (no value may be submitted), and PostgreSQL does not allow
-- subqueries in CHECK constraints, so the check cannot decide by caller.
--
-- The two callers are already separated by the RPC, not by this check:
-- record_received_stock requires the cost from an Owner and rejects a
-- submitted cost from any other receiving role with 42501 — so a NULL
-- purchase_cost on a received movement can only come from that RPC's
-- non-Owner branch. Supplier and reference remain required for every
-- receiving role; only the purchase-cost leg is narrowed, exactly as D2-1
-- requires. Owner behaviour is unchanged.
-- ---------------------------------------------------------------------------
alter table public.stock_movement
  drop constraint if exists stock_movement_received_details;

alter table public.stock_movement
  add constraint stock_movement_received_details check (
    movement_type <> 'received'
    or (supplier is not null and reference_number is not null)
  );

-- Grants are preserved by CREATE OR REPLACE; restated for an explicit fresh apply.
grant execute on function public.record_received_stock(
  bigint, integer, text, numeric, text, date, text
) to authenticated;
