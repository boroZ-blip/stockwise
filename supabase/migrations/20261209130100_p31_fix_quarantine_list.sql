-- =============================================================================
-- Stockwise — Phase 3.1 fix: list_quarantined_lines() referenced a column that
-- does not exist (return_line.recorded_at). The return time lives on
-- return_refund.recorded_at. Behaviour is otherwise unchanged.
-- =============================================================================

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
           p.product_name, p.variant as p_variant,
           p.recorded_quantity, p.quarantined_quantity,
           rl.quantity, rl.sale_line_item_id,
           rr.sale_id, rr.recorded_by, rr.recorded_at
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
