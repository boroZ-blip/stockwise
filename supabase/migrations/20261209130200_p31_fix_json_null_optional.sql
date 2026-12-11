-- =============================================================================
-- Stockwise — Phase 3.1 fix: JSON null vs absent optional members.
--
-- `_execute_reversal` rejects a `refund` or `correction` member that is not a
-- JSON object. A caller that sends `"refund": null` (the app's server action
-- does, and JSON.stringify always emits the key) produced jsonb 'null', which
-- is not SQL NULL, so a plain return with no refund failed with 22023.
--
-- Fix: normalise the request at the entry points, so a JSON null optional
-- member is treated exactly like an absent one. The stored payload, the
-- fingerprint and every validation rule are unchanged.
-- =============================================================================

create or replace function public._normalize_reversal_request(p_request jsonb)
returns jsonb
language plpgsql immutable
set search_path to 'pg_catalog'
as $function$
declare
  v_out jsonb := p_request;
begin
  if p_request is null or jsonb_typeof(p_request) <> 'object' then
    return p_request;
  end if;
  if jsonb_typeof(p_request -> 'refund') = 'null' then
    v_out := v_out - 'refund';
  end if;
  if jsonb_typeof(p_request -> 'correction') = 'null' then
    v_out := v_out - 'correction';
  end if;
  return v_out;
end;
$function$;

revoke all on function public._normalize_reversal_request(jsonb) from public;

comment on function public._normalize_reversal_request(jsonb) is
  'Phase 3.1: treats a JSON null optional member (refund, correction) as absent. Internal helper.';

-- ---------------------------------------------------------------------------
-- record_reversal: normalise before executing.
-- ---------------------------------------------------------------------------
create or replace function public.record_reversal(
  p_request jsonb, p_client_reference text
)
returns jsonb
language plpgsql security definer
set search_path to 'pg_catalog'
as $function$
begin
  return public._execute_reversal(
    public._normalize_reversal_request(p_request), p_client_reference, null
  );
end;
$function$;

-- ---------------------------------------------------------------------------
-- request_reversal: normalise before storing the pending payload.
-- ---------------------------------------------------------------------------
create or replace function public.request_reversal(p_request jsonb)
returns jsonb
language plpgsql security definer
set search_path to 'pg_catalog'
as $function$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_request jsonb := public._normalize_reversal_request(p_request);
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
  if v_request is null or jsonb_typeof(v_request) <> 'object' then
    raise exception 'A reversal request is required.' using errcode = '22023';
  end if;

  v_kind := v_request ->> 'kind';
  v_sale_id := nullif(v_request ->> 'sale_id', '')::bigint;
  v_reason := nullif(btrim(v_request ->> 'reason'), '');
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
                  when (v_request -> 'refund') is not null then 'refund'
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
    pg_catalog.clock_timestamp(), 'pending', v_actor, v_reason, v_request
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
-- approve_reversal: normalise the stored payload before executing.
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

  v_result := public._execute_reversal(
    public._normalize_reversal_request(v_auth.request_payload),
    'auth:' || p_authorization_id::text,
    p_authorization_id
  );

  return v_result || jsonb_build_object('authorization_id', p_authorization_id);
end;
$function$;
