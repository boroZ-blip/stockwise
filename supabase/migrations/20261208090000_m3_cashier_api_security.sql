-- =============================================================================
-- Stockwise — Phase 1 (M-3): Cashier direct-API security for movement/count
-- reads.
--
-- Replaces the broad `is_active_account()` SELECT surface on
-- `stock_movement`, `inventory_count`, and `count_line` — which let Cashier
-- accounts read general inventory movement and count history directly via
-- PostgREST — with three role-gated SECURITY DEFINER read RPCs mirroring the
-- established `list_products()` / `get_product()` pattern (M2 Phase C).
--
-- ADDITIVE except the explicit revokes/policy drops at the end, which are the
-- point of this migration. No table, column, or existing function changes.
-- Existing SECURITY DEFINER writers (`create_sale`,
-- `record_received_stock`, `record_non_sale_stock_movement`,
-- `record_inventory_count`, `request_adjustment`, `approve_adjustment`,
-- `list_adjustment_requests`) run as the migration owner and are unaffected
-- by the table-grant revokes below; their internal reads are regression-tested
-- through the live application workflows.
--
-- Authorization (identical for all three RPCs):
--   Owner, Manager, Inventory Staff -> read permitted (42501 otherwise).
--   Cashier                         -> 42501 (no general movement/count reads;
--                                    own sales/receipts remain via
--                                    `can_read_sale` and are untouched).
--   Anonymous / deactivated         -> 42501.
--
-- Projections: only the columns the application already selects today.
-- `supplier`, `purchase_cost`, and `reference_number` on `stock_movement`
-- continue to be withheld from the movement read surface (M3 U-5).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- list_stock_movements(p_limit, p_product_id)
--
-- Newest-first movement history. `p_product_id = NULL` returns the global
-- history; a non-NULL value scopes to one product.
-- -----------------------------------------------------------------------------
create or replace function public.list_stock_movements(
  p_limit integer default 100,
  p_product_id bigint default null
)
returns json
language plpgsql
stable
security definer
set search_path = pg_catalog
as $func$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_limit integer := greatest(1, least(coalesce(p_limit, 100), 500));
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

  select coalesce(jsonb_agg(row_to_json(rows) order by rows.movement_datetime desc, rows.movement_id desc), '[]'::jsonb)
  into v_rows
  from (
    select sm.movement_id, sm.product_id, sm.movement_type, sm.quantity,
           sm.movement_datetime, sm.recorded_by, sm.reason
    from public.stock_movement sm
    where p_product_id is null or sm.product_id = p_product_id
    order by sm.movement_datetime desc, sm.movement_id desc
    limit v_limit
  ) rows;

  return to_json(v_rows);
end;
$func$;

comment on function public.list_stock_movements(integer, bigint) is
  'Phase 1 (M-3): role-gated movement history read (Owner/Manager/Inventory Staff). Cashier 42501 — own sales/receipts remain via can_read_sale.';

-- -----------------------------------------------------------------------------
-- list_inventory_counts(p_limit)
--
-- Newest-first count sessions with their line counts.
-- -----------------------------------------------------------------------------
create or replace function public.list_inventory_counts(
  p_limit integer default 20
)
returns json
language plpgsql
stable
security definer
set search_path = pg_catalog
as $func$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_limit integer := greatest(1, least(coalesce(p_limit, 20), 100));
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

  select coalesce(jsonb_agg(row_to_json(rows) order by rows.count_datetime desc, rows.count_id desc), '[]'::jsonb)
  into v_rows
  from (
    select ic.count_id, ic.count_date, ic.count_datetime, ic.recorded_by,
           (select count(*)::bigint from public.count_line cl where cl.count_id = ic.count_id) as line_count
    from public.inventory_count ic
    order by ic.count_datetime desc, ic.count_id desc
    limit v_limit
  ) rows;

  return to_json(v_rows);
end;
$func$;

comment on function public.list_inventory_counts(integer) is
  'Phase 1 (M-3): role-gated count session list (Owner/Manager/Inventory Staff). Cashier 42501.';

-- -----------------------------------------------------------------------------
-- get_inventory_count(p_count_id)
--
-- One count session with all its discrepancy lines. Returns NULL (JSON null)
-- when no such count exists; denies Cashier/anonymous with 42501.
-- -----------------------------------------------------------------------------
create or replace function public.get_inventory_count(
  p_count_id bigint
)
returns json
language plpgsql
stable
security definer
set search_path = pg_catalog
as $func$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_count_id bigint;
  v_count_date date;
  v_count_datetime timestamptz;
  v_recorded_by uuid;
  v_lines json;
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

  select ic.count_id, ic.count_date, ic.count_datetime, ic.recorded_by
  into v_count_id, v_count_date, v_count_datetime, v_recorded_by
  from public.inventory_count ic
  where ic.count_id = p_count_id;

  if not found then
    return null;
  end if;

  select coalesce(jsonb_agg(row_to_json(rows) order by rows.count_line_id), '[]'::jsonb)
  into v_lines
  from (
    select cl.count_line_id, cl.product_id, cl.system_quantity,
           cl.counted_quantity, cl.difference
    from public.count_line cl
    where cl.count_id = v_count_id
    order by cl.count_line_id
  ) rows;

  return jsonb_build_object(
    'count_id', v_count_id,
    'count_date', v_count_date,
    'count_datetime', v_count_datetime,
    'recorded_by', v_recorded_by,
    'lines', to_json(v_lines)
  );
end;
$func$;

comment on function public.get_inventory_count(bigint) is
  'Phase 1 (M-3): role-gated count detail read (Owner/Manager/Inventory Staff). Cashier 42501; unknown count returns JSON null.';

-- -----------------------------------------------------------------------------
-- Least-privilege grants (established pattern).
-- -----------------------------------------------------------------------------
revoke all on function public.list_stock_movements(integer, bigint) from public;
revoke all on function public.list_inventory_counts(integer) from public;
revoke all on function public.get_inventory_count(bigint) from public;

grant execute on function public.list_stock_movements(integer, bigint) to authenticated;
grant execute on function public.list_inventory_counts(integer) to authenticated;
grant execute on function public.get_inventory_count(bigint) to authenticated;

-- -----------------------------------------------------------------------------
-- Revoke direct table SELECT; the three read RPCs above are the only client
-- read path. RLS policies go with the grant (the grant is the gate).
-- -----------------------------------------------------------------------------
revoke select on public.stock_movement from authenticated, anon;
revoke select on public.inventory_count from authenticated, anon;
revoke select on public.count_line from authenticated, anon;

drop policy if exists stock_movement_select_active_account on public.stock_movement;
drop policy if exists inventory_count_select_active_account on public.inventory_count;
drop policy if exists count_line_select_active_account on public.count_line;
