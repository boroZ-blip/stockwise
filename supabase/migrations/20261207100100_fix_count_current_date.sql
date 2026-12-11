-- =============================================================================
-- Stockwise — Corrective migration 2: fix CURRENT_DATE qualification in
-- record_inventory_count (2026-12-07). Additive fix only.
--
-- CAUSE: `pg_catalog.current_date` raises 42P01 ("missing FROM-clause entry
-- for table pg_catalog"). CURRENT_DATE is a SQL keyword, not a catalog
-- function, so it cannot be schema-qualified. record_inventory_count was
-- therefore uncallable: every count failed with 42P01 and rolled back with
-- zero partial writes. This migration re-issues the function byte-identically
-- except the default date expression now uses
-- `(pg_catalog.clock_timestamp())::date`, matching the pre-existing
-- record_received_stock pattern.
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
  v_date date := coalesce(p_count_date, (pg_catalog.clock_timestamp())::date);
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
