-- =============================================================================
-- Stockwise � Corrective migration: unqualify greatest() in the Focused
-- Completion RPCs (2026-12-07). Additive fix only.
--
-- CAUSE: `pg_catalog.greatest(...)` raises 42883 ("function
-- pg_catalog.greatest(timestamptz, timestamptz) does not exist"). GREATEST is
-- a special SQL construct (not a plain catalog function), so it must be
-- called unqualified; the pre-existing record_received_stock uses
-- `greatest(` unqualified and works. Two of the five functions created by
-- 20261207090000 (record_non_sale_stock_movement, approve_adjustment) used
-- the schema-qualified form and were uncallable: every write failed with
-- 42883 and rolled back with zero partial writes. This migration re-issues
-- both functions byte-identically except for the unqualified `greatest(`.
-- Nothing else changes: SECURITY DEFINER, search_path, grants, schema.
-- =============================================================================

create or replace function public.record_non_sale_stock_movement(
  p_product_id bigint,
  p_movement_type text,
  p_quantity integer,
  p_reason text default null,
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
  v_reason text := nullif(btrim(p_reason), '');
  v_client_reference text := nullif(btrim(p_client_reference), '');
  v_before integer;
  v_after integer;
  v_movement_id bigint;
  v_existing_id bigint;
  v_inserted boolean;
  v_attempt int;
begin
  -- 1-3. Authentication, active account, fail-closed role allow-list.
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

  -- 4. Scalar validation. p_quantity is the magnitude; storage is signed.
  if p_product_id is null then
    raise exception 'A product is required.' using errcode = '22023';
  end if;
  if p_movement_type not in ('damaged', 'missing') then
    raise exception 'Only damaged or missing movements can be recorded here.' using errcode = '22023';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Quantity must be a positive whole number.' using errcode = '22023';
  end if;
  if v_reason is not null and char_length(v_reason) > 500 then
    raise exception 'Reason must be 500 characters or fewer.' using errcode = '22023';
  end if;
  if v_client_reference is null then
    raise exception 'A movement reference is required.' using errcode = '22023';
  end if;

  -- 5. Lock the product row so quantity updates serialize; fail if unknown.
  select p.recorded_quantity into v_before
  from public.product p
  where p.product_id = p_product_id
  for update;
  if not found then
    raise exception 'Product not found.' using errcode = 'P0002';
  end if;

  -- 6. Idempotent-retry fast path: field-by-field payload compare.
  --    This runs BEFORE the D8 ceiling (H-1): an identical replay must return
  --    the original result even when stock has since drained below the
  --    movement quantity (e.g. damaged 5 from 5 -> qty 0 -> replay of qty 5).
  select sm.movement_id into v_existing_id
  from public.stock_movement sm
  where sm.client_reference = v_client_reference;
  if v_existing_id is not null then
    if exists (
      select 1 from public.stock_movement sm
      where sm.movement_id = v_existing_id
        and sm.product_id = p_product_id
        and sm.movement_type = p_movement_type
        and sm.quantity = -p_quantity
        and sm.reason is not distinct from v_reason
    ) then
      select p.recorded_quantity into v_after
      from public.product p
      where p.product_id = p_product_id;
      return jsonb_build_object(
        'movement_id', v_existing_id,
        'product_id', p_product_id,
        'movement_type', p_movement_type,
        'quantity', -p_quantity,
        'recorded_quantity', v_after,
        'idempotent_replay', true
      );
    else
      raise exception 'This movement reference was already used with different details.' using errcode = '40001';
    end if;
  end if;

  -- D8: a NEW movement must not exceed the locked recorded quantity.
  if p_quantity > v_before then
    raise exception 'Quantity exceeds the recorded stock for this product.' using errcode = '22023';
  end if;

  -- 7. Insert inside a savepoint so a concurrent same-key winner surfaces as
  --    a catchable unique_violation (mirrors record_received_stock).
  v_inserted := false;
  for v_attempt in 1 .. 2 loop
    begin
      insert into public.stock_movement (
        product_id, sale_id, movement_type, quantity, movement_datetime,
        reason, recorded_by, client_reference
      ) values (
        p_product_id, null, p_movement_type, -p_quantity,
        pg_catalog.clock_timestamp(),
        v_reason, v_actor, v_client_reference
      ) returning movement_id into v_movement_id;
      v_inserted := true;
      exit;
    exception
      when unique_violation then
        null;
    end;
  end loop;

  if not v_inserted then
    -- M-1: a concurrent same-key winner committed. Re-run the SAME field-by-
    -- field compare as the fast path: identical payload -> return the
    -- original as a replay; genuinely different payload -> 40001. No raw
    -- conflict is raised against an identical winner.
    select sm.movement_id into v_existing_id
    from public.stock_movement sm
    where sm.client_reference = v_client_reference;
    if v_existing_id is null then
      raise exception 'This movement could not be recorded. Try again.' using errcode = '40001';
    end if;
    if exists (
      select 1 from public.stock_movement sm
      where sm.movement_id = v_existing_id
        and sm.product_id = p_product_id
        and sm.movement_type = p_movement_type
        and sm.quantity = -p_quantity
        and sm.reason is not distinct from v_reason
    ) then
      select p.recorded_quantity into v_after
      from public.product p
      where p.product_id = p_product_id;
      return jsonb_build_object(
        'movement_id', v_existing_id,
        'product_id', p_product_id,
        'movement_type', p_movement_type,
        'quantity', -p_quantity,
        'recorded_quantity', v_after,
        'idempotent_replay', true
      );
    else
      raise exception 'This movement reference was already used with different details.' using errcode = '40001';
    end if;
  end if;

  -- 8. Decrement the recorded quantity; advance updated_at monotonically.
  v_after := v_before - p_quantity;
  update public.product p
  set recorded_quantity = v_after,
      updated_at = greatest(
        pg_catalog.clock_timestamp(),
        p.updated_at + interval '1 microsecond'
      )
  where p.product_id = p_product_id;

  -- 9. Audit row in the same transaction.
  insert into public.audit_log (
    user_id, action_type, action_ref, actor_context, action_datetime,
    changed_fields, old_values, new_values
  ) values (
    v_actor,
    'Stock Movement Recorded',
    'movement:' || v_movement_id::text,
    'human',
    pg_catalog.clock_timestamp(),
    array['stock_movement', 'recorded_quantity'],
    jsonb_build_object('recorded_quantity', v_before),
    jsonb_build_object(
      'movement_id', v_movement_id,
      'product_id', p_product_id,
      'movement_type', p_movement_type,
      'quantity', -p_quantity,
      'reason', v_reason,
      'recorded_quantity', v_after,
      'recorded_by', v_actor
    )
  );

  return jsonb_build_object(
    'movement_id', v_movement_id,
    'product_id', p_product_id,
    'movement_type', p_movement_type,
    'quantity', -p_quantity,
    'recorded_quantity', v_after,
    'idempotent_replay', false
  );
end;
$func$;

create or replace function public.approve_adjustment(
  p_authorization_id bigint
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $func$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_auth record;
  v_line record;
  v_count_datetime timestamptz;
  v_product_id bigint;
  v_s integer;
  v_c integer;
  v_k integer;
  v_p integer;
  v_d integer;
  v_new integer;
  v_movement_id bigint;
  v_adjustment_id bigint;
  v_history_sum bigint;
  v_history_mismatch bigint;
begin
  -- 1-3. Authentication, active account, fail-closed role allow-list.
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
  if v_role not in ('Owner', 'Manager') then
    raise exception 'Access denied.' using errcode = '42501';
  end if;

  -- 4. Lock the authorization row FOR UPDATE FIRST, then validate that it is
  --    still pending. No product or business-record write has happened yet;
  --    concurrent approvers serialize on this lock, so the second caller
  --    observes the committed 'approved' status and is rejected.
  select a.authorization_id, a.request_type, a.target_ref, a.status,
         a.requested_by, a.request_reason
  into v_auth
  from public.authorization a
  where a.authorization_id = p_authorization_id
  for update;
  if not found then
    raise exception 'Adjustment request not found.' using errcode = 'P0002';
  end if;
  if v_auth.status <> 'pending' then
    raise exception 'This adjustment request has already been decided.' using errcode = '40001';
  end if;
  if v_auth.request_type <> 'inventory adjustment'
     or v_auth.target_ref is null
     or v_auth.target_ref !~ '^count_line:\d{1,18}$' then
    raise exception 'This authorization is not an inventory adjustment.' using errcode = '22023';
  end if;
  if v_auth.request_reason is null or btrim(v_auth.request_reason) = '' then
    raise exception 'This adjustment request has no reason. It cannot be approved.' using errcode = '22023';
  end if;

  -- 5. Resolve the count line and the count's snapshot instant.
  select cl.count_id, cl.product_id, cl.system_quantity, cl.counted_quantity
  into v_line
  from public.count_line cl
  where cl.count_line_id = (substring(v_auth.target_ref from 12))::bigint;
  if not found then
    raise exception 'Count line not found.' using errcode = 'P0002';
  end if;
  v_product_id := v_line.product_id;
  if v_line.system_quantity is null then
    raise exception 'This count line has no system snapshot. It cannot be approved.' using errcode = '22023';
  end if;

  select ic.count_datetime into v_count_datetime
  from public.inventory_count ic
  where ic.count_id = v_line.count_id;

  -- 6. Lock the product row, then compute the corrected D7 values.
  select p.recorded_quantity into v_k
  from public.product p
  where p.product_id = v_product_id
  for update;
  if not found then
    raise exception 'Product not found.' using errcode = 'P0002';
  end if;

  v_s := v_line.system_quantity;
  v_c := v_line.counted_quantity;
  v_p := v_k - v_s;
  v_d := v_c - v_s;
  v_new := v_c + v_p;

  -- 7. Guards: nothing below writes until every check has passed.
  if v_d = 0 then
    raise exception 'This count line has no discrepancy to adjust.' using errcode = '22023';
  end if;
  if v_new < 0 then
    raise exception 'Count is stale or physically impossible — recount required.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.stock_movement sm
    where sm.product_id = v_product_id
      and sm.movement_type = 'adjustment'
      and sm.movement_datetime > v_count_datetime
  ) then
    raise exception 'Another adjustment was applied after this count — recount required.' using errcode = '22023';
  end if;

  -- Informational only: full-history mismatch (recorded vs signed movement
  -- sum). Product 7's historical +10 offset is permanent history; this value
  -- is recorded in the audit trail, never hard-rejected.
  select coalesce(sum(sm.quantity), 0) into v_history_sum
  from public.stock_movement sm
  where sm.product_id = v_product_id;
  v_history_mismatch := v_k::bigint - v_history_sum;

  -- 8. Single transaction: adjustment movement + quantity + authorization +
  --    inventory_adjustment + audit.
  insert into public.stock_movement (
    product_id, sale_id, movement_type, quantity, movement_datetime,
    reason, recorded_by
  ) values (
    v_product_id, null, 'adjustment', v_d,
    pg_catalog.clock_timestamp(),
    v_auth.request_reason, v_actor
  ) returning movement_id into v_movement_id;

  update public.product p
  set recorded_quantity = v_new,
      updated_at = greatest(
        pg_catalog.clock_timestamp(),
        p.updated_at + interval '1 microsecond'
      )
  where p.product_id = v_product_id;

  update public.authorization a
  set status = 'approved',
      decision_datetime = pg_catalog.clock_timestamp(),
      authorizing_account = v_actor
  where a.authorization_id = p_authorization_id;

  insert into public.inventory_adjustment (count_line_id, reason, authorized_by)
  values ((substring(v_auth.target_ref from 12))::bigint, v_auth.request_reason, v_actor)
  returning adjustment_id into v_adjustment_id;

  insert into public.audit_log (
    user_id, action_type, action_ref, actor_context, action_datetime,
    changed_fields, old_values, new_values
  ) values (
    v_actor,
    'Inventory Adjusted',
    'authorization:' || p_authorization_id::text,
    'human',
    pg_catalog.clock_timestamp(),
    array['stock_movement', 'recorded_quantity', 'authorization', 'inventory_adjustment'],
    jsonb_build_object('recorded_quantity', v_k),
    jsonb_build_object(
      'authorization_id', p_authorization_id,
      'count_line_id', (substring(v_auth.target_ref from 12))::bigint,
      'product_id', v_product_id,
      'counted_quantity', v_c,
      'snapshot_quantity', v_s,
      'post_count_net', v_p,
      'adjustment_quantity', v_d,
      'resulting_recorded_quantity', v_new,
      'reason', v_auth.request_reason,
      'movement_id', v_movement_id,
      'inventory_adjustment_id', v_adjustment_id,
      'full_history_mismatch', v_history_mismatch,
      'recorded_by', v_actor
    )
  );

  return jsonb_build_object(
    'authorization_id', p_authorization_id,
    'count_line_id', (substring(v_auth.target_ref from 12))::bigint,
    'product_id', v_product_id,
    'adjustment_quantity', v_d,
    'recorded_quantity', v_new,
    'inventory_adjustment_id', v_adjustment_id,
    'movement_id', v_movement_id
  );
end;
$func$;
