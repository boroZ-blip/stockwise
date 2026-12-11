-- =============================================================================
-- Stockwise — Wave 6 (6B-5): movement history window and keyset paging.
--
-- PREPARED, NOT APPLIED. Wave 6 may not push a migration. This file exists so
-- the change can be reviewed and applied deliberately, and so the app-side
-- switch is mechanical.
--
-- Why it is needed:
--   `list_stock_movements(p_limit, p_product_id)` has no date window and no
--   cursor, and clamps to 500 rows. Once the store passes 500 movements the
--   oldest rows cannot be reached from the application at all, so FR-080 is a
--   page rather than a reviewable history.
--
-- What it changes:
--   ONE read function. No table, column, index, policy or grant widening.
--   No row of business data is read, written or moved.
--
-- What it does NOT change:
--   - the role gate (Owner, Manager, Inventory Staff; Cashier 42501);
--   - the projection (supplier, purchase_cost and reference_number stay
--     withheld — M3 U-5);
--   - the ordering (movement_datetime desc, movement_id desc);
--   - the 500-row clamp;
--   - `quantity`, which is returned exactly as stored, with no sign applied.
--
-- Signature handling: adding defaulted parameters creates a new function, so the
-- old two-argument signature is dropped first. Leaving both would make a
-- two-argument call ambiguous.
-- =============================================================================

drop function if exists public.list_stock_movements(integer, bigint);

create or replace function public.list_stock_movements(
  p_limit integer default 100,
  p_product_id bigint default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_before_datetime timestamptz default null,
  p_before_movement_id bigint default null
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
  -- A half cursor would silently drop every remaining row, so reject it.
  if p_before_datetime is not null and p_before_movement_id is null then
    raise exception 'A complete cursor is required.' using errcode = '22023';
  end if;

  select coalesce(jsonb_agg(row_to_json(rows) order by rows.movement_datetime desc, rows.movement_id desc), '[]'::jsonb)
  into v_rows
  from (
    select sm.movement_id, sm.product_id, sm.movement_type, sm.quantity,
           sm.movement_datetime, sm.recorded_by, sm.reason
    from public.stock_movement sm
    where (p_product_id is null or sm.product_id = p_product_id)
      and (p_from is null or sm.movement_datetime >= p_from)
      and (p_to is null or sm.movement_datetime <= p_to)
      and (
        p_before_datetime is null
        or (sm.movement_datetime, sm.movement_id) < (p_before_datetime, p_before_movement_id)
      )
    order by sm.movement_datetime desc, sm.movement_id desc
    limit v_limit
  ) rows;

  return to_json(v_rows);
end;
$func$;

comment on function public.list_stock_movements(integer, bigint, timestamptz, timestamptz, timestamptz, bigint) is
  'Wave 6 (6B-5): role-gated movement history (Owner/Manager/Inventory Staff). Cashier 42501. Adds an inclusive business-date window and a keyset cursor on (movement_datetime, movement_id). Projection, ordering and the 500-row clamp are unchanged.';

revoke all on function public.list_stock_movements(integer, bigint, timestamptz, timestamptz, timestamptz, bigint) from public;
grant execute on function public.list_stock_movements(integer, bigint, timestamptz, timestamptz, timestamptz, bigint) to authenticated;
