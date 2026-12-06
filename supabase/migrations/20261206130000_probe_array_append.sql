-- =============================================================================
-- PROBE (diagnostic only): reproduce the 22P02 'malformed array literal'
-- failure from update_product to identify which statement faults on the live
-- database. Do not remove until the root cause is known.
-- =============================================================================

create or replace function public.probe_array_append()
returns text[]
language plpgsql
stable
security definer
set search_path = pg_catalog
as $func$
declare
  v text[] := '{}';
begin
  v := v || 'probe_field';
  return v;
end
$func$;

create or replace function public.probe_audit_insert(p_user uuid)
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $func$
declare
  v_changed text[] := '{}';
begin
  v_changed := v_changed || 'probe_field';
  insert into public.audit_log (
    user_id, action_type, action_ref, actor_context, action_datetime,
    changed_fields, old_values, new_values
  ) values (
    p_user, 'Probe Array Test', 'probe:array-append',
    'human', pg_catalog.clock_timestamp(),
    v_changed, '{}'::jsonb, '{}'::jsonb
  );
  -- Roll back the probe insert so the audit log stays clean.
  raise exception 'probe-rollback' using errcode = 'P0001';
exception when others then
  if sqlerrm = 'probe-rollback' then
    return 'insert-ok (rolled back)';
  end if;
  return 'insert-failed: ' || sqlerrm;
end
$func$;
