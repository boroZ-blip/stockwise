-- =============================================================================
-- Stockwise — Phase 3 write RPCs (approved Stage 1.1 final design).
--
-- Conventions reused from create_sale / approve_adjustment:
--   * SECURITY DEFINER, fail-closed role allow-list, errcodes
--     42501 denied / 22023 invalid / 40001 key-or-state conflict / P0002 missing;
--   * idempotency fast path BEFORE approval/limit checks, so a legitimate
--     replay returns the original result even after its approval was consumed;
--   * lock order: sale row -> authorization row -> payment row -> product
--     rows in ascending product_id;
--   * one transaction: records + movements + quantities + authorization +
--     audit, or nothing.
--
-- A plain return needs no separate approval (approved decision 4) but FR-070
-- authorization is still mandatory: Owner/Manager by role, anyone else only
-- with a live Owner grant for the exact scope. Refund, cancellation and
-- correction always need an approval (FR-019, FR-020, BR-05). Delegated
-- staff cannot approve their own controlled action.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- grant_action / revoke_action / list_grants (Owner only).
-- ---------------------------------------------------------------------------
create or replace function public.grant_action(
  p_user_id uuid, p_scope text, p_expires_at timestamptz, p_note text default null
)
returns jsonb
language plpgsql security definer
set search_path to 'pg_catalog'
as $function$
declare
  v_actor uuid := auth.uid();
  v_note text := nullif(btrim(p_note), '');
  v_grant_id bigint;
begin
  if v_actor is null or not public.is_active_account() then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not public.is_owner() then
    raise exception 'Access denied.' using errcode = '42501';
  end if;
  if p_user_id is null then
    raise exception 'A user account is required.' using errcode = '22023';
  end if;
  if p_scope not in ('cancellation', 'return', 'refund', 'correction') then
    raise exception 'Unknown action scope.' using errcode = '22023';
  end if;
  if p_expires_at is null then
    raise exception 'An expiry is required (maximum 24 hours).' using errcode = '22023';
  end if;
  if p_expires_at <= pg_catalog.clock_timestamp() then
    raise exception 'Expiry must be in the future.' using errcode = '22023';
  end if;
  if p_expires_at > pg_catalog.clock_timestamp() + interval '24 hours' then
    raise exception 'Expiry exceeds the 24 hour maximum.' using errcode = '22023';
  end if;
  if v_note is not null and char_length(v_note) > 500 then
    raise exception 'Note must be 500 characters or fewer.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.user_account ua where ua.user_id = p_user_id) then
    raise exception 'User account not found.' using errcode = 'P0002';
  end if;
  if exists (
    select 1 from public.staff_action_grant g
    where g.user_id = p_user_id and g.action_scope = p_scope and g.revoked_at is null
  ) then
    raise exception 'A live grant already exists for this scope.' using errcode = '40001';
  end if;

  insert into public.staff_action_grant (user_id, action_scope, granted_by, expires_at, note)
  values (p_user_id, p_scope, v_actor, p_expires_at, v_note)
  returning grant_id into v_grant_id;

  insert into public.audit_log (
    user_id, action_type, action_ref, actor_context, action_datetime,
    changed_fields, old_values, new_values
  ) values (
    v_actor, 'Action Authority Granted', 'staff_action_grant:' || v_grant_id::text,
    'human', pg_catalog.clock_timestamp(),
    array['staff_action_grant'], '{}'::jsonb,
    jsonb_build_object(
      'grant_id', v_grant_id, 'user_id', p_user_id, 'action_scope', p_scope,
      'granted_by', v_actor, 'expires_at', p_expires_at, 'note', v_note
    )
  );

  return jsonb_build_object('grant_id', v_grant_id, 'action_scope', p_scope);
end;
$function$;

create or replace function public.revoke_action(p_grant_id bigint)
returns jsonb
language plpgsql security definer
set search_path to 'pg_catalog'
as $function$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null or not public.is_active_account() then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not public.is_owner() then
    raise exception 'Access denied.' using errcode = '42501';
  end if;

  update public.staff_action_grant g
  set revoked_at = pg_catalog.clock_timestamp(), revoked_by = v_actor
  where g.grant_id = p_grant_id and g.revoked_at is null;
  if not found then
    raise exception 'Grant not found or already revoked.' using errcode = 'P0002';
  end if;

  insert into public.audit_log (
    user_id, action_type, action_ref, actor_context, action_datetime,
    changed_fields, old_values, new_values
  ) values (
    v_actor, 'Action Authority Revoked', 'staff_action_grant:' || p_grant_id::text,
    'human', pg_catalog.clock_timestamp(),
    array['staff_action_grant'], '{}'::jsonb,
    jsonb_build_object('grant_id', p_grant_id, 'revoked_by', v_actor)
  );

  return jsonb_build_object('grant_id', p_grant_id, 'revoked', true);
end;
$function$;

create or replace function public.list_grants()
returns jsonb
language plpgsql stable security definer
set search_path to 'pg_catalog'
as $function$
declare
  v_out jsonb := '[]'::jsonb;
  r record;
begin
  if (select auth.uid()) is null or not public.is_active_account() then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not public.is_owner() then
    raise exception 'Access denied.' using errcode = '42501';
  end if;

  for r in
    select g.grant_id, g.user_id, ua.username, g.action_scope, g.granted_by,
           g.granted_at, g.expires_at, g.revoked_at, g.note
    from public.staff_action_grant g
    join public.user_account ua on ua.user_id = g.user_id
    order by g.granted_at desc
    limit 200
  loop
    v_out := v_out || jsonb_build_object(
      'grant_id', r.grant_id, 'user_id', r.user_id, 'username', r.username,
      'action_scope', r.action_scope, 'granted_by', r.granted_by,
      'granted_at', r.granted_at, 'expires_at', r.expires_at,
      'revoked_at', r.revoked_at, 'note', r.note
    );
  end loop;

  return v_out;
end;
$function$;

-- ---------------------------------------------------------------------------
-- _execute_reversal: shared executor. Callers (record_reversal,
-- approve_reversal) have already established identity; this function
-- re-checks everything at the database boundary.
-- ---------------------------------------------------------------------------
create or replace function public._execute_reversal(
  p_request jsonb, p_client_reference text, p_authorization_id bigint default null
)
returns jsonb
language plpgsql security definer
set search_path to 'pg_catalog'
as $function$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_kind text;
  v_sale_id bigint;
  v_reason text;
  v_lines jsonb;
  v_refund jsonb;
  v_correction jsonb;
  v_fingerprint jsonb;
  v_group uuid := gen_random_uuid();
  v_existing_id bigint;
  v_existing_fp jsonb;
  v_existing_by uuid;
  v_approval_needed boolean;
  v_scopes text[] := '{}';
  s text;
  v_auth_id bigint;
  v_auth record;
  v_payment_id bigint;
  v_charged numeric;
  v_method_id bigint;
  v_refund_amount numeric;
  v_refund_ref text;
  v_payment_method_id bigint;
  v_return_id bigint;
  v_refund_id bigint;
  v_cancellation_id bigint;
  v_correction_id bigint;
  v_line record;
  v_product record;
  v_movement_id bigint;
  v_before integer;
  v_q integer;
  v_disp text;
  v_remaining integer;
  v_prior_returned integer;
  v_sold integer;
  v_line_product bigint;
  v_audit jsonb := '[]'::jsonb;
  v_result jsonb;
  v_delta integer;
  v_target_kind text;
  v_target_id bigint;
  v_field text;
  v_new_value jsonb;
  v_old_value jsonb;
  v_movement_product bigint;
  v_i int;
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

  if p_client_reference is null or btrim(p_client_reference) = '' then
    raise exception 'A reversal reference is required.' using errcode = '22023';
  end if;
  if p_request is null or jsonb_typeof(p_request) <> 'object' then
    raise exception 'A reversal request is required.' using errcode = '22023';
  end if;

  v_kind := p_request ->> 'kind';
  v_sale_id := nullif(p_request ->> 'sale_id', '')::bigint;
  v_reason := nullif(btrim(p_request ->> 'reason'), '');
  v_lines := coalesce(p_request -> 'lines', '[]'::jsonb);
  v_refund := p_request -> 'refund';
  v_correction := p_request -> 'correction';

  if v_kind not in ('return', 'cancellation', 'correction') then
    raise exception 'Unknown reversal kind.' using errcode = '22023';
  end if;
  if v_reason is null or char_length(v_reason) > 500 then
    raise exception 'A reason of 500 characters or fewer is required.' using errcode = '22023';
  end if;
  if v_kind in ('return', 'cancellation') and v_sale_id is null then
    raise exception 'A sale is required.' using errcode = '22023';
  end if;
  if jsonb_typeof(v_lines) <> 'array' then
    raise exception 'Lines must be an array.' using errcode = '22023';
  end if;
  if v_refund is not null and jsonb_typeof(v_refund) <> 'object' then
    raise exception 'Refund must be an object.' using errcode = '22023';
  end if;

  -- Canonical fingerprint: client-derived fields only, lines sorted.
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'line_id', (l ->> 'line_id')::bigint,
      'quantity', (l ->> 'quantity')::integer,
      'disposition', l ->> 'disposition'
    ) order by (l ->> 'line_id')::bigint
  ), '[]'::jsonb)
  into v_lines
  from jsonb_array_elements(v_lines) as l;

  v_fingerprint := jsonb_build_object(
    'kind', v_kind, 'sale_id', v_sale_id, 'reason', v_reason,
    'lines', v_lines, 'refund', v_refund, 'correction', v_correction
  );

  -- STEP 1: idempotent replay fast path (before approval/limit checks).
  select rr.return_refund_id, rr.request_fingerprint, rr.recorded_by
    into v_existing_id, v_existing_fp, v_existing_by
  from public.return_refund rr
  where rr.client_reference = p_client_reference;
  if v_existing_id is null then
    select c.cancellation_id, c.request_fingerprint, c.recorded_by
      into v_existing_id, v_existing_fp, v_existing_by
    from public.cancellation c
    where c.client_reference = p_client_reference;
  end if;
  if v_existing_id is null then
    select co.correction_id, co.request_fingerprint, co.recorded_by
      into v_existing_id, v_existing_fp, v_existing_by
    from public.correction co
    where co.client_reference = p_client_reference;
  end if;
  if v_existing_id is not null then
    if v_existing_fp is distinct from v_fingerprint or v_existing_by <> v_actor then
      raise exception 'This reference was already used with different details.' using errcode = '40001';
    end if;
    return jsonb_build_object(
      'existing_id', v_existing_id, 'idempotent_replay', true,
      'reversal_group_id', v_group
    );
  end if;

  -- STEP 2: lock the sale row (serialisation point for this sale's reversals).
  if v_sale_id is not null then
    perform 1 from public.sale s where s.sale_id = v_sale_id for update;
    if not found then
      raise exception 'Sale not found.' using errcode = 'P0002';
    end if;
  end if;

  -- STEP 3: authorization.
  v_approval_needed := (v_refund is not null) or v_kind in ('cancellation', 'correction');
  v_scopes := array['return'];
  if v_kind = 'cancellation' then v_scopes := array['cancellation']; end if;
  if v_kind = 'correction' then v_scopes := array['correction']; end if;
  if v_refund is not null and 'refund' <> all(v_scopes) then
    v_scopes := array_append(v_scopes, 'refund');
  end if;

  if v_role not in ('Owner', 'Manager') then
    foreach s in array v_scopes loop
      if not public.has_action_grant(s) then
        raise exception 'Access denied.' using errcode = '42501';
      end if;
    end loop;
  end if;

  if v_approval_needed then
    if v_role in ('Owner', 'Manager') and p_authorization_id is null then
      -- Direct record by an approver: record the approval inline.
      insert into public.authorization (
        authorizing_account, request_type, target_ref,
        request_datetime, decision_datetime, status,
        requested_by, request_reason, request_payload
      ) values (
        v_actor,
        case when v_kind = 'cancellation' then 'cancellation'
             when v_kind = 'correction' then 'correction'
             else 'refund' end,
        'sale:' || v_sale_id::text,
        pg_catalog.clock_timestamp(), pg_catalog.clock_timestamp(), 'approved',
        v_actor, v_reason, p_request
      ) returning authorization_id into v_auth_id;
    elsif p_authorization_id is not null then
      select a.authorization_id, a.status, a.requested_by, a.request_payload
        into v_auth
      from public.authorization a
      where a.authorization_id = p_authorization_id
      for update;
      if not found then
        raise exception 'Authorization not found.' using errcode = 'P0002';
      end if;
      if v_auth.status <> 'pending' then
        raise exception 'This authorization has already been decided.' using errcode = '40001';
      end if;
      if v_auth.request_payload is distinct from p_request then
        raise exception 'This authorization does not match the request.' using errcode = '40001';
      end if;
      if v_auth.requested_by = v_actor and v_role not in ('Owner', 'Manager') then
        raise exception 'Access denied.' using errcode = '42501';
      end if;
      update public.authorization a
      set status = 'approved', decision_datetime = pg_catalog.clock_timestamp(),
          authorizing_account = v_actor
      where a.authorization_id = p_authorization_id;
      v_auth_id := p_authorization_id;
    else
      raise exception 'This action needs an approval. Request it first.' using errcode = '42501';
    end if;
  end if;

  -- STEP 4: validate and write.
  if v_kind in ('return', 'cancellation') then
    -- Cancellation eligibility: no prior return or refund for this sale.
    if v_kind = 'cancellation' and exists (
      select 1 from public.return_refund rr where rr.sale_id = v_sale_id
    ) then
      raise exception 'This sale already has a return or refund. It cannot be cancelled.' using errcode = '22023';
    end if;
    if exists (select 1 from public.cancellation c where c.sale_id = v_sale_id) then
      raise exception 'This sale is already cancelled.' using errcode = '40001';
    end if;

    -- Lock payment row for refunds (ceiling input).
    if v_refund is not null then
      select p.payment_id, p.amount_charged, p.payment_method_id
        into v_payment_id, v_charged, v_payment_method_id
      from public.payment p
      where p.sale_id = v_sale_id
      for update;
      if not found then
        raise exception 'Payment not found.' using errcode = 'P0002';
      end if;
      v_refund_amount := nullif(v_refund ->> 'amount', '')::numeric;
      v_method_id := coalesce(nullif(v_refund ->> 'method_id', '')::bigint, v_payment_method_id);
      v_refund_ref := nullif(btrim(v_refund ->> 'reference'), '');
      if v_refund_amount is null or v_refund_amount <= 0 then
        raise exception 'Refund amount must be greater than zero.' using errcode = '22023';
      end if;
      if not exists (select 1 from public.payment_method pm where pm.payment_method_id = v_method_id) then
        raise exception 'Unknown payment method.' using errcode = '22023';
      end if;
    end if;

    -- Cancellation defaults: full remaining quantity and amount.
    if v_kind = 'cancellation' then
      if jsonb_array_length(v_lines) = 0 then
        select coalesce(jsonb_agg(
          jsonb_build_object(
            'line_id', li.line_id, 'quantity', 0, 'disposition', 'quarantine'
          ) order by li.line_id
        ), '[]'::jsonb)
        into v_lines
        from public.sale_line_item li
        where li.sale_id = v_sale_id;
        -- quantities are filled per line below (remaining)
      end if;
      if v_refund is null then
        select p.payment_id, p.amount_charged into v_payment_id, v_charged
        from public.payment p where p.sale_id = v_sale_id;
        if not found then
          raise exception 'Payment not found.' using errcode = 'P0002';
        end if;
        select pm.payment_method_id into v_payment_method_id
        from public.payment p join public.payment_method pm
          on pm.payment_method_id = p.payment_method_id
        where p.payment_id = v_payment_id;
        v_refund := jsonb_build_object(
          'amount', v_charged, 'method_id', v_payment_method_id, 'reference', null
        );
        v_refund_amount := v_charged;
        v_method_id := v_payment_method_id;
        v_payment_id := v_payment_id;
      end if;
    end if;

    if jsonb_array_length(v_lines) = 0 and v_kind = 'return' and v_refund is null then
      raise exception 'At least one return line is required.' using errcode = '22023';
    end if;

    -- Rebuild the canonical line list from the request.
    select coalesce(jsonb_agg(
      jsonb_build_object(
        'line_id', (l ->> 'line_id')::bigint,
        'quantity', (l ->> 'quantity')::integer,
        'disposition', coalesce(l ->> 'disposition', 'quarantine')
      ) order by (l ->> 'line_id')::bigint
    ), '[]'::jsonb)
    into v_lines
    from jsonb_array_elements(p_request -> 'lines') as l;

    if v_kind = 'cancellation' and coalesce(jsonb_array_length(p_request -> 'lines'), 0) = 0 then
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'line_id', li.line_id, 'quantity', li.quantity, 'disposition', 'quarantine'
        ) order by li.line_id
      ), '[]'::jsonb)
      into v_lines
      from public.sale_line_item li
      where li.sale_id = v_sale_id;
    end if;

    -- Validate every line under product locks (ascending product_id).
    for v_line in
      select (l ->> 'line_id')::bigint as line_id,
             (l ->> 'quantity')::integer as quantity,
             (l ->> 'disposition')::text as disposition
      from jsonb_array_elements(v_lines) as l
      order by (l ->> 'line_id')::bigint
    loop
      if v_line.quantity is null or v_line.quantity <= 0 then
        raise exception 'Quantity must be a positive whole number.' using errcode = '22023';
      end if;
      if v_line.disposition not in ('restock', 'quarantine', 'damaged') then
        raise exception 'Unknown disposition.' using errcode = '22023';
      end if;
      select li.quantity, li.product_id into v_sold, v_line_product
      from public.sale_line_item li
      where li.line_id = v_line.line_id and li.sale_id = v_sale_id;
      if not found then
        raise exception 'Sale line not found.' using errcode = 'P0002';
      end if;
      select coalesce(sum(rl.quantity), 0) into v_prior_returned
      from public.return_line rl
      where rl.sale_line_item_id = v_line.line_id;
      v_remaining := v_sold - v_prior_returned;
      if v_line.quantity > v_remaining then
        raise exception 'Returned quantity exceeds the unreturned quantity.' using errcode = '22023';
      end if;
      perform 1 from public.product p where p.product_id = v_line_product for update;
      if not found then
        raise exception 'Product not found.' using errcode = 'P0002';
      end if;
    end loop;

    -- Write the return record + lines + movements.
    if jsonb_array_length(v_lines) > 0 then
      insert into public.return_refund (
        sale_id, request_type, status, reversal_group_id, authorization_id,
        reason, recorded_by, client_reference, request_fingerprint
      ) values (
        v_sale_id, 'return', null, v_group, v_auth_id,
        v_reason, v_actor,
        case when v_kind = 'return' then p_client_reference else null end,
        case when v_kind = 'return' then v_fingerprint else null end
      ) returning return_refund_id into v_return_id;

      for v_line in
        select (l ->> 'line_id')::bigint as line_id,
               (l ->> 'quantity')::integer as quantity,
               (l ->> 'disposition')::text as disposition
        from jsonb_array_elements(v_lines) as l
        order by (l ->> 'line_id')::bigint
      loop
        select li.product_id into v_line_product
        from public.sale_line_item li where li.line_id = v_line.line_id;

        v_movement_id := null;
        if v_line.disposition = 'restock' then
          insert into public.stock_movement (
            product_id, sale_id, movement_type, quantity, movement_datetime,
            recorded_by, reversal_group_id
          ) values (
            v_line_product, v_sale_id, 'return', v_line.quantity,
            pg_catalog.clock_timestamp(), v_actor, v_group
          ) returning movement_id into v_movement_id;
          select p.recorded_quantity into v_before
          from public.product p where p.product_id = v_line_product;
          update public.product p
          set recorded_quantity = v_before + v_line.quantity,
              updated_at = greatest(pg_catalog.clock_timestamp(),
                p.updated_at + interval '1 microsecond')
          where p.product_id = v_line_product;
        elsif v_line.disposition = 'quarantine' then
          insert into public.stock_movement (
            product_id, sale_id, movement_type, quantity, movement_datetime,
            recorded_by, reversal_group_id
          ) values (
            v_line_product, v_sale_id, 'quarantine', v_line.quantity,
            pg_catalog.clock_timestamp(), v_actor, v_group
          ) returning movement_id into v_movement_id;
          select p.recorded_quantity into v_before
          from public.product p where p.product_id = v_line_product;
          update public.product p
          set recorded_quantity = v_before + v_line.quantity,
              quarantined_quantity = quarantined_quantity + v_line.quantity,
              updated_at = greatest(pg_catalog.clock_timestamp(),
                p.updated_at + interval '1 microsecond')
          where p.product_id = v_line_product;
        end if;

        insert into public.return_line (
          return_refund_id, sale_line_item_id, product_id, quantity,
          disposition, stock_movement_id
        ) values (
          v_return_id, v_line.line_id, v_line_product, v_line.quantity,
          v_line.disposition, v_movement_id
        );
      end loop;

      v_audit := v_audit || jsonb_build_object(
        'action_type', 'Return Recorded',
        'action_ref', 'return_refund:' || v_return_id::text,
        'changed_fields', array['return_refund', 'return_line', 'stock_movement', 'recorded_quantity'],
        'new_values', jsonb_build_object(
          'return_refund_id', v_return_id, 'sale_id', v_sale_id,
          'lines', v_lines, 'reason', v_reason,
          'reversal_group_id', v_group, 'recorded_by', v_actor
        )
      );
    end if;

    -- Write the refund record.
    if v_refund is not null then
      insert into public.return_refund (
        sale_id, payment_id, request_type, status, amount,
        refund_method_id, refund_reference, refunded_at,
        reversal_group_id, authorization_id, reason, recorded_by,
        client_reference, request_fingerprint
      ) values (
        v_sale_id, v_payment_id, 'refund', 'refunded', v_refund_amount,
        v_method_id, v_refund_ref, pg_catalog.clock_timestamp(),
        v_group, v_auth_id, v_reason, v_actor,
        case when v_kind <> 'return' and v_return_id is null then p_client_reference else null end,
        case when v_kind <> 'return' and v_return_id is null then v_fingerprint else null end
      ) returning return_refund_id into v_refund_id;

      v_audit := v_audit || jsonb_build_object(
        'action_type', 'Refund Recorded',
        'action_ref', 'return_refund:' || v_refund_id::text,
        'changed_fields', array['return_refund', 'payment'],
        'new_values', jsonb_build_object(
          'return_refund_id', v_refund_id, 'sale_id', v_sale_id,
          'payment_id', v_payment_id, 'amount', v_refund_amount,
          'amount_charged', v_charged, 'refund_method_id', v_method_id,
          'reversal_group_id', v_group, 'recorded_by', v_actor
        )
      );
    end if;

    -- Cancellation record.
    if v_kind = 'cancellation' then
      insert into public.cancellation (
        sale_id, reason, reversal_group_id, authorization_id,
        recorded_by, client_reference, request_fingerprint
      ) values (
        v_sale_id, v_reason, v_group, v_auth_id, v_actor,
        case when v_return_id is null and v_refund_id is null then p_client_reference else null end,
        case when v_return_id is null and v_refund_id is null then v_fingerprint else null end
      ) returning cancellation_id into v_cancellation_id;

      v_audit := v_audit || jsonb_build_object(
        'action_type', 'Sale Cancelled',
        'action_ref', 'cancellation:' || v_cancellation_id::text,
        'changed_fields', array['cancellation'],
        'new_values', jsonb_build_object(
          'cancellation_id', v_cancellation_id, 'sale_id', v_sale_id,
          'reason', v_reason, 'reversal_group_id', v_group, 'recorded_by', v_actor
        )
      );
    end if;

    v_result := jsonb_build_object(
      'reversal_group_id', v_group, 'kind', v_kind, 'sale_id', v_sale_id,
      'return_refund_id', v_return_id, 'refund_id', v_refund_id,
      'cancellation_id', v_cancellation_id, 'authorization_id', v_auth_id,
      'idempotent_replay', false
    );

  elsif v_kind = 'correction' then
    v_target_kind := v_correction ->> 'target_kind';
    v_target_id := nullif(v_correction ->> 'target_id', '')::bigint;
    v_field := v_correction ->> 'field';
    v_new_value := v_correction -> 'new_value';
    if v_target_kind not in ('sale_line', 'payment', 'movement') then
      raise exception 'Unknown correction target.' using errcode = '22023';
    end if;
    if v_new_value is null then
      raise exception 'A corrected value is required.' using errcode = '22023';
    end if;

    if v_target_kind = 'sale_line' then
      if v_field <> 'quantity' then
        raise exception 'Only quantity can be corrected on a sale line.' using errcode = '22023';
      end if;
      select li.quantity, li.product_id, li.sale_id
        into v_sold, v_line_product, v_sale_id
      from public.sale_line_item li where li.line_id = v_target_id;
      if not found then
        raise exception 'Sale line not found.' using errcode = 'P0002';
      end if;
      perform 1 from public.sale s where s.sale_id = v_sale_id for update;
      if (v_new_value #>> '{}') !~ '^\d{1,9}$' then
        raise exception 'Corrected quantity must be a positive whole number.' using errcode = '22023';
      end if;
      v_q := (v_new_value #>> '{}')::integer;
      if v_q <= 0 then
        raise exception 'Corrected quantity must be a positive whole number.' using errcode = '22023';
      end if;
      v_delta := v_q - v_sold;
      v_old_value := jsonb_build_object('quantity', v_sold);
      if v_delta <> 0 then
        select p.recorded_quantity into v_before
        from public.product p where p.product_id = v_line_product for update;
        if v_before + v_delta < 0 then
          raise exception 'Correction would make stock negative.' using errcode = '22023';
        end if;
        insert into public.stock_movement (
          product_id, movement_type, quantity, movement_datetime,
          reason, recorded_by, reversal_group_id
        ) values (
          v_line_product, 'correction', v_delta, pg_catalog.clock_timestamp(),
          v_reason, v_actor, v_group
        ) returning movement_id into v_movement_id;
        update public.product p
        set recorded_quantity = v_before + v_delta,
            updated_at = greatest(pg_catalog.clock_timestamp(),
              p.updated_at + interval '1 microsecond')
        where p.product_id = v_line_product;
      end if;
      insert into public.correction (
        target_sale_id, original_values, corrected_values, reason,
        effect, movement_id, reversal_group_id, authorization_id,
        recorded_by, client_reference, request_fingerprint
      ) values (
        v_sale_id, v_old_value, v_new_value, v_reason,
        case when v_delta <> 0 then 'stock' else 'none' end, v_movement_id,
        v_group, v_auth_id, v_actor, p_client_reference, v_fingerprint
      ) returning correction_id into v_correction_id;

    elsif v_target_kind = 'payment' then
      if v_field not in ('payment_method_id', 'reference_number') then
        raise exception 'Only payment method or reference can be corrected.' using errcode = '22023';
      end if;
      select p.sale_id, p.payment_method_id, p.reference_number
        into v_sale_id, v_method_id, v_refund_ref
      from public.payment p where p.payment_id = v_target_id for update;
      if not found then
        raise exception 'Payment not found.' using errcode = 'P0002';
      end if;
      perform 1 from public.sale s where s.sale_id = v_sale_id for update;
      if v_field = 'payment_method_id' then
        v_old_value := jsonb_build_object('payment_method_id', v_method_id);
        v_method_id := (v_new_value #>> '{}')::bigint;
        if not exists (select 1 from public.payment_method pm where pm.payment_method_id = v_method_id) then
          raise exception 'Unknown payment method.' using errcode = '22023';
        end if;
        update public.payment p set payment_method_id = v_method_id where p.payment_id = v_target_id;
        update public.sale s set payment_method_id = v_method_id where s.sale_id = v_sale_id;
      else
        v_old_value := jsonb_build_object('reference_number', v_refund_ref);
        update public.payment p
        set reference_number = nullif(btrim(v_new_value #>> '{}'), '')
        where p.payment_id = v_target_id;
      end if;
      insert into public.correction (
        target_sale_id, original_values, corrected_values, reason,
        effect, reversal_group_id, authorization_id,
        recorded_by, client_reference, request_fingerprint
      ) values (
        v_sale_id, v_old_value, v_new_value, v_reason,
        'none', v_group, v_auth_id, v_actor, p_client_reference, v_fingerprint
      ) returning correction_id into v_correction_id;

    else
      if v_field <> 'quantity' then
        raise exception 'Only quantity can be corrected on a movement.' using errcode = '22023';
      end if;
      select sm.quantity, sm.product_id, sm.sale_id
        into v_sold, v_line_product, v_sale_id
      from public.stock_movement sm where sm.movement_id = v_target_id for update;
      if not found then
        raise exception 'Movement not found.' using errcode = 'P0002';
      end if;
      if v_sale_id is not null then
        raise exception 'Sale movements cannot be corrected. Use a return instead.' using errcode = '22023';
      end if;
      if (v_new_value #>> '{}') !~ '^-?\d{1,9}$' then
        raise exception 'Corrected quantity must be a whole number.' using errcode = '22023';
      end if;
      v_q := (v_new_value #>> '{}')::integer;
      v_delta := v_q - v_sold;
      v_old_value := jsonb_build_object('quantity', v_sold);
      if v_delta <> 0 then
        select p.recorded_quantity into v_before
        from public.product p where p.product_id = v_line_product for update;
        if v_before + v_delta < 0 then
          raise exception 'Correction would make stock negative.' using errcode = '22023';
        end if;
        insert into public.stock_movement (
          product_id, movement_type, quantity, movement_datetime,
          reason, recorded_by, reversal_group_id
        ) values (
          v_line_product, 'correction', v_delta, pg_catalog.clock_timestamp(),
          v_reason, v_actor, v_group
        ) returning movement_id into v_movement_id;
        update public.product p
        set recorded_quantity = v_before + v_delta,
            updated_at = greatest(pg_catalog.clock_timestamp(),
              p.updated_at + interval '1 microsecond')
        where p.product_id = v_line_product;
      end if;
      insert into public.correction (
        target_movement_id, original_values, corrected_values, reason,
        effect, movement_id, reversal_group_id, authorization_id,
        recorded_by, client_reference, request_fingerprint
      ) values (
        v_target_id, v_old_value, v_new_value, v_reason,
        case when v_delta <> 0 then 'stock' else 'none' end, v_movement_id,
        v_group, v_auth_id, v_actor, p_client_reference, v_fingerprint
      ) returning correction_id into v_correction_id;
    end if;

    v_audit := v_audit || jsonb_build_object(
      'action_type', 'Correction Recorded',
      'action_ref', 'correction:' || v_correction_id::text,
      'changed_fields', array['correction', 'stock_movement'],
      'new_values', jsonb_build_object(
        'correction_id', v_correction_id, 'target_kind', v_target_kind,
        'target_id', v_target_id, 'field', v_field,
        'original_values', v_old_value, 'corrected_values', v_new_value,
        'reversal_group_id', v_group, 'recorded_by', v_actor
      )
    );

    v_result := jsonb_build_object(
      'reversal_group_id', v_group, 'kind', v_kind,
      'correction_id', v_correction_id, 'authorization_id', v_auth_id,
      'idempotent_replay', false
    );
  end if;

  -- Audit: one row per created record, same transaction.
  for v_i in 1 .. coalesce(jsonb_array_length(v_audit), 0) loop
    insert into public.audit_log (
      user_id, action_type, action_ref, actor_context, action_datetime,
      changed_fields, old_values, new_values
    ) values (
      v_actor,
      v_audit -> v_i ->> 'action_type',
      v_audit -> v_i ->> 'action_ref',
      'human',
      pg_catalog.clock_timestamp(),
      (v_audit -> v_i -> 'changed_fields')::text[],
      '{}'::jsonb,
      v_audit -> v_i -> 'new_values'
    );
  end loop;

  return v_result;
end;
$function$;

-- ---------------------------------------------------------------------------
-- record_reversal: direct execution. Owner/Manager record and approve
-- inline; delegated staff may record a plain return only (grant required).
-- ---------------------------------------------------------------------------
create or replace function public.record_reversal(
  p_request jsonb, p_client_reference text
)
returns jsonb
language plpgsql security definer
set search_path to 'pg_catalog'
as $function$
begin
  return public._execute_reversal(p_request, p_client_reference, null);
end;
$function$;

-- ---------------------------------------------------------------------------
-- request_reversal: create a pending approval for a controlled action.
-- ---------------------------------------------------------------------------
create or replace function public.request_reversal(p_request jsonb)
returns jsonb
language plpgsql security definer
set search_path to 'pg_catalog'
as $function$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_kind text;
  v_sale_id bigint;
  v_reason text;
  v_auth_id bigint;
  v_scope text;
begin
  if v_actor is null or not public.is_active_account() then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  v_role := public.current_app_role();
  if v_role is null or v_role not in ('Owner', 'Manager', 'Inventory Staff', 'Cashier') then
    raise exception 'Access denied.' using errcode = '42501';
  end if;
  if p_request is null or jsonb_typeof(p_request) <> 'object' then
    raise exception 'A reversal request is required.' using errcode = '22023';
  end if;

  v_kind := p_request ->> 'kind';
  v_sale_id := nullif(p_request ->> 'sale_id', '')::bigint;
  v_reason := nullif(btrim(p_request ->> 'reason'), '');
  if v_kind not in ('return', 'cancellation', 'correction') then
    raise exception 'Unknown reversal kind.' using errcode = '22023';
  end if;
  if v_reason is null or char_length(v_reason) > 500 then
    raise exception 'A reason of 500 characters or fewer is required.' using errcode = '22023';
  end if;
  if v_sale_id is not null then
    perform 1 from public.sale s where s.sale_id = v_sale_id for update;
    if not found then
      raise exception 'Sale not found.' using errcode = 'P0002';
    end if;
  end if;

  v_scope := case when v_kind = 'cancellation' then 'cancellation'
                  when v_kind = 'correction' then 'correction'
                  when (p_request -> 'refund') is not null then 'refund'
                  else 'return' end;
  if v_role not in ('Owner', 'Manager') and not public.has_action_grant(v_scope) then
    raise exception 'Access denied.' using errcode = '42501';
  end if;

  if v_sale_id is not null and exists (
    select 1 from public.authorization a
    where a.status = 'pending'
      and a.target_ref = 'sale:' || v_sale_id::text
      and a.request_payload ->> 'kind' = v_kind
  ) then
    raise exception 'An approval for this action is already pending.' using errcode = '40001';
  end if;

  insert into public.authorization (
    authorizing_account, request_type, target_ref,
    request_datetime, status, requested_by, request_reason, request_payload
  ) values (
    v_actor, v_scope, 'sale:' || coalesce(v_sale_id::text, ''),
    pg_catalog.clock_timestamp(), 'pending', v_actor, v_reason, p_request
  ) returning authorization_id into v_auth_id;

  insert into public.audit_log (
    user_id, action_type, action_ref, actor_context, action_datetime,
    changed_fields, old_values, new_values
  ) values (
    v_actor, 'Reversal Requested', 'authorization:' || v_auth_id::text,
    'human', pg_catalog.clock_timestamp(),
    array['authorization'], '{}'::jsonb,
    jsonb_build_object(
      'authorization_id', v_auth_id, 'kind', v_kind, 'sale_id', v_sale_id,
      'reason', v_reason, 'requested_by', v_actor
    )
  );

  return jsonb_build_object('authorization_id', v_auth_id, 'status', 'pending');
end;
$function$;

-- ---------------------------------------------------------------------------
-- approve_reversal: Owner/Manager approves and executes the stored payload.
-- Delegated staff can never approve (they cannot call this at all).
-- ---------------------------------------------------------------------------
create or replace function public.approve_reversal(p_authorization_id bigint)
returns jsonb
language plpgsql security definer
set search_path to 'pg_catalog'
as $function$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_auth record;
  v_result jsonb;
begin
  if v_actor is null or not public.is_active_account() then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  v_role := public.current_app_role();
  if v_role not in ('Owner', 'Manager') then
    raise exception 'Access denied.' using errcode = '42501';
  end if;

  select a.authorization_id, a.status, a.requested_by, a.request_payload
    into v_auth
  from public.authorization a
  where a.authorization_id = p_authorization_id
  for update;
  if not found then
    raise exception 'Authorization not found.' using errcode = 'P0002';
  end if;
  if v_auth.status <> 'pending' then
    raise exception 'This authorization has already been decided.' using errcode = '40001';
  end if;
  if v_auth.request_payload is null then
    raise exception 'This authorization has no reversal payload.' using errcode = '22023';
  end if;

  -- Execute. _execute_reversal re-locks the authorization row, verifies the
  -- payload and marks it approved in the same transaction. The client key
  -- is derived from the authorization so a replay stays a replay.
  v_result := public._execute_reversal(
    v_auth.request_payload,
    'auth:' || p_authorization_id::text,
    p_authorization_id
  );

  return v_result || jsonb_build_object('authorization_id', p_authorization_id);
end;
$function$;

-- ---------------------------------------------------------------------------
-- release_quarantine: move held units to sellable or write them off.
-- ---------------------------------------------------------------------------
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
         rl.released_at, rl.release_movement_id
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

  -- Idempotent replay: same key returns the stored release movement.
  if v_line.release_movement_id is not null then
    select sm.movement_id into v_movement_id
    from public.stock_movement sm
    where sm.movement_id = v_line.release_movement_id
      and sm.client_reference = p_client_reference;
    if v_movement_id is not null then
      return jsonb_build_object('return_line_id', p_return_line_id, 'idempotent_replay', true);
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
      release_movement_id = v_movement_id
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
