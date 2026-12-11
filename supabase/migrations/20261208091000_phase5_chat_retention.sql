-- =============================================================================
-- Stockwise — Phase 5: multiple AI conversations, per-conversation trash, and
-- 30-day automatic retention (D5-1 + D5-2, approved).
--
-- ADDITIVE plus one constraint replacement:
--   * chat_session.deleted_at (nullable) + partial index  -> trash state
--   * chat_message.session_id FK: ON DELETE RESTRICT -> ON DELETE CASCADE
--     (verified zero orphaned messages in a guard step below; the purge also
--      deletes messages first explicitly, so the behavior is identical either
--      way and CASCADE only guarantees no orphan can outlive its session)
--   * four SECURITY DEFINER RPCs for list/detail/trash/restore (owner-scoped)
--   * one SECURITY DEFINER purge function, NOT executable by clients
--   * one Owner-only operational status function
--   * a daily pg_cron job (03:15 UTC) running the purge
--
-- No existing conversation, message, business row, grant, policy or function is
-- modified. RA-3 (owner-only conversation access) is preserved: every RPC
-- derives ownership from auth.uid() inside a SECURITY DEFINER boundary, so a
-- user cannot read, trash, restore or purge another account's conversation.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Trash state. NULL = active conversation.
-- -----------------------------------------------------------------------------
alter table public.chat_session
  add column if not exists deleted_at timestamptz;

comment on column public.chat_session.deleted_at is
  'Phase 5 (D5-2): set when the owner trashes the conversation. Restorable while deleted_at > now() - interval ''30 days''; the daily purge removes it after that. NULL = active.';

create index if not exists chat_session_deleted_at_idx
  on public.chat_session (deleted_at)
  where deleted_at is not null;

-- -----------------------------------------------------------------------------
-- Guard: no orphaned messages may exist before the FK is tightened.
-- (session_id is NOT NULL + RESTRICT today, so this is defensive evidence.)
-- -----------------------------------------------------------------------------
do $$
declare
  v_orphans bigint;
begin
  select count(*) into v_orphans
  from public.chat_message m
  left join public.chat_session s on s.session_id = m.session_id
  where s.session_id is null;

  if v_orphans > 0 then
    raise exception 'Phase 5 aborted: % orphaned chat_message row(s) exist.', v_orphans
      using errcode = 'P0001';
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Either explicitly delete messages first (the purge does this in the same
-- transaction) or rely on CASCADE: both are safe, and CASCADE additionally
-- makes it impossible for a message to outlive its session.
-- -----------------------------------------------------------------------------
alter table public.chat_message
  drop constraint if exists chat_message_session_id_fkey;

alter table public.chat_message
  add constraint chat_message_session_id_fkey
  foreign key (session_id)
  references public.chat_session (session_id)
  on delete cascade
  on update restrict;

comment on constraint chat_message_session_id_fkey on public.chat_message is
  'Phase 5: ON DELETE CASCADE so a purged session cannot leave orphaned messages. The purge still deletes messages explicitly first (same transaction).';

-- =============================================================================
-- list_chat_conversations()
--
-- Every conversation owned by the caller, active first, then trashed ones
-- (newest trash first), each with its message count and, when trashed, the
-- whole days of retention remaining. Content is never included.
-- =============================================================================
create or replace function public.list_chat_conversations()
returns json
language plpgsql
stable
security definer
set search_path = pg_catalog
as $func$
declare
  v_actor uuid := auth.uid();
  v_rows json;
begin
  if v_actor is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not public.is_active_account() then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(row_to_json(rows) order by rows.sort_trashed, rows.sort_activity desc, rows.session_id desc), '[]'::jsonb)
  into v_rows
  from (
    select
      cs.session_id,
      cs.session_title,
      cs.started_at,
      cs.last_activity_at,
      cs.deleted_at,
      (cs.deleted_at is not null) as trashed,
      (select count(*)::bigint from public.chat_message m where m.session_id = cs.session_id) as message_count,
      case
        when cs.deleted_at is null then null
        else greatest(
          0,
          pg_catalog.ceil(
            extract(epoch from ((cs.deleted_at + interval '30 days') - pg_catalog.now())) / 86400.0
          )::integer
        )
      end as days_remaining,
      (cs.deleted_at is null or cs.deleted_at > pg_catalog.now() - interval '30 days') as restorable,
      case when cs.deleted_at is null then 0 else 1 end as sort_trashed,
      coalesce(cs.last_activity_at, cs.started_at) as sort_activity
    from public.chat_session cs
    where cs.user_id = v_actor
  ) rows;

  return to_json(v_rows);
end;
$func$;

comment on function public.list_chat_conversations() is
  'Phase 5 (D5-1): the caller''s own conversations (active + trash) with retention countdown. Owner-scoped inside SECURITY DEFINER.';

-- =============================================================================
-- get_chat_conversation(p_session_id)
--
-- One owned conversation with its messages. Returns NULL when the id does not
-- belong to the caller (never distinguishes "someone else's" from "missing",
-- so conversation ids cannot be probed).
-- =============================================================================
create or replace function public.get_chat_conversation(p_session_id bigint)
returns json
language plpgsql
stable
security definer
set search_path = pg_catalog
as $func$
declare
  v_actor uuid := auth.uid();
  v_session public.chat_session;
  v_messages json;
begin
  if v_actor is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not public.is_active_account() then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;

  select cs.* into v_session
  from public.chat_session cs
  where cs.session_id = p_session_id
    and cs.user_id = v_actor;

  if not found then
    return null;
  end if;

  select coalesce(jsonb_agg(row_to_json(rows) order by rows.message_id), '[]'::jsonb)
  into v_messages
  from (
    select m.message_id, m.sender_type, m.message_content, m.sent_at
    from public.chat_message m
    where m.session_id = v_session.session_id
    order by m.message_id
    limit 200
  ) rows;

  return jsonb_build_object(
    'session_id', v_session.session_id,
    'session_title', v_session.session_title,
    'started_at', v_session.started_at,
    'last_activity_at', v_session.last_activity_at,
    'deleted_at', v_session.deleted_at,
    'trashed', v_session.deleted_at is not null,
    'restorable',
      case
        when v_session.deleted_at is null then true
        else v_session.deleted_at > pg_catalog.now() - interval '30 days'
      end,
    'days_remaining',
      case
        when v_session.deleted_at is null then null
        else greatest(
          0,
          pg_catalog.ceil(
            extract(epoch from ((v_session.deleted_at + interval '30 days') - pg_catalog.now())) / 86400.0
          )::integer
        )
      end,
    'messages', to_json(v_messages)
  );
end;
$func$;

comment on function public.get_chat_conversation(bigint) is
  'Phase 5: one owned conversation + messages; NULL for unknown or foreign ids (no existence oracle).';

-- =============================================================================
-- create_chat_conversation(p_title)
--
-- Always a NEW conversation — never reuses an existing one (D5-1). Title is a
-- deterministic server-side label; no AI call is made for titles.
-- =============================================================================
create or replace function public.create_chat_conversation(p_title text default null)
returns json
language plpgsql
security definer
set search_path = pg_catalog
as $func$
declare
  v_actor uuid := auth.uid();
  v_title text := nullif(btrim(p_title), '');
  v_id bigint;
begin
  if v_actor is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not public.is_active_account() then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if v_title is not null and char_length(v_title) > 120 then
    raise exception 'Conversation title must be 120 characters or fewer.' using errcode = '22023';
  end if;

  insert into public.chat_session (user_id, session_title, started_at, last_activity_at)
  values (
    v_actor,
    coalesce(v_title, 'New conversation'),
    pg_catalog.clock_timestamp(),
    pg_catalog.clock_timestamp()
  )
  returning session_id into v_id;

  return jsonb_build_object('session_id', v_id, 'session_title', coalesce(v_title, 'New conversation'));
end;
$func$;

comment on function public.create_chat_conversation(text) is
  'Phase 5 (D5-1): creates a distinct conversation for the caller. Never reuses an existing session.';

-- =============================================================================
-- trash_chat(p_session_id)
--
-- Sets deleted_at for one owned conversation. Idempotent: trashing an already
-- trashed conversation returns the existing timestamp unchanged and does not
-- touch any other conversation.
-- =============================================================================
create or replace function public.trash_chat(p_session_id bigint)
returns json
language plpgsql
security definer
set search_path = pg_catalog
as $func$
declare
  v_actor uuid := auth.uid();
  v_deleted_at timestamptz;
  v_title text;
begin
  if v_actor is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not public.is_active_account() then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;

  select cs.deleted_at, cs.session_title into v_deleted_at, v_title
  from public.chat_session cs
  where cs.session_id = p_session_id
    and cs.user_id = v_actor
  for update;

  if not found then
    raise exception 'Conversation not found.' using errcode = 'P0002';
  end if;

  if v_deleted_at is not null then
    return jsonb_build_object(
      'session_id', p_session_id,
      'deleted_at', v_deleted_at,
      'already_trashed', true
    );
  end if;

  update public.chat_session cs
  set deleted_at = pg_catalog.clock_timestamp()
  where cs.session_id = p_session_id
  returning cs.deleted_at into v_deleted_at;

  insert into public.audit_log (
    user_id, action_type, action_ref, actor_context, action_datetime,
    changed_fields, old_values, new_values
  ) values (
    v_actor,
    'Chat Conversation Trashed',
    'chat_session:' || p_session_id::text,
    'human',
    pg_catalog.clock_timestamp(),
    array['chat_session'],
    jsonb_build_object('deleted_at', null),
    jsonb_build_object('session_id', p_session_id, 'session_title', v_title, 'deleted_at', v_deleted_at)
  );

  return jsonb_build_object(
    'session_id', p_session_id,
    'deleted_at', v_deleted_at,
    'already_trashed', false
  );
end;
$func$;

comment on function public.trash_chat(bigint) is
  'Phase 5 (D5-2): owner-only, idempotent trash of ONE conversation. Never purges.';

-- =============================================================================
-- restore_chat(p_session_id)
--
-- Clears deleted_at for one owned conversation while it is still inside the
-- 30-day retention window. Past the window the restore fails closed (22023):
-- the conversation is no longer recoverable even if the purge has not run yet,
-- so the boundary is the same for restore and purge.
-- =============================================================================
create or replace function public.restore_chat(p_session_id bigint)
returns json
language plpgsql
security definer
set search_path = pg_catalog
as $func$
declare
  v_actor uuid := auth.uid();
  v_deleted_at timestamptz;
  v_title text;
begin
  if v_actor is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not public.is_active_account() then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;

  select cs.deleted_at, cs.session_title into v_deleted_at, v_title
  from public.chat_session cs
  where cs.session_id = p_session_id
    and cs.user_id = v_actor
  for update;

  if not found then
    raise exception 'Conversation not found.' using errcode = 'P0002';
  end if;

  if v_deleted_at is null then
    return jsonb_build_object('session_id', p_session_id, 'restored', true, 'already_active', true);
  end if;

  if v_deleted_at <= pg_catalog.now() - interval '30 days' then
    raise exception 'This conversation is past its 30-day retention period and can no longer be restored.'
      using errcode = '22023';
  end if;

  update public.chat_session cs
  set deleted_at = null,
      last_activity_at = coalesce(cs.last_activity_at, pg_catalog.clock_timestamp())
  where cs.session_id = p_session_id;

  insert into public.audit_log (
    user_id, action_type, action_ref, actor_context, action_datetime,
    changed_fields, old_values, new_values
  ) values (
    v_actor,
    'Chat Conversation Restored',
    'chat_session:' || p_session_id::text,
    'human',
    pg_catalog.clock_timestamp(),
    array['chat_session'],
    jsonb_build_object('deleted_at', v_deleted_at),
    jsonb_build_object('session_id', p_session_id, 'session_title', v_title, 'deleted_at', null)
  );

  return jsonb_build_object('session_id', p_session_id, 'restored', true, 'already_active', false);
end;
$func$;

comment on function public.restore_chat(bigint) is
  'Phase 5 (D5-2): owner-only restore inside the 30-day window; fails closed (22023) after it.';

-- =============================================================================
-- purge_expired_chats(p_retention_days)
--
-- Deletes every conversation trashed longer ago than the retention window and
-- all of its messages, in one transaction. Idempotent: a second run with
-- nothing left to remove returns 0 and changes nothing. NOT executable by any
-- client role — only the scheduled job (and the owning server role) may call it.
-- =============================================================================
create or replace function public.purge_expired_chats(p_retention_days integer default 30)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $func$
declare
  v_cutoff timestamptz;
  v_sessions bigint := 0;
  v_messages bigint := 0;
  v_session_ids bigint[];
begin
  if p_retention_days is null or p_retention_days < 1 then
    raise exception 'Retention days must be 1 or more.' using errcode = '22023';
  end if;

  v_cutoff := pg_catalog.now() - make_interval(days => p_retention_days);

  select coalesce(array_agg(cs.session_id), '{}')
  into v_session_ids
  from public.chat_session cs
  where cs.deleted_at is not null
    and cs.deleted_at < v_cutoff;

  if cardinality(v_session_ids) = 0 then
    return jsonb_build_object(
      'cutoff', v_cutoff,
      'purged_sessions', 0,
      'purged_messages', 0
    );
  end if;

  -- Messages first, explicitly (the FK is also ON DELETE CASCADE, so either
  -- order is safe; this keeps the statement self-evident and counted).
  delete from public.chat_message m
  where m.session_id = any (v_session_ids);
  get diagnostics v_messages = row_count;

  delete from public.chat_session cs
  where cs.session_id = any (v_session_ids);
  get diagnostics v_sessions = row_count;

  return jsonb_build_object(
    'cutoff', v_cutoff,
    'purged_sessions', v_sessions,
    'purged_messages', v_messages
  );
end;
$func$;

comment on function public.purge_expired_chats(integer) is
  'Phase 5 (D5-2): deletes conversations trashed longer than the retention window plus their messages. Idempotent. Executable only by the scheduled server-side job (no client grant).';

-- =============================================================================
-- chat_retention_status()
--
-- Owner-only operational evidence: is the scheduler installed, is the daily job
-- configured and active, what did the last runs do, and how much is waiting to
-- be purged. Reads no conversation content.
-- =============================================================================
create or replace function public.chat_retention_status()
returns json
language plpgsql
stable
security definer
set search_path = pg_catalog
as $func$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_job record;
  v_runs json;
begin
  if v_actor is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not public.is_active_account() then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  v_role := public.current_app_role();
  if v_role is distinct from 'Owner' then
    raise exception 'Access denied.' using errcode = '42501';
  end if;

  select j.jobid, j.schedule, j.active, j.command into v_job
  from cron.job j
  where j.jobname = 'stockwise-chat-purge';

  if v_job.jobid is not null then
    select coalesce(jsonb_agg(row_to_json(r) order by r.start_time desc), '[]'::jsonb)
    into v_runs
    from (
      select d.runid, d.status, d.start_time, d.end_time, d.return_message
      from cron.job_run_details d
      where d.jobid = v_job.jobid
      order by d.start_time desc
      limit 5
    ) r;
  else
    v_runs := '[]'::jsonb;
  end if;

  return jsonb_build_object(
    'scheduler_installed', exists (select 1 from pg_extension e where e.extname = 'pg_cron'),
    'job_name', 'stockwise-chat-purge',
    'job_configured', v_job.jobid is not null,
    'job_active', coalesce(v_job.active, false),
    'schedule', v_job.schedule,
    'retention_days', 30,
    'trashed_conversations', (select count(*) from public.chat_session cs where cs.deleted_at is not null),
    'pending_purge', (
      select count(*) from public.chat_session cs
      where cs.deleted_at is not null
        and cs.deleted_at < pg_catalog.now() - interval '30 days'
    ),
    'recent_runs', to_json(v_runs)
  );
end;
$func$;

comment on function public.chat_retention_status() is
  'Phase 5: Owner-only observability for the daily retention job (no conversation content).';

-- -----------------------------------------------------------------------------
-- Privileges. Reads/trash/restore are for signed-in users (ownership is
-- enforced inside each function); purge is server-only.
-- -----------------------------------------------------------------------------
revoke all on function public.list_chat_conversations() from public;
revoke all on function public.get_chat_conversation(bigint) from public;
revoke all on function public.create_chat_conversation(text) from public;
revoke all on function public.trash_chat(bigint) from public;
revoke all on function public.restore_chat(bigint) from public;
revoke all on function public.purge_expired_chats(integer) from public;
revoke all on function public.chat_retention_status() from public;

grant execute on function public.list_chat_conversations() to authenticated;
grant execute on function public.get_chat_conversation(bigint) to authenticated;
grant execute on function public.create_chat_conversation(text) to authenticated;
grant execute on function public.trash_chat(bigint) to authenticated;
grant execute on function public.restore_chat(bigint) to authenticated;
grant execute on function public.chat_retention_status() to authenticated;

-- Purge: no anon / authenticated grant. Only the job owner (postgres) runs it.
grant execute on function public.purge_expired_chats(integer) to service_role;
revoke all on function public.purge_expired_chats(integer) from anon, authenticated;

-- -----------------------------------------------------------------------------
-- Daily schedule (D5-2). 03:15 UTC every day, job owner = migration role.
-- -----------------------------------------------------------------------------
create extension if not exists pg_cron with schema cron;

select cron.unschedule(jobid)
from cron.job
where jobname = 'stockwise-chat-purge';

select cron.schedule(
  'stockwise-chat-purge',
  '15 3 * * *',
  $cron$select public.purge_expired_chats(30);$cron$
);
