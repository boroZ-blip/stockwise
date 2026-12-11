-- ============================================================================
-- Stockwise — Phase 2, D2-1: Owner–Manager capability split
--
-- Requirements: RDR V1.1 FR-010, FR-011, FR-086, BR-06 (see
-- implementation-planning/phase-2/RDR_V1_1_D2_1_OWNER_MANAGER_SPLIT.md).
-- Decision D2-1 (project owner): the Owner keeps every capability; the Manager
-- keeps full day-to-day operational capability and loses, permanently:
--   * product cost (read and write),
--   * profit margins / business-wide profitability analytics,
--   * user and role administration,
--   * audit-trail and authorization-record access.
--
-- What is NOT changed:
--   * Manager sales visibility (all sales, receipts, daily summaries, reports),
--   * Manager product / supplier / inventory / receiving / count / adjustment rights,
--   * Inventory Staff and Cashier permissions,
--   * BR-06 operational approvals (Owner *or* Manager).
--
-- Every rule below is enforced at the database boundary. The application-layer
-- gates (src/lib/auth/roles.ts) mirror it for presentation only.
--
-- This migration adds and narrows; it never widens a grant, and it touches no
-- row of business data.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Owner predicate.
--
-- SECURITY DEFINER so RLS policies can call it without needing a read of
-- user_account, exactly like is_owner_or_manager().
-- ---------------------------------------------------------------------------
create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(public.current_app_role() = 'Owner', false)
$$;

revoke all on function public.is_owner() from public;
grant execute on function public.is_owner() to authenticated;

comment on function public.is_owner() is
  'D2-1: true only for an Owner account. Gates cost/margin reads, account administration and audit/authorization records.';

-- ---------------------------------------------------------------------------
-- 2. Read projections: `cost` is Owner-only.
--
-- RDR V1.1 BR-06 clause 2. The Manager keeps `supplier` (supplier management is
-- operational under FR-011) and keeps every other field, including the selling
-- price, quantity and low-stock badge. The restriction is a projection: the
-- value never leaves the database for a non-Owner caller.
-- ---------------------------------------------------------------------------
create or replace function public.list_products()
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

  select coalesce(
    json_agg(
      json_build_object(
        'product_id', p.product_id,
        'product_name', p.product_name,
        'brand_name', p.brand_name,
        'variant', p.variant,
        'selling_price', case when v_role in ('Owner', 'Manager', 'Inventory Staff', 'Cashier') then p.selling_price else null end,
        'recorded_quantity', p.recorded_quantity,
        'low_stock_level', case when v_role = 'Cashier' then null else p.low_stock_level end,
        'is_low_stock', (p.recorded_quantity <= p.low_stock_level),
        -- D2-1: recorded cost is Owner-only (was Owner/Manager).
        'cost', case when v_role = 'Owner' then p.cost else null end,
        'supplier', case when v_role in ('Owner', 'Manager') then p.supplier else null end,
        'updated_at', p.updated_at
      )
      order by p.product_name asc, p.product_id asc
    ), '[]'::json)
  into v_rows
  from public.product p;

  return v_rows;
end
$func$;

create or replace function public.get_product(p_product_id bigint)
returns json
language plpgsql
stable
security definer
set search_path = pg_catalog
as $func$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_row record;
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

  select *
  into v_row
  from public.product p
  where p.product_id = p_product_id;

  if not found then
    raise exception 'Product not found.' using errcode = 'P0002';
  end if;

  return json_build_object(
    'product_id', v_row.product_id,
    'product_name', v_row.product_name,
    'brand_name', v_row.brand_name,
    'variant', v_row.variant,
    'selling_price', case when v_role in ('Owner', 'Manager', 'Inventory Staff', 'Cashier') then v_row.selling_price else null end,
    'recorded_quantity', v_row.recorded_quantity,
    'low_stock_level', case when v_role = 'Cashier' then null else v_row.low_stock_level end,
    'is_low_stock', (v_row.recorded_quantity <= v_row.low_stock_level),
    -- D2-1: recorded cost is Owner-only (was Owner/Manager).
    'cost', case when v_role = 'Owner' then v_row.cost else null end,
    'supplier', case when v_role in ('Owner', 'Manager') then v_row.supplier else null end,
    'updated_at', v_row.updated_at
  );
end
$func$;

-- ---------------------------------------------------------------------------
-- 3. Write paths: a non-Owner submission can never set, change or clear cost.
--
-- Why this is needed rather than a UI-only change: `update_product` assigns
-- `cost = p_cost` unconditionally, so a Manager form that omits the field
-- (correctly, because the value is no longer in their projection) would send
-- NULL and silently erase the recorded cost — a data-loss bug. The RPC now
-- keeps the stored cost for a non-Owner caller, and the audit row therefore
-- never claims a cost change that did not happen.
-- ---------------------------------------------------------------------------
create or replace function public.create_product(
  p_product_name text,
  p_brand_name text,
  p_variant text,
  p_selling_price numeric,
  p_cost numeric,
  p_low_stock_level integer,
  p_supplier text
)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog
as $func$
declare
  v_actor uuid := auth.uid();
  v_is_owner boolean := false;
  v_new_id bigint;
  v_effective_cost numeric;
  v_new_values jsonb;
begin
  if v_actor is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not public.is_active_account() then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not public.is_owner_or_manager() then
    raise exception 'Access denied.' using errcode = '42501';
  end if;

  v_is_owner := public.is_owner();
  -- D2-1 / BR-06 clause 2: cost is Owner-only. A Manager-created product starts
  -- with no recorded cost; the Owner sets it later.
  v_effective_cost := case when v_is_owner then p_cost else null end;

  -- Validation (M2 design §3.4; DB is authoritative).
  if p_product_name is null or btrim(p_product_name) = '' or char_length(btrim(p_product_name)) > 120 then
    raise exception 'Product name is required (1-120 characters).' using errcode = '22023';
  end if;
  if p_variant is null or btrim(p_variant) = '' or char_length(btrim(p_variant)) > 120 then
    raise exception 'Variant is required (1-120 characters).' using errcode = '22023';
  end if;
  if p_brand_name is not null and char_length(btrim(p_brand_name)) > 120 then
    raise exception 'Brand must be 120 characters or fewer.' using errcode = '22023';
  end if;
  if p_supplier is not null and char_length(btrim(p_supplier)) > 120 then
    raise exception 'Supplier must be 120 characters or fewer.' using errcode = '22023';
  end if;
  if p_selling_price is not null and (p_selling_price < 0 or p_selling_price > 99999999.99) then
    raise exception 'Selling price is out of range.' using errcode = '22023';
  end if;
  if v_effective_cost is not null and (v_effective_cost < 0 or v_effective_cost > 99999999.99) then
    raise exception 'Cost is out of range.' using errcode = '22023';
  end if;
  if p_low_stock_level is null or p_low_stock_level < 0 then
    raise exception 'Low-stock level must be 0 or more.' using errcode = '22023';
  end if;

  -- recorded_quantity is hard-coded to 0: no quantity parameter exists (D-8).
  insert into public.product (
    product_name, brand_name, variant, selling_price, cost,
    recorded_quantity, low_stock_level, supplier
  ) values (
    btrim(p_product_name),
    nullif(btrim(p_brand_name), ''),
    btrim(p_variant),
    p_selling_price,
    v_effective_cost,
    0,
    p_low_stock_level,
    nullif(btrim(p_supplier), '')
  )
  returning product_id into v_new_id;

  v_new_values := jsonb_build_object(
    'product_name', btrim(p_product_name),
    'brand_name', nullif(btrim(p_brand_name), ''),
    'variant', btrim(p_variant),
    'selling_price', p_selling_price,
    'cost', v_effective_cost,
    'low_stock_level', p_low_stock_level,
    'supplier', nullif(btrim(p_supplier), '')
  );

  -- Same transaction: audit failure rolls back the product insert (D-6).
  insert into public.audit_log (
    user_id, action_type, action_ref, actor_context, action_datetime,
    changed_fields, old_values, new_values
  ) values (
    v_actor,
    'Product Created',
    'product:' || v_new_id::text,
    'human',
    now(),
    array['product_name', 'brand_name', 'variant', 'selling_price', 'cost', 'low_stock_level', 'supplier'],
    '{}'::jsonb,
    v_new_values
  );

  return v_new_id;
end
$func$;

create or replace function public.update_product(
  p_product_id bigint,
  p_product_name text,
  p_brand_name text,
  p_variant text,
  p_selling_price numeric,
  p_cost numeric,
  p_low_stock_level integer,
  p_supplier text,
  p_expected_updated_at text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $func$
declare
  v_actor uuid := auth.uid();
  v_is_owner boolean := false;
  v_old record;
  v_expected timestamptz;
  v_effective_cost numeric;
  v_changed text[] := '{}';
  v_old_values jsonb := '{}'::jsonb;
  v_new_values jsonb := '{}'::jsonb;
  v_submitted_name text := btrim(p_product_name);
  v_submitted_variant text := btrim(p_variant);
  v_submitted_brand text := nullif(btrim(p_brand_name), '');
  v_submitted_supplier text := nullif(btrim(p_supplier), '');
begin
  if v_actor is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not public.is_active_account() then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not public.is_owner_or_manager() then
    raise exception 'Access denied.' using errcode = '42501';
  end if;

  v_is_owner := public.is_owner();

  if p_product_name is null or v_submitted_name = '' or char_length(v_submitted_name) > 120 then
    raise exception 'Product name is required (1-120 characters).' using errcode = '22023';
  end if;
  if p_variant is null or v_submitted_variant = '' or char_length(v_submitted_variant) > 120 then
    raise exception 'Variant is required (1-120 characters).' using errcode = '22023';
  end if;
  if p_brand_name is not null and char_length(btrim(p_brand_name)) > 120 then
    raise exception 'Brand must be 120 characters or fewer.' using errcode = '22023';
  end if;
  if p_supplier is not null and char_length(btrim(p_supplier)) > 120 then
    raise exception 'Supplier must be 120 characters or fewer.' using errcode = '22023';
  end if;
  if p_selling_price is not null and (p_selling_price < 0 or p_selling_price > 99999999.99) then
    raise exception 'Selling price is out of range.' using errcode = '22023';
  end if;
  if v_is_owner and p_cost is not null and (p_cost < 0 or p_cost > 99999999.99) then
    raise exception 'Cost is out of range.' using errcode = '22023';
  end if;
  if p_low_stock_level is null or p_low_stock_level < 0 then
    raise exception 'Low-stock level must be 0 or more.' using errcode = '22023';
  end if;

  select * into v_old
  from public.product
  where product_id = p_product_id
  for update;

  if not found then
    raise exception 'Product not found.' using errcode = 'P0002';
  end if;

  -- Optimization before any write: the targeted product may be out of view, so
  -- a non-Owner edit keeps the stored cost untouched. Submitted cost is ignored.
  v_effective_cost := case when v_is_owner then p_cost else v_old.cost end;

  -- Optimistic concurrency (M2.2 §3): guarded cast, then IS DISTINCT FROM.
  begin
    v_expected := p_expected_updated_at::timestamptz;
  exception when others then
    raise exception 'This product was changed. Reload and try again.' using errcode = '40001';
  end;
  if v_old.updated_at is distinct from v_expected then
    raise exception 'This product was changed. Reload and try again.' using errcode = '40001';
  end if;

  -- Derived change set (D-5): only fields that differ.
  if v_old.product_name is distinct from v_submitted_name then
    v_changed := array_append(v_changed, 'product_name');
    v_old_values := v_old_values || jsonb_build_object('product_name', v_old.product_name);
    v_new_values := v_new_values || jsonb_build_object('product_name', v_submitted_name);
  end if;
  if v_old.brand_name is distinct from v_submitted_brand then
    v_changed := array_append(v_changed, 'brand_name');
    v_old_values := v_old_values || jsonb_build_object('brand_name', v_old.brand_name);
    v_new_values := v_new_values || jsonb_build_object('brand_name', v_submitted_brand);
  end if;
  if v_old.variant is distinct from v_submitted_variant then
    v_changed := array_append(v_changed, 'variant');
    v_old_values := v_old_values || jsonb_build_object('variant', v_old.variant);
    v_new_values := v_new_values || jsonb_build_object('variant', v_submitted_variant);
  end if;
  if v_old.selling_price is distinct from p_selling_price then
    v_changed := array_append(v_changed, 'selling_price');
    v_old_values := v_old_values || jsonb_build_object('selling_price', v_old.selling_price);
    v_new_values := v_new_values || jsonb_build_object('selling_price', p_selling_price);
  end if;
  if v_old.cost is distinct from v_effective_cost then
    v_changed := array_append(v_changed, 'cost');
    v_old_values := v_old_values || jsonb_build_object('cost', v_old.cost);
    v_new_values := v_new_values || jsonb_build_object('cost', v_effective_cost);
  end if;
  if v_old.low_stock_level is distinct from p_low_stock_level then
    v_changed := array_append(v_changed, 'low_stock_level');
    v_old_values := v_old_values || jsonb_build_object('low_stock_level', v_old.low_stock_level);
    v_new_values := v_new_values || jsonb_build_object('low_stock_level', p_low_stock_level);
  end if;
  if v_old.supplier is distinct from v_submitted_supplier then
    v_changed := array_append(v_changed, 'supplier');
    v_old_values := v_old_values || jsonb_build_object('supplier', v_old.supplier);
    v_new_values := v_new_values || jsonb_build_object('supplier', v_submitted_supplier);
  end if;

  -- No-op policy (M2.2 §5): identical values write nothing — no UPDATE, no
  -- audit row, no updated_at advance, no 40001 after the concurrency check.
  if cardinality(v_changed) = 0 then
    return;
  end if;

  update public.product
  set product_name = v_submitted_name,
      brand_name = v_submitted_brand,
      variant = v_submitted_variant,
      selling_price = p_selling_price,
      cost = v_effective_cost,
      low_stock_level = p_low_stock_level,
      supplier = v_submitted_supplier,
      updated_at = greatest(pg_catalog.clock_timestamp(), v_old.updated_at + interval '1 microsecond'),
      recorded_quantity = v_old.recorded_quantity
  where product_id = p_product_id;

  -- Same transaction: audit failure rolls back the product update (D-6).
  insert into public.audit_log (
    user_id, action_type, action_ref, actor_context, action_datetime,
    changed_fields, old_values, new_values
  ) values (
    v_actor,
    'Product Updated',
    'product:' || p_product_id::text,
    'human',
    now(),
    v_changed,
    v_old_values,
    v_new_values
  );
end
$func$;

-- ---------------------------------------------------------------------------
-- 4. Column guard (defence in depth for direct PostgREST writes).
--
-- UPDATE: cost changes require the Owner (was Owner/Manager) — RDR V1.1 BR-06
--         clause 2. Selling-price changes still accept Owner or Manager
--         (clause 1, unchanged).
-- INSERT: a non-Owner insert cannot supply a cost at all; it is forced to NULL.
-- A NULL auth.uid() is a trusted server context (migration / seed / SECURITY
-- DEFINER), which stays unrestricted exactly as before.
-- ---------------------------------------------------------------------------
create or replace function public.enforce_price_change_authorization()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if (select auth.uid()) is null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if not public.is_owner() then
      new.cost := null;
    end if;
    return new;
  end if;

  if new.cost is distinct from old.cost and not public.is_owner() then
    raise exception 'Changing the recorded product cost requires Owner authorization (BR-06, D2-1).'
      using errcode = '42501';
  end if;

  if new.selling_price is distinct from old.selling_price
     and not public.is_owner_or_manager() then
    raise exception 'Changing selling price or cost requires Owner or Manager authorization (FR-015, BR-05).'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists product_cost_insert_guard on public.product;

create trigger product_cost_insert_guard
  before insert on public.product
  for each row
  execute function public.enforce_price_change_authorization();

-- ---------------------------------------------------------------------------
-- 5. Row-level security: administrative and audit surfaces become Owner-only.
--
--    * user_account UPDATE (status + role) ........ Owner only  (FR-008, FR-022)
--    * user_account SELECT ....................... unchanged; the Manager keeps
--      read-only resolution of recorder usernames for operational attribution
--      (stock movement history). It grants no administration: there is no
--      INSERT, DELETE or role-change path for a Manager.
--    * user_device administrative visibility ..... Owner only  (NFR-005)
--    * authorization records ..................... Owner only  (D2-1)
--    * audit_log ................................. Owner only  (FR-096, D2-1)
--
-- Operational sensitive records stay Owner/Manager under BR-06 clause 1:
-- inventory_adjustment, return_refund, correction, cancellation.
-- ---------------------------------------------------------------------------
drop policy if exists user_account_update_managed on public.user_account;
drop policy if exists user_account_update_owner on public.user_account;

create policy user_account_update_owner
  on public.user_account for update to authenticated
  using (public.is_owner())
  with check (public.is_owner());

drop policy if exists user_device_select_managed on public.user_device;
drop policy if exists user_device_update_managed on public.user_device;
drop policy if exists user_device_select_owner on public.user_device;
drop policy if exists user_device_update_owner on public.user_device;

create policy user_device_select_owner
  on public.user_device for select to authenticated
  using (public.is_owner());

create policy user_device_update_owner
  on public.user_device for update to authenticated
  using (public.is_owner())
  with check (public.is_owner());

drop policy if exists authorization_select_owner_manager on public.authorization;
drop policy if exists authorization_select_owner on public.authorization;

create policy authorization_select_owner
  on public.authorization for select to authenticated
  using (public.is_owner());

drop policy if exists audit_log_select_owner_manager on public.audit_log;
drop policy if exists audit_log_select_owner on public.audit_log;

create policy audit_log_select_owner
  on public.audit_log for select to authenticated
  using (public.is_owner());

-- ---------------------------------------------------------------------------
-- 6. Grants. The redefined read/write RPCs keep their existing EXECUTE grants
--    (CREATE OR REPLACE preserves them); restate them so a fresh apply is
--    explicit, and keep anon out.
-- ---------------------------------------------------------------------------
revoke all on function public.list_products() from public;
revoke all on function public.get_product(bigint) from public;
revoke all on function public.create_product(text, text, text, numeric, numeric, integer, text) from public;
revoke all on function public.update_product(bigint, text, text, text, numeric, numeric, integer, text, text) from public;

grant execute on function public.list_products() to authenticated;
grant execute on function public.get_product(bigint) to authenticated;
grant execute on function public.create_product(text, text, text, numeric, numeric, integer, text) to authenticated;
grant execute on function public.update_product(bigint, text, text, text, numeric, numeric, integer, text, text) to authenticated;
