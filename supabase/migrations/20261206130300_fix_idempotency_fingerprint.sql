-- =============================================================================
-- Stockwise — forward fix: idempotency fingerprint type comparison (42883)
--
-- public.sale.request_fingerprint is a TEXT column (POS-2 design) while
-- create_sale computes v_fingerprint as JSONB. The comparison
--   s.request_fingerprint IS DISTINCT FROM v_fingerprint
-- therefore failed with 42883 (operator does not exist: text = jsonb) on
-- every idempotent retry, so the fast-path return never executed (no
-- duplicate was created). This migration redefines create_sale with a
-- JSONB cast on the stored value in both idempotency comparisons:
--   s.request_fingerprint::jsonb IS DISTINCT FROM v_fingerprint
-- Stored values were written from JSONB, so they are valid JSON text.
-- No other statement changes: transaction, authorization, stock checks,
-- payment handling, audit behavior, and idempotency logic are preserved.
-- Privileges on this OID are preserved by CREATE OR REPLACE.
-- =============================================================================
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
    if (select s.request_fingerprint::jsonb from public.sale s where s.sale_id = v_existing_sale_id)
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
      if (select s.request_fingerprint::jsonb from public.sale s where s.sale_id = v_existing_sale_id)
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
        updated_at = greatest(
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
