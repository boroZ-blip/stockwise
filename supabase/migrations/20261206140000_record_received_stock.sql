-- =============================================================================
-- Stockwise — Stock Receiving (record_received_stock RPC)
--
-- Implements the approved receiving workflow (Figma I05 Stock Movement;
-- RDR FR-035, FR-039, FR-040, FR-041, FR-032, FR-043):
--   * a `received` stock_movement recording product, quantity, date,
--     supplier, purchase cost, and reference/receipt number;
--   * product.recorded_quantity incremented in the SAME transaction
--     (FR-032, UML StockMovement.updateProductQuantity);
--   * recorder attribution (FR-043) and an audit_log row, atomic with the
--     movement and quantity update (no partial writes on failure).
--
-- Design decisions resolved from approved sources (NOT new business rules):
--   * Sign convention (M3 U-1, for `received` only): received quantities
--     are stored as positive deltas. This mirrors the owner-approved POS-2
--     signed-delta decision (POS2-U1) whose sale-side behavior is live in
--     production data (sale movements store negative quantities). The
--     quantity column carries a delta, not a magnitude review.
--   * Authorization: receiving is NOT an FR-018 controlled action (the
--     FR-018 list is adjustments, refunds, corrections, price/product
--     changes). The gate is the existing `stock.record` permission set
--     (Owner, Manager, Inventory Staff; FR-013/FR-043). Cashier is denied.
--     M3 U-2/U-3 (pending-approval representation, adjustment trigger)
--     concern adjustments only and do not affect this function.
--   * Idempotency: additive `client_reference` column + partial unique
--     index on stock_movement, mirroring the approved POS-2 pattern. A
--     retry with the same key and identical details returns the original
--     movement; the same key with different details raises 40001.
--
-- Dependencies:
--   * Requires M2 Phase A (20261206090000): product.updated_at column,
--     which this function advances monotonically on every receiving write.
--   * SECURITY DEFINER: the function owner context is the only write
--     path — base tables keep their existing RLS (no INSERT/UPDATE
--     policies on stock_movement; direct product-table access was revoked
--     by M2 Phase C and stays revoked).
--
-- This migration is ADDITIVE: one nullable column, one partial unique
-- index, one SECURITY DEFINER function, one grant. No existing table,
-- column, policy, trigger, or function behavior changes.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- RECEIVING-IDEM: idempotency key on public.stock_movement.
--   client_reference: client-generated UUID per receiving attempt.
--   Partial unique index: NULL keys (all pre-existing rows) never collide.
-- ---------------------------------------------------------------------------
alter table public.stock_movement
  add column if not exists client_reference text;

comment on column public.stock_movement.client_reference is
  'Stock Receiving (RECEIVING-IDEM): client-generated UUID per receiving attempt. The partial unique index below enforces one movement per key.';

create unique index if not exists stock_movement_client_reference_unique
  on public.stock_movement (client_reference)
  where client_reference is not null;

-- ---------------------------------------------------------------------------
-- record_received_stock: atomically record one `received` movement, bump
-- the product's recorded quantity, and write the audit row.
--
-- Validation failures raise 22023; product-not-found raises P0002;
-- idempotency key reuse with different details raises 40001; auth failures
-- raise 42501. Parameter order note: p_received_date and p_client_reference
-- carry defaults and must come last (SQL requires every parameter after a
-- defaulted one to also have a default).
-- ---------------------------------------------------------------------------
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
  v_date date := coalesce(p_received_date, pg_catalog.current_date);
  v_client_reference text := nullif(btrim(p_client_reference), '');
  v_before integer;
  v_after integer;
  v_movement_id bigint;
  v_existing_id bigint;
  v_inserted boolean;
  v_attempt int;
begin
  -- 1-3. Authentication, active account, fail-closed role allow-list.
  --    Gate = stock.record (FR-013/FR-043): Owner, Manager, Inventory Staff.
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

  -- 4. Scalar validation (FR-039..FR-041; DB is authoritative).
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

  -- 5. Lock the product row so quantity updates serialize; fail if unknown.
  select p.recorded_quantity into v_before
  from public.product p
  where p.product_id = p_product_id
  for update;
  if not found then
    raise exception 'Product not found.' using errcode = 'P0002';
  end if;

  -- 6. Idempotent-retry fast path: same key + identical details returns the
  --    original movement; same key + different details conflicts (40001).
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

  -- 7. Insert the movement inside a savepoint so a concurrent same-key
  --    winner surfaces as a catchable unique_violation (mirrors create_sale).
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
        -- A concurrent request won the key; the loop re-checks below.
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

  -- 8. Bump the recorded quantity and advance updated_at monotonically
  --    (mirrors update_product; guarantees strict increase under load).
  v_after := v_before + p_quantity;
  update public.product p
  set recorded_quantity = v_after,
      updated_at = pg_catalog.greatest(
        pg_catalog.clock_timestamp(),
        p.updated_at + interval '1 microsecond'
      )
  where p.product_id = p_product_id;

  -- 9. Audit row — same transaction, so an audit failure rolls back the
  --    movement and quantity update together (mirrors create_product D-6).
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
