-- =============================================================================
-- Stockwise — Phase 3.1 fix: quarantine release idempotency for restock.
--
-- `release_quarantine` keyed its replay check on `return_line.release_movement_id`.
-- A restock release writes no stock movement (on-hand does not change), so that
-- column stayed NULL and a replay with the same client reference released the
-- line a second time, driving quarantined_quantity negative (22023 from the
-- guard) instead of returning the original result.
--
-- Fix: record the release client reference on the return line and use it for
-- the replay check. A different reference on an already-released line is
-- refused with 40001. No other behaviour changes.
-- =============================================================================

alter table public.return_line
  add column if not exists release_client_reference text;

comment on column public.return_line.release_client_reference is
  'Phase 3.1: client reference of the release that closed this line. Used for idempotent replay, including restock releases that write no movement.';

create or replace function public.release_quarantine(
  p_return_line_id bigint, p_disposition text, p_client_reference text
)
returns jsonb
language plpgsql security definer
set search_path to 'pg_catalog'
as $function$
declare
  v_actor uuid := auth.uid();
  v_line record;
  v_before integer;
  v_movement_id bigint;
begin
  if v_actor is null or not public.is_active_account() then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if (select public.current_app_role()) not in ('Owner', 'Manager') then
    raise exception 'Access denied.' using errcode = '42501';
  end if;
  if p_disposition not in ('restock', 'writeoff') then
    raise exception 'Disposition must be restock or writeoff.' using errcode = '22023';
  end if;
  if p_client_reference is null or btrim(p_client_reference) = '' then
    raise exception 'A reference is required.' using errcode = '22023';
  end if;

  select rl.return_line_id, rl.product_id, rl.quantity, rl.disposition,
         rl.released_at, rl.release_movement_id, rl.release_client_reference
    into v_line
  from public.return_line rl
  where rl.return_line_id = p_return_line_id
  for update;
  if not found then
    raise exception 'Return line not found.' using errcode = 'P0002';
  end if;
  if v_line.disposition <> 'quarantine' then
    raise exception 'Only quarantined units can be released.' using errcode = '22023';
  end if;

  -- Idempotent replay: the same reference returns the original result.
  if v_line.released_at is not null then
    if v_line.release_client_reference = p_client_reference then
      return jsonb_build_object(
        'return_line_id', p_return_line_id,
        'disposition', p_disposition,
        'movement_id', v_line.release_movement_id,
        'idempotent_replay', true
      );
    end if;
    raise exception 'This return line was already released.' using errcode = '40001';
  end if;

  select p.recorded_quantity into v_before
  from public.product p where p.product_id = v_line.product_id for update;

  if p_disposition = 'restock' then
    update public.product p
    set quarantined_quantity = quarantined_quantity - v_line.quantity,
        updated_at = greatest(pg_catalog.clock_timestamp(),
          p.updated_at + interval '1 microsecond')
    where p.product_id = v_line.product_id;
    -- No stock movement: on-hand total does not change; units move from
    -- the quarantined bucket to sellable within recorded_quantity.
  else
    insert into public.stock_movement (
      product_id, movement_type, quantity, movement_datetime,
      recorded_by, client_reference
    ) values (
      v_line.product_id, 'quarantine_writeoff', -v_line.quantity,
      pg_catalog.clock_timestamp(), v_actor, p_client_reference
    ) returning movement_id into v_movement_id;
    update public.product p
    set recorded_quantity = v_before - v_line.quantity,
        quarantined_quantity = quarantined_quantity - v_line.quantity,
        updated_at = greatest(pg_catalog.clock_timestamp(),
          p.updated_at + interval '1 microsecond')
    where p.product_id = v_line.product_id;
  end if;

  update public.return_line rl
  set released_at = pg_catalog.clock_timestamp(), released_by = v_actor,
      release_movement_id = v_movement_id,
      release_client_reference = p_client_reference
  where rl.return_line_id = p_return_line_id;

  insert into public.audit_log (
    user_id, action_type, action_ref, actor_context, action_datetime,
    changed_fields, old_values, new_values
  ) values (
    v_actor,
    case when p_disposition = 'restock' then 'Quarantine Released'
         else 'Quarantine Written Off' end,
    'return_line:' || p_return_line_id::text,
    'human', pg_catalog.clock_timestamp(),
    array['return_line', 'recorded_quantity', 'quarantined_quantity'],
    jsonb_build_object('quarantined_quantity', v_line.quantity),
    jsonb_build_object(
      'return_line_id', p_return_line_id, 'product_id', v_line.product_id,
      'quantity', v_line.quantity, 'disposition', p_disposition,
      'movement_id', v_movement_id, 'recorded_by', v_actor
    )
  );

  return jsonb_build_object(
    'return_line_id', p_return_line_id, 'disposition', p_disposition,
    'movement_id', v_movement_id, 'idempotent_replay', false
  );
end;
$function$;
