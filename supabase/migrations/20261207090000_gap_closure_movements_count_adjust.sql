-- =============================================================================
-- Stockwise — Focused Completion Phase: damaged/missing movements, inventory
-- counts, and adjustment authorization (corrected D7).
--
-- This migration is ADDITIVE only:
--   * three new nullable columns on existing tables (one NOT NULL column with
--     a default, see below), one FK/unique index each where required;
--   * four new SECURITY DEFINER functions + one read RPC;
--   * EXECUTE / SELECT grants matching the established pattern.
-- No table, column, policy, trigger, or existing function behavior changes.
-- No data migration: existing rows keep their values; the two
-- inventory_count-adjacent tables are currently empty, so the new defaults
-- backfill zero rows. No `db reset` is used or required.
--
-- Precise schema delta (reviewed 2026-12-07):
--   inventory_count.count_datetime  timestamptz NOT NULL DEFAULT clock_timestamp()
--       Snapshot instant for the intervening-adjustment guard. NOT NULL with
--       a default (never nullable): the column is always written by
--       record_inventory_count; the default exists so any direct INSERT
--       (trusted contexts) still stamps the row. Not used for flow
--       classification (see approve_adjustment).
--   inventory_count.client_reference text NULL + partial unique index
--       Idempotency key parity with sale/receiving. NULL keys never collide.
--   authorization.requested_by  uuid NULL REFERENCES user_account(user_id)
--       Requester attribution (BR-13). Nullable => rollback-safe.
--   authorization.request_reason text NULL (<= 500 chars, CHECK)
--       Additive carry column: the FR-042 reason entered at request time so
--       the approval transaction can write the adjustment movement and
--       inventory_adjustment with the same reason. `authorization` has no
--       reason column in ERD V1.1 (M2 audit_log extension precedent).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- D7-COUNT-COLUMNS: snapshot instant + idempotency key on inventory_count.
-- ---------------------------------------------------------------------------
alter table public.inventory_count
  add column if not exists count_datetime timestamptz not null default clock_timestamp();

comment on column public.inventory_count.count_datetime is
  'Corrected D7: real-time snapshot instant (clock_timestamp(), matching create_sale). Used ONLY for the intervening-adjustment guard in approve_adjustment (adjustment movements are clock-stamped; received movements are midnight-stamped and cannot be time-ordered). NOT NULL with default; never nullable.';

alter table public.inventory_count
  add column if not exists client_reference text;

comment on column public.inventory_count.client_reference is
  'Corrected D7: client-generated UUID per count attempt. The partial unique index below enforces one count per key.';

create unique index if not exists inventory_count_client_reference_unique
  on public.inventory_count (client_reference)
  where client_reference is not null;

comment on index public.inventory_count_client_reference_unique is
  'NULL keys (all rows predating this migration) never collide.';

-- ---------------------------------------------------------------------------
-- D4-REQUESTER: requester attribution + reason carry on authorization.
-- ---------------------------------------------------------------------------
alter table public.authorization
  add column if not exists requested_by uuid
    references public.user_account (user_id) on delete restrict on update restrict;

comment on column public.authorization.requested_by is
  'D4: requester attribution for BR-13. Nullable; rows predating this migration stay NULL.';

alter table public.authorization
  add column if not exists request_reason text;

comment on column public.authorization.request_reason is
  'Additive carry column: FR-042 reason entered at request time so approve_adjustment writes the adjustment movement and inventory_adjustment with the same reason. NULL until requested.';

alter table public.authorization
  add constraint authorization_request_reason_length
    check (request_reason is null or (char_length(btrim(request_reason)) > 0 and char_length(request_reason) <= 500));

create index if not exists authorization_requested_by_idx
  on public.authorization (requested_by);

-- =============================================================================
-- record_non_sale_stock_movement(p_product_id, p_movement_type, p_quantity,
--   p_reason, p_client_reference)
--
-- Atomic damaged/missing movement + qty decrement + audit, copying the
-- record_received_stock contract:
--   * Gate = stock.record (Owner, Manager, Inventory Staff; FR-013/FR-043).
--     Cashier is denied (42501).
--   * p_quantity is the absolute magnitude (positive). The movement stores
--     the signed delta (-p_quantity), mirroring sale-side storage so
--     `quantity` always carries a delta (POS2-U1 / M3 U-1 for sale/received).
--   * D8: the movement must not exceed the locked recorded quantity
--     (physical stock cannot go negative) -> 22023.
--   * D2: reason is optional (stored trimmed, visible in history).
--   * Idempotency: same key + identical payload (product, type, quantity,
--     reason) returns the original movement with idempotent_replay; same key
--     + different payload raises 40001 with zero writes. Field-by-field
--     compare (not a fingerprint string).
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
      updated_at = pg_catalog.greatest(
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

-- =============================================================================
-- record_inventory_count(p_count_date, p_lines, p_client_reference)
--
-- Atomic count session (corrected D7 §10.4):
--   * Gate = stock.count (Owner, Manager, Inventory Staff).
--   * p_lines: JSONB array of {"product_id": <int>, "counted_quantity": <int>}
--     with counted_quantity >= 0. Duplicate product entries are rejected
--     (D9; no DB uniqueness on (count_id, product_id) per ERD [uncertain]).
--   * Product rows are locked FOR UPDATE in ascending product_id order
--     (deadlock-safe); the snapshot system_quantity is read under the lock
--     (never client-supplied); count_datetime = clock_timestamp() is written
--     in the same transaction.
--   * Idempotency: same key + identical (count_date, canonical lines sorted
--     by product_id) returns the original count with idempotent_replay; same
--     key + different payload raises 40001 with zero writes.
-- =============================================================================
create or replace function public.record_inventory_count(
  p_count_date date,
  p_lines jsonb,
  p_client_reference text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $func$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_client_reference text := nullif(btrim(p_client_reference), '');
  v_date date := coalesce(p_count_date, pg_catalog.current_date);
  v_count int;
  i int;
  j int;
  v_id bigint;
  v_counted integer;
  v_agg_ids bigint[] := '{}';
  v_agg_counted integer[] := '{}';
  v_locked_qty integer;
  v_count_id bigint;
  v_existing_count_id bigint;
  v_existing_date date;
  v_inserted boolean;
  v_attempt int;
  v_line_count bigint;
  v_match_count bigint;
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

  -- 4. Scalar + line validation (DB is authoritative).
  if v_client_reference is null then
    raise exception 'A count reference is required.' using errcode = '22023';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'At least one count line is required.' using errcode = '22023';
  end if;

  v_count := jsonb_array_length(p_lines);
  for i in 0 .. v_count - 1 loop
    if jsonb_typeof(p_lines -> i) <> 'object' then
      raise exception 'Each count line must be an object.' using errcode = '22023';
    end if;
    if (p_lines -> i ->> 'product_id') !~ '^\d{1,18}$'
       or (p_lines -> i ->> 'counted_quantity') !~ '^\d{1,9}$' then
      raise exception 'Each count line requires a product and a counted quantity of 0 or more.' using errcode = '22023';
    end if;
    v_id := (p_lines -> i ->> 'product_id')::bigint;
    v_counted := (p_lines -> i ->> 'counted_quantity')::integer;
    if v_counted < 0 then
      raise exception 'Counted quantity must be 0 or more.' using errcode = '22023';
    end if;
    if v_id = any (v_agg_ids) then
      raise exception 'Duplicate products in a count are not allowed.' using errcode = '22023';
    end if;
    v_agg_ids := array_append(v_agg_ids, v_id);
    v_agg_counted := array_append(v_agg_counted, v_counted);
  end loop;

  -- 5. Canonical line order for locking and fingerprint comparison.
  select array_agg(a.id order by a.id), array_agg(a.counted order by a.id)
  into v_agg_ids, v_agg_counted
  from unnest(v_agg_ids, v_agg_counted) as a(id, counted);

  -- 6. Idempotent-retry fast path: same key + identical (count_date,
  --    canonical lines) returns the original count; different payload 40001.
  select ic.count_id, ic.count_date into v_existing_count_id, v_existing_date
  from public.inventory_count ic
  where ic.client_reference = v_client_reference;
  if v_existing_count_id is not null then
    if v_existing_date <> v_date then
      raise exception 'This count reference was already used with different details.' using errcode = '40001';
    end if;
    select count(*) into v_line_count
    from public.count_line cl
    where cl.count_id = v_existing_count_id;
    if v_line_count <> v_count then
      raise exception 'This count reference was already used with different details.' using errcode = '40001';
    end if;
    select count(*) into v_match_count
    from unnest(v_agg_ids, v_agg_counted) as a(id, counted)
    join public.count_line cl
      on cl.count_id = v_existing_count_id
     and cl.product_id = a.id
     and cl.counted_quantity = a.counted;
    if v_match_count <> v_count then
      raise exception 'This count reference was already used with different details.' using errcode = '40001';
    end if;
    return jsonb_build_object(
      'count_id', v_existing_count_id,
      'idempotent_replay', true
    );
  end if;

  -- 7. Lock each product row in ascending order and snapshot under the lock.
  for j in 1 .. v_count loop
    select p.recorded_quantity into v_locked_qty
    from public.product p
    where p.product_id = v_agg_ids[j]
    for update;
    if not found then
      raise exception 'Product not found.' using errcode = 'P0002';
    end if;
  end loop;

  -- 8. Insert the count inside a savepoint (concurrent same-key race).
  v_inserted := false;
  for v_attempt in 1 .. 2 loop
    begin
      insert into public.inventory_count (
        count_date, count_datetime, recorded_by, client_reference
      ) values (
        v_date, pg_catalog.clock_timestamp(), v_actor, v_client_reference
      ) returning count_id into v_count_id;
      v_inserted := true;
      exit;
    exception
      when unique_violation then
        null;
    end;
  end loop;

  if not v_inserted then
    -- M-1: a concurrent same-key winner committed. Re-run the SAME canonical
    -- compare (count date + sorted product/count line set) as the fast path.
    select ic.count_id, ic.count_date into v_existing_count_id, v_existing_date
    from public.inventory_count ic
    where ic.client_reference = v_client_reference;
    if v_existing_count_id is null then
      raise exception 'This count could not be recorded. Try again.' using errcode = '40001';
    end if;
    if v_existing_date <> v_date then
      raise exception 'This count reference was already used with different details.' using errcode = '40001';
    end if;
    select count(*) into v_line_count
    from public.count_line cl
    where cl.count_id = v_existing_count_id;
    if v_line_count <> v_count then
      raise exception 'This count reference was already used with different details.' using errcode = '40001';
    end if;
    select count(*) into v_match_count
    from unnest(v_agg_ids, v_agg_counted) as a(id, counted)
    join public.count_line cl
      on cl.count_id = v_existing_count_id
     and cl.product_id = a.id
     and cl.counted_quantity = a.counted;
    if v_match_count <> v_count then
      raise exception 'This count reference was already used with different details.' using errcode = '40001';
    end if;
    return jsonb_build_object(
      'count_id', v_existing_count_id,
      'idempotent_replay', true
    );
  end if;

  -- 9. Insert count lines with system quantities re-read under the locks.
  --    The rows are already locked by this transaction, so the snapshot is
  --    exact with respect to every concurrent stock writer.
  for j in 1 .. v_count loop
    select p.recorded_quantity into v_locked_qty
    from public.product p
    where p.product_id = v_agg_ids[j];
    insert into public.count_line (count_id, product_id, system_quantity, counted_quantity)
    values (v_count_id, v_agg_ids[j], v_locked_qty, v_agg_counted[j]);
  end loop;

  -- 10. Audit row in the same transaction.
  insert into public.audit_log (
    user_id, action_type, action_ref, actor_context, action_datetime,
    changed_fields, old_values, new_values
  ) values (
    v_actor,
    'Inventory Count Recorded',
    'count:' || v_count_id::text,
    'human',
    pg_catalog.clock_timestamp(),
    array['inventory_count', 'count_line'],
    '{}'::jsonb,
    jsonb_build_object(
      'count_id', v_count_id,
      'count_date', v_date,
      'line_count', v_count,
      'lines', (
        select coalesce(jsonb_agg(
          jsonb_build_object('product_id', cl.product_id, 'system_quantity', cl.system_quantity, 'counted_quantity', cl.counted_quantity)
          order by cl.product_id
        ), '[]'::jsonb)
        from public.count_line cl
        where cl.count_id = v_count_id
      ),
      'recorded_by', v_actor
    )
  );

  return jsonb_build_object(
    'count_id', v_count_id,
    'idempotent_replay', false
  );
end;
$func$;

-- =============================================================================
-- request_adjustment(p_count_line_id, p_reason)
--
-- Inserts a pending authorization for one count line (FR-018, FR-038,
-- FR-042). Gate = stock.count (Owner, Manager, Inventory Staff).
-- Duplicate pending requests for the same count line raise 40001.
-- authorizing_account is written as the requesting actor at request time
-- (NOT NULL constraint); approve_adjustment re-stamps it to the approver.
-- =============================================================================
create or replace function public.request_adjustment(
  p_count_line_id bigint,
  p_reason text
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
  v_authorization_id bigint;
  v_line_count_id bigint;
  v_line_product_id bigint;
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

  -- 4. Validation: FR-042 reason is mandatory; the count line must exist.
  if p_count_line_id is null then
    raise exception 'A count line is required.' using errcode = '22023';
  end if;
  if v_reason is null then
    raise exception 'A reason is required for an inventory adjustment.' using errcode = '22023';
  end if;
  if char_length(v_reason) > 500 then
    raise exception 'Reason must be 500 characters or fewer.' using errcode = '22023';
  end if;

  -- M-2: lock the target count line FOR UPDATE. This serializes concurrent
  -- requests for the same line (second caller blocks until the first
  -- commits, then sees its pending row) and establishes that the line is
  -- within the caller's readable scope (any active account may read
  -- counts under count_line_select_active_account; the role gate above
  -- confines this write path to Owner/Manager/Inventory Staff). The lock is
  -- held to the end of the same transaction as the authorization + audit
  -- inserts, so the pending check and the insert are atomic together.
  select cl.count_id, cl.product_id into v_line_count_id, v_line_product_id
  from public.count_line cl
  where cl.count_line_id = p_count_line_id
  for update;
  if not found then
    raise exception 'Count line not found.' using errcode = 'P0002';
  end if;

  -- 5. Duplicate-pending guard (same count line), run under the lock above.
  if exists (
    select 1 from public.authorization a
    where a.request_type = 'inventory adjustment'
      and a.target_ref = 'count_line:' || p_count_line_id::text
      and a.status = 'pending'
  ) then
    raise exception 'An adjustment for this count line is already pending.' using errcode = '40001';
  end if;

  -- 6. Insert the pending authorization + audit row in one transaction.
  insert into public.authorization (
    authorizing_account, request_type, target_ref,
    request_datetime, status, requested_by, request_reason
  ) values (
    v_actor, 'inventory adjustment', 'count_line:' || p_count_line_id::text,
    pg_catalog.clock_timestamp(), 'pending', v_actor, v_reason
  ) returning authorization_id into v_authorization_id;

  insert into public.audit_log (
    user_id, action_type, action_ref, actor_context, action_datetime,
    changed_fields, old_values, new_values
  ) values (
    v_actor,
    'Adjustment Requested',
    'authorization:' || v_authorization_id::text,
    'human',
    pg_catalog.clock_timestamp(),
    array['authorization'],
    '{}'::jsonb,
    jsonb_build_object(
      'authorization_id', v_authorization_id,
      'count_line_id', p_count_line_id,
      'reason', v_reason,
      'requested_by', v_actor
    )
  );

  return jsonb_build_object(
    'authorization_id', v_authorization_id,
    'count_line_id', p_count_line_id,
    'status', 'pending'
  );
end;
$func$;

-- =============================================================================
-- approve_adjustment(p_authorization_id)
--
-- Owner/Manager-only atomic apply using the CORRECTED D7 algorithm:
--   S = count_line.system_quantity (snapshot at count)
--   C = count_line.counted_quantity (physical)
--   K = product.recorded_quantity re-read under lock at approval
--   P = K - S   (net post-count movements, derived from QUANTITIES)
--   D = C - S   (physical discrepancy = adjustment movement quantity)
--   new_recorded = C + P = K + D
--
-- Ordering guarantee: the authorization row is locked FOR UPDATE FIRST and
-- its pending status validated before any product or business-record write.
-- Every stock writer serializes on the product-row lock, and this function
-- locks the product row before computing K, so the sequence
-- snapshot -> post-count movements -> approval is totally ordered and K
-- already includes every movement committed before the lock.
--
-- Guards (all raise before any write; the single transaction rolls back):
--   * new_recorded < 0 -> 22023 recount required (phantom/stale count)
--   * an `adjustment` movement for this product with movement_datetime
--     strictly after inventory_count.count_datetime -> 22023 (another
--     adjustment was applied after this count; recount required). Only
--     adjustment movements are time-compared, because only they are
--     clock-stamped; received movements are midnight-stamped.
--   * D = 0 -> 22023 (no discrepancy to adjust)
--   * authorization not pending -> 40001 (already decided)
-- =============================================================================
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
      updated_at = pg_catalog.greatest(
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

-- =============================================================================
-- list_adjustment_requests()
--
-- Read RPC for the I08 adjustment screen. SECURITY DEFINER so Inventory
-- Staff can see their own requests even though `authorization` /
-- `inventory_adjustment` RLS reads are Owner/Manager-only:
--   * Owner/Manager: every request.
--   * Inventory Staff: only rows they requested (requested_by = actor).
--   * Anyone else: 42501.
-- Returns a JSON array ordered newest-first.
-- =============================================================================
create or replace function public.list_adjustment_requests()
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
  if v_role not in ('Owner', 'Manager', 'Inventory Staff') then
    raise exception 'Access denied.' using errcode = '42501';
  end if;

  select coalesce(
    json_agg(
      json_build_object(
        'authorization_id', r.authorization_id,
        'count_line_id', r.count_line_id,
        'count_id', r.count_id,
        'count_date', r.count_date,
        'count_datetime', r.count_datetime,
        'product_id', r.product_id,
        'product_name', r.product_name,
        'product_variant', r.product_variant,
        'system_quantity', r.system_quantity,
        'counted_quantity', r.counted_quantity,
        'difference', r.difference,
        'reason', r.reason,
        'status', r.status,
        'request_datetime', r.request_datetime,
        'decision_datetime', r.decision_datetime,
        'requested_by', r.requested_by,
        'authorizing_account', r.authorizing_account
      )
      order by r.request_datetime desc, r.authorization_id desc
    ), '[]'::json)
  into v_rows
  from (
    select
      a.authorization_id,
      cl.count_line_id,
      ic.count_id,
      ic.count_date,
      ic.count_datetime,
      p.product_id,
      p.product_name,
      p.variant as product_variant,
      cl.system_quantity,
      cl.counted_quantity,
      cl.difference,
      a.request_reason as reason,
      a.status,
      a.request_datetime,
      a.decision_datetime,
      a.requested_by,
      a.authorizing_account
    from public.authorization a
    join public.count_line cl
      on cl.count_line_id = (substring(a.target_ref from 12))::bigint
    join public.inventory_count ic on ic.count_id = cl.count_id
    join public.product p on p.product_id = cl.product_id
    where a.request_type = 'inventory adjustment'
      and a.target_ref ~ '^count_line:\d{1,18}$'
      and (v_role in ('Owner', 'Manager') or a.requested_by = v_actor)
  ) r;

  return v_rows;
end
$func$;

-- ---------------------------------------------------------------------------
-- Step: EXECUTE only for authenticated. anon receives nothing. Product-table
-- privileges stay revoked (M2 Phase C is not touched).
-- ---------------------------------------------------------------------------
revoke all on function public.record_non_sale_stock_movement(bigint, text, integer, text, text) from public;
revoke all on function public.record_inventory_count(date, jsonb, text) from public;
revoke all on function public.request_adjustment(bigint, text) from public;
revoke all on function public.approve_adjustment(bigint) from public;
revoke all on function public.list_adjustment_requests() from public;

grant execute on function public.record_non_sale_stock_movement(bigint, text, integer, text, text) to authenticated;
grant execute on function public.record_inventory_count(date, jsonb, text) to authenticated;
grant execute on function public.request_adjustment(bigint, text) to authenticated;
grant execute on function public.approve_adjustment(bigint) to authenticated;
grant execute on function public.list_adjustment_requests() to authenticated;
