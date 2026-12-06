-- =============================================================================
-- Stockwise — M2 product management, Phase A (additive only)
--
-- Implements M2.2 §2–§5 and M2.1 §3/§5/§6 (steps 4–7): product.updated_at,
-- audit_log payload columns, and four SECURITY DEFINER RPCs
-- (list_products, get_product, create_product, update_product).
--
-- This migration is ADDITIVE: no grant is revoked and no policy is dropped,
-- so existing table reads/writes keep working until Phase C. It must be
-- rehearsed on a disposable database before being pushed to the cloud project.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- D-11: optimistic-concurrency timestamp. Create path uses DEFAULT now();
-- the edit path sets the strict-monotonic expression in update_product.
-- ---------------------------------------------------------------------------
alter table public.product
  add column if not exists updated_at timestamptz not null default now();

comment on column public.product.updated_at is
  'M2 D-11: optimistic-concurrency token for update_product. The edit path writes greatest(clock_timestamp(), stored + interval ''1 microsecond'') so consecutive writes always advance (M2.2 §3).';

-- ---------------------------------------------------------------------------
-- D-5/D-6: audit payload. Nullable and additive.
-- ---------------------------------------------------------------------------
alter table public.audit_log
  add column if not exists changed_fields text[],
  add column if not exists old_values     jsonb,
  add column if not exists new_values     jsonb;

comment on column public.audit_log.changed_fields is
  'M2 D-5: editable product columns changed by this write, derived by the RPC from the locked row. NULL for pre-M2 rows.';
comment on column public.audit_log.old_values is
  'M2 D-5: before-values for changed_fields. Empty object for Product Created.';
comment on column public.audit_log.new_values is
  'M2 D-5: after-values for changed_fields.';

-- ---------------------------------------------------------------------------
-- Shared guards (all four functions). Order per M2.2 §2.4:
--   1. auth.uid() NULL            -> 42501 'Not signed in.'
--   2. not an active account      -> 42501 'Not signed in.'
--   3. role not in the 4 approved -> 42501 'Access denied.'
-- Write functions additionally require is_owner_or_manager() (D-1..D-4).
-- ---------------------------------------------------------------------------

-- Read RPCs ---------------------------------------------------------------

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
        'cost', case when v_role in ('Owner', 'Manager') then p.cost else null end,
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
    'cost', case when v_role in ('Owner', 'Manager') then v_row.cost else null end,
    'supplier', case when v_role in ('Owner', 'Manager') then v_row.supplier else null end,
    'updated_at', v_row.updated_at
  );
end
$func$;

-- Write RPCs ---------------------------------------------------------------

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
  v_new_id bigint;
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
  if p_cost is not null and (p_cost < 0 or p_cost > 99999999.99) then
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
    p_cost,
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
    'cost', p_cost,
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
  v_old record;
  v_expected timestamptz;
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
  if p_cost is not null and (p_cost < 0 or p_cost > 99999999.99) then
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
    v_changed := v_changed || 'product_name';
    v_old_values := v_old_values || jsonb_build_object('product_name', v_old.product_name);
    v_new_values := v_new_values || jsonb_build_object('product_name', v_submitted_name);
  end if;
  if v_old.brand_name is distinct from v_submitted_brand then
    v_changed := v_changed || 'brand_name';
    v_old_values := v_old_values || jsonb_build_object('brand_name', v_old.brand_name);
    v_new_values := v_new_values || jsonb_build_object('brand_name', v_submitted_brand);
  end if;
  if v_old.variant is distinct from v_submitted_variant then
    v_changed := v_changed || 'variant';
    v_old_values := v_old_values || jsonb_build_object('variant', v_old.variant);
    v_new_values := v_new_values || jsonb_build_object('variant', v_submitted_variant);
  end if;
  if v_old.selling_price is distinct from p_selling_price then
    v_changed := v_changed || 'selling_price';
    v_old_values := v_old_values || jsonb_build_object('selling_price', v_old.selling_price);
    v_new_values := v_new_values || jsonb_build_object('selling_price', p_selling_price);
  end if;
  if v_old.cost is distinct from p_cost then
    v_changed := v_changed || 'cost';
    v_old_values := v_old_values || jsonb_build_object('cost', v_old.cost);
    v_new_values := v_new_values || jsonb_build_object('cost', p_cost);
  end if;
  if v_old.low_stock_level is distinct from p_low_stock_level then
    v_changed := v_changed || 'low_stock_level';
    v_old_values := v_old_values || jsonb_build_object('low_stock_level', v_old.low_stock_level);
    v_new_values := v_new_values || jsonb_build_object('low_stock_level', p_low_stock_level);
  end if;
  if v_old.supplier is distinct from v_submitted_supplier then
    v_changed := v_changed || 'supplier';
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
      cost = p_cost,
      low_stock_level = p_low_stock_level,
      supplier = v_submitted_supplier,
      updated_at = pg_catalog.greatest(pg_catalog.clock_timestamp(), v_old.updated_at + interval '1 microsecond'),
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
-- Step 7: EXECUTE only for authenticated. anon receives nothing.
-- ---------------------------------------------------------------------------
revoke all on function public.list_products() from public;
revoke all on function public.get_product(bigint) from public;
revoke all on function public.create_product(text, text, text, numeric, numeric, integer, text) from public;
revoke all on function public.update_product(bigint, text, text, text, numeric, numeric, integer, text, text) from public;

grant execute on function public.list_products() to authenticated;
grant execute on function public.get_product(bigint) to authenticated;
grant execute on function public.create_product(text, text, text, numeric, numeric, integer, text) to authenticated;
grant execute on function public.update_product(bigint, text, text, text, numeric, numeric, integer, text, text) to authenticated;
