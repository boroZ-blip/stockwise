-- =============================================================================
-- Stockwise — forward fix for array element-append (22P02)
--
-- Applied migrations are immutable. The M2 update_product function and the
-- POS-2 create_sale function appended array elements with the '||' operator
-- ('arr := arr || ''literal'''), which PostgreSQL resolves to array
-- concatenation and parses the right side as an array literal, raising
-- 22P02 'malformed array literal'. Reproduced live via probe_array_append.
-- This migration redefines both functions with array_append() only; no other
-- statement changes. Privileges on these OIDs are preserved by REPLACE.
-- =============================================================================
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
  if v_old.cost is distinct from p_cost then
    v_changed := array_append(v_changed, 'cost');
    v_old_values := v_old_values || jsonb_build_object('cost', v_old.cost);
    v_new_values := v_new_values || jsonb_build_object('cost', p_cost);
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
create or replace function public.create_sale(
  p_lines jsonb,
  p_payment_method_id bigint,
  p_amount_received numeric,
  p_provider_name text default null,
  p_reference_number text default null,
  p_account_name text default null,
  p_account_number text default null,
  p_actor_context text default 'human',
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
  v_method_name text;
  v_provider text := nullif(btrim(p_provider_name), '');
  v_reference text := nullif(btrim(p_reference_number), '');
  v_account_name text := nullif(btrim(p_account_name), '');
  v_account_number text := nullif(btrim(p_account_number), '');
  -- Normalized, aggregated lines: one entry per product (POS2-DUPLINE).
  v_agg_ids bigint[] := '{}';
  v_agg_qtys integer[] := '{}';
  v_agg_prices numeric[] := '{}';
  v_count int;
  i int;
  j int;
  v_id bigint;
  v_qty integer;
  v_price numeric;
  v_locked_qty integer;
  v_locked_price numeric;
  v_locked_updated_at timestamptz;
  v_total numeric := 0;
  v_fingerprint jsonb;
  v_existing_sale_id bigint;
  v_sale_id bigint;
  v_attempt int;
  v_inserted boolean;
  v_audit_lines jsonb := '[]'::jsonb;
  v_audit_movements jsonb := '[]'::jsonb;
  v_before integer;
  v_payment_id bigint;
  v_receipt_id bigint;
  v_updated_ats timestamptz[] := '{}';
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
  if v_role not in ('Owner', 'Manager', 'Cashier') then
    raise exception 'Access denied.' using errcode = '42501';
  end if;

  -- 4. Scalar validation.
  if p_client_reference is null or btrim(p_client_reference) = '' then
    raise exception 'A checkout reference is required.' using errcode = '22023';
  end if;
  if p_actor_context is null or p_actor_context not in ('human', 'ai_assisted') then
    raise exception 'Invalid actor context.' using errcode = '22023';
  end if;
  if p_payment_method_id is null then
    raise exception 'A payment method is required.' using errcode = '22023';
  end if;
  if p_amount_received is null or p_amount_received < 0 or p_amount_received > 99999999.99 then
    raise exception 'Amount received is out of range.' using errcode = '22023';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'At least one sale line is required.' using errcode = '22023';
  end if;

  select pm.method_name into v_method_name
  from public.payment_method pm
  where pm.payment_method_id = p_payment_method_id;
  if not found then
    raise exception 'Unknown payment method.' using errcode = '22023';
  end if;
  -- POS2-QL: cash carries no e-wallet fields (stored NULL).
  if v_method_name = 'cash' then
    v_provider := null;
    v_reference := null;
    v_account_name := null;
    v_account_number := null;
  end if;

  -- 5. Normalize lines: validate each submitted object, aggregate per
  -- product (POS2-DUPLINE), and require consistent reviewed prices across
  -- duplicates of the same product.
  v_count := jsonb_array_length(p_lines);
  for i in 0 .. v_count - 1 loop
    if jsonb_typeof(p_lines -> i) <> 'object' then
      raise exception 'Each sale line must be an object.' using errcode = '22023';
    end if;
    if (p_lines -> i ->> 'product_id') !~ '^\d{1,18}$'
       or (p_lines -> i ->> 'quantity') !~ '^\d{1,9}$'
       or (p_lines -> i ->> 'expected_price') !~ '^\d{1,8}(\.\d{1,2})?$' then
      raise exception 'Each sale line requires a product, positive quantity, and reviewed price.' using errcode = '22023';
    end if;
    v_id := (p_lines -> i ->> 'product_id')::bigint;
    v_qty := (p_lines -> i ->> 'quantity')::integer;
    v_price := (p_lines -> i ->> 'expected_price')::numeric;
    if v_qty <= 0 then
      raise exception 'Quantity must be a positive whole number.' using errcode = '22023';
    end if;
    if v_price < 0 or v_price > 99999999.99 then
      raise exception 'Reviewed price is out of range.' using errcode = '22023';
    end if;

    j := array_position(v_agg_ids, v_id);
    if j is null then
      v_agg_ids := array_append(v_agg_ids, v_id);
      v_agg_qtys := array_append(v_agg_qtys, v_qty);
      v_agg_prices := array_append(v_agg_prices, v_price);
    else
      if v_agg_prices[j] <> v_price then
        raise exception 'Duplicate lines for one product must share the same reviewed price.' using errcode = '22023';
      end if;
      v_agg_qtys[j] := v_agg_qtys[j] + v_qty;
    end if;
  end loop;

  -- 6. Canonical request fingerprint (client-derived fields only; sorted by
  -- product_id — the aggregated arrays are not inherently sorted).
  select coalesce(jsonb_agg(
    jsonb_build_object('product_id', a.id, 'quantity', a.qty)
    order by a.id
  ), '[]'::jsonb)
  into v_fingerprint
  from unnest(v_agg_ids, v_agg_qtys) as a(id, qty);
  v_fingerprint := jsonb_build_object(
    'lines', v_fingerprint,
    'payment_method_id', p_payment_method_id,
    'amount_received', p_amount_received,
    'provider_name', v_provider,
    'reference_number', v_reference,
    'account_name', v_account_name,
    'account_number', v_account_number,
    'actor_context', p_actor_context
  );

  -- 7. Fast-path idempotency: an existing key short-circuits the call.
  select s.sale_id into v_existing_sale_id
  from public.sale s
  where s.client_reference = p_client_reference;
  if found then
    if (select s.request_fingerprint from public.sale s where s.sale_id = v_existing_sale_id)
       is distinct from v_fingerprint then
      raise exception 'This checkout key was already used with different details.' using errcode = '40001';
    end if;
    return public.build_sale_result(v_existing_sale_id);
  end if;

  -- 8. Sort the aggregated arrays by product ID (deadlock-free lock order
  -- and canonical fingerprint order), then lock each row in that order and
  -- revalidate existence, price (stale-price rejection, POS2-PRICE), and
  -- stock under the locks (FR-057/BR-04 at the database boundary).
  select array_agg(a.id order by a.id), array_agg(a.qty order by a.id), array_agg(a.price order by a.id)
  into v_agg_ids, v_agg_qtys, v_agg_prices
  from unnest(v_agg_ids, v_agg_qtys, v_agg_prices) as a(id, qty, price);

  for i in 1 .. coalesce(array_length(v_agg_ids, 1), 0) loop
    select p.recorded_quantity, p.selling_price, p.updated_at
    into v_locked_qty, v_locked_price, v_locked_updated_at
    from public.product p
    where p.product_id = v_agg_ids[i]
    for update;
    if not found then
      raise exception 'Product not found.' using errcode = 'P0002';
    end if;
    if v_locked_price is null then
      raise exception 'A product in this sale has no recorded price.' using errcode = '22023';
    end if;
    if v_locked_price <> v_agg_prices[i] then
      raise exception 'Price changed. Review and confirm again.' using errcode = '40001';
    end if;
    if v_agg_qtys[i] > v_locked_qty then
      raise exception 'Insufficient stock.' using errcode = '22023';
    end if;
    v_updated_ats := array_append(v_updated_ats, v_locked_updated_at);
    v_total := v_total + v_locked_price * v_agg_qtys[i];
  end loop;

  -- 9. Insert the sale inside a savepoint so a concurrent same-key winner
  -- surfaces as a catchable unique_violation instead of a failed call.
  -- A rolled-back transaction leaves no row: the key is never reserved.
  v_inserted := false;
  for v_attempt in 1 .. 2 loop
    begin
      insert into public.sale (
        sale_datetime, recorded_by, payment_method_id, total_amount,
        client_reference, request_fingerprint
      ) values (
        pg_catalog.clock_timestamp(), v_actor, p_payment_method_id, v_total,
        p_client_reference, v_fingerprint
      )
      returning sale_id into v_sale_id;
      v_inserted := true;
    exception when unique_violation then
      v_inserted := false;
    end;
    if v_inserted then
      exit;
    end if;
    -- Lost the race: the winner is now committed (the unique index blocks
    -- until it commits or aborts). Re-read and apply the fingerprint rule.
    select s.sale_id into v_existing_sale_id
    from public.sale s
    where s.client_reference = p_client_reference;
    if found then
      if (select s.request_fingerprint from public.sale s where s.sale_id = v_existing_sale_id)
         is distinct from v_fingerprint then
        raise exception 'This checkout key was already used with different details.' using errcode = '40001';
      end if;
      return public.build_sale_result(v_existing_sale_id);
    end if;
    -- Winner aborted (rolled back): loop once more and insert normally.
  end loop;
  if not v_inserted then
    raise exception 'The sale could not be recorded. Try again.' using errcode = '40001';
  end if;

  -- 10-16. All remaining writes are in the same transaction; any failure
  -- below rolls back the sale above as well.
  for i in 1 .. coalesce(array_length(v_agg_ids, 1), 0) loop
    -- Line item with the captured (locked, price-validated) unit price.
    insert into public.sale_line_item (sale_id, product_id, quantity, unit_price, line_total)
    values (
      v_sale_id, v_agg_ids[i], v_agg_qtys[i], v_agg_prices[i],
      v_agg_prices[i] * v_agg_qtys[i]
    );

    -- Signed sale movement (POS2-U1): negative delta, linked to the sale.
    insert into public.stock_movement (
      product_id, sale_id, movement_type, quantity, movement_datetime,
      reason, recorded_by
    ) values (
      v_agg_ids[i], v_sale_id, 'sale', -v_agg_qtys[i],
      pg_catalog.clock_timestamp(), null, v_actor
    );

    -- Deduct the same signed quantity from the locked quantity; advance
    -- updated_at with the M2 monotonic convention (per-row lock-time token)
    -- so sales join the D-11 concurrency discipline.
    select p.recorded_quantity into v_before
    from public.product p
    where p.product_id = v_agg_ids[i];
    update public.product
    set recorded_quantity = v_before - v_agg_qtys[i],
        updated_at = pg_catalog.greatest(
          pg_catalog.clock_timestamp(), v_updated_ats[i] + interval '1 microsecond')
    where product_id = v_agg_ids[i];

    v_audit_lines := v_audit_lines || jsonb_build_object(
      'product_id', v_agg_ids[i],
      'quantity', v_agg_qtys[i],
      'unit_price', v_agg_prices[i],
      'line_total', v_agg_prices[i] * v_agg_qtys[i]
    );
    v_audit_movements := v_audit_movements || jsonb_build_object(
      'product_id', v_agg_ids[i],
      'quantity', -v_agg_qtys[i],
      'quantity_before', v_before,
      'quantity_after', v_before - v_agg_qtys[i]
    );
  end loop;

  -- Exactly one payment (POS2-QK). amount_charged is server-derived
  -- (POS2-P2: the IDs on sale and payment are the same validated value).
  insert into public.payment (
    sale_id, payment_method_id, provider_name, reference_number,
    account_name, account_number, amount_charged, amount_received,
    payment_datetime
  ) values (
    v_sale_id, p_payment_method_id, v_provider, v_reference,
    v_account_name, v_account_number, v_total, p_amount_received,
    pg_catalog.clock_timestamp()
  )
  returning payment_id into v_payment_id;

  -- Receipt, 1:1 with the sale.
  insert into public.receipt (sale_id, issued_datetime)
  values (v_sale_id, pg_catalog.clock_timestamp())
  returning receipt_id into v_receipt_id;

  -- Audit event (POS2-AUDREF). user_id is always the confirming human;
  -- actor_context is the validated 'human' | 'ai_assisted' value.
  insert into public.audit_log (
    user_id, action_type, action_ref, actor_context, action_datetime,
    changed_fields, old_values, new_values
  ) values (
    v_actor,
    'Sale Recorded',
    'sale:' || v_sale_id::text,
    p_actor_context,
    pg_catalog.clock_timestamp(),
    array['sale', 'lines', 'payment', 'receipt', 'stock_movements', 'recorded_quantity'],
    '{}'::jsonb,
    jsonb_build_object(
      'sale_id', v_sale_id,
      'total_amount', v_total,
      'payment_method_id', p_payment_method_id,
      'lines', v_audit_lines,
      'payment', jsonb_build_object(
        'payment_id', v_payment_id,
        'amount_charged', v_total,
        'amount_received', p_amount_received,
        'provider_name', v_provider,
        'reference_number', v_reference
      ),
      'receipt_id', v_receipt_id,
      'stock_movements', v_audit_movements,
      'recorded_by', v_actor,
      'actor_context', p_actor_context
    )
  );

  return public.build_sale_result(v_sale_id);
end
$func$;
