-- INACTIVE REVIEW PROPOSAL. Do not add this file to migration metadata or deploy it.
-- Builds on 0062-0064 without editing those migrations.

-- A deleted teacher can no longer be named as created_by on smartboard_sessions.
-- Keep the saved drawing visible to its student in that case.
create or replace function public.live_safety_keep_board(p_session public.live_sessions) returns void
language sql security definer set search_path = '' as $$
  insert into public.smartboard_sessions (id, student_id, created_by, title, excalidraw_scene_json)
  select p_session.id, p_session.student_id, coalesce(p_session.teacher_id, p_session.student_id), 'Live session', jsonb_build_object(
    'elements', jsonb_agg(el order by el->>'index' collate "C", el->>'id' collate "C"),
    'appState', jsonb_build_object('viewBackgroundColor', '#ffffff',
      'scrollX', 80 - min((el->>'x')::numeric), 'scrollY', 120 - min((el->>'y')::numeric)),
    'files', '{}'::jsonb)
  from (
    select distinct on (v->>'id') v as el
    from public.live_events e cross join lateral jsonb_array_elements(e.body->'els') v
    where e.session_id = p_session.id and e.body->>'k' = 'els'
    order by v->>'id', (v->>'version')::numeric desc, (v->>'versionNonce')::numeric, e.rev desc
  ) newest
  where el->>'isDeleted' is distinct from 'true' and not (el->>'type' = 'text' and coalesce(el->>'text', '') = '')
  having count(*) > 0
  on conflict (id) do nothing
$$;
revoke all on function public.live_safety_keep_board(public.live_sessions) from public, anon, authenticated;

-- Stale closure is deliberately on demand. Waiting rooms expire after one hour.
-- A joined room expires four hours after its newest saved event, joined time, or creation time.
create function public.live_safety_close_stale(p_session uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  session_row public.live_sessions%rowtype;
  last_activity timestamptz;
  end_stamp timestamptz := clock_timestamp();
  event_id uuid := gen_random_uuid();
begin
  select * into session_row from public.live_sessions where id = p_session for update;
  if not found or session_row.status = 'ended' then return false; end if;
  select greatest(session_row.created_at, coalesce(session_row.joined_at, session_row.created_at), coalesce(max(e.at), session_row.created_at))
    into last_activity from public.live_events e where e.session_id = p_session;
  if not ((session_row.status = 'waiting' and session_row.created_at <= end_stamp - interval '60 minutes') or
          (session_row.status = 'live' and last_activity <= end_stamp - interval '4 hours')) then return false; end if;

  -- Save the board before appending the server end event. It reads the existing event list.
  perform public.live_safety_keep_board(session_row);
  session_row.rev := session_row.rev + 1;
  insert into public.live_events(session_id, rev, cid, side, at, body)
    values (p_session, session_row.rev, event_id, 't', end_stamp, '{"k":"end"}'::jsonb);
  update public.live_sessions set rev = session_row.rev, status = 'ended', ended_at = end_stamp where id = p_session;
  perform realtime.send(jsonb_build_object('rows', jsonb_build_array(jsonb_build_object(
    'rev', session_row.rev, 'cid', event_id, 'by', 't', 'at', floor(extract(epoch from end_stamp) * 1000), 'body', '{"k":"end"}'::jsonb))),
    'rows', 'live:' || p_session, true);
  perform realtime.send(jsonb_build_object('session', null), 'live', 'user:' || session_row.student_id, true);
  return true;
end
$$;
revoke all on function public.live_safety_close_stale(uuid) from public, anon, authenticated;

-- Preserve the exact current implementations as internal delegates.
alter function public.live_start(uuid) rename to live_start_0062;
alter function public.live_mine() rename to live_mine_0062;
alter function public.live_state(uuid, integer) rename to live_state_0062;
alter function public.live_act(uuid, jsonb) rename to live_act_0064;
revoke all on function public.live_start_0062(uuid), public.live_mine_0062(), public.live_state_0062(uuid, integer), public.live_act_0064(uuid, jsonb) from public, anon, authenticated;

-- Serialize teacher starts. A second student cannot be started by the same teacher
-- while any non-stale room remains open.
create function public.live_start(p_student uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  old_session uuid;
begin
  if me is null or not public.has_role(me, 'admin') then
    raise exception 'Only the teacher can start a live session' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('live_teacher:' || me::text, 0));
  for old_session in select id from public.live_sessions where teacher_id = me and status <> 'ended' loop
    perform public.live_safety_close_stale(old_session);
  end loop;
  if exists (select 1 from public.live_sessions where teacher_id = me and status <> 'ended' and student_id <> p_student) then
    raise exception 'This teacher already has an open live session' using errcode = '55000';
  end if;
  return public.live_start_0062(p_student);
end
$$;

create function public.live_mine() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s uuid;
begin
  if auth.uid() is null then return null; end if;
  for s in select id from public.live_sessions where student_id = auth.uid() and status <> 'ended' loop
    perform public.live_safety_close_stale(s);
  end loop;
  return public.live_mine_0062();
end
$$;

create function public.live_state(p_session uuid, p_after integer default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if public.live_side(p_session) is null then raise exception 'This live session is not yours' using errcode = '42501'; end if;
  perform public.live_safety_close_stale(p_session);
  return public.live_state_0062(p_session, p_after);
end
$$;

create function public.live_act(p_session uuid, p_events jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if public.live_side(p_session) is null then raise exception 'This live session is not yours' using errcode = '42501'; end if;
  if public.live_safety_close_stale(p_session) then
    -- Raising here would roll back the end and board save. A closed reply
    -- explicitly tells the client to keep this batch as unsaved work.
    return jsonb_build_object('closed', true, 'status', 'ended',
      'now', floor(extract(epoch from clock_timestamp()) * 1000),
      'rev', (select rev from public.live_sessions where id = p_session),
      'rows', '[]'::jsonb);
  end if;
  return public.live_act_0064(p_session, p_events);
end
$$;

-- Teachers may inspect their own raw event histories only.
drop policy live_sessions_teacher_read on public.live_sessions;
create policy live_sessions_teacher_read on public.live_sessions for select to authenticated
  using (teacher_id = auth.uid() and public.has_role(auth.uid(), 'admin'));
drop policy live_events_teacher_read on public.live_events;
create policy live_events_teacher_read on public.live_events for select to authenticated
  using (exists (select 1 from public.live_sessions s where s.id = session_id and s.teacher_id = auth.uid())
    and public.has_role(auth.uid(), 'admin'));

-- A narrow history index for a signed-in, active student. The returned list
-- contains no event bodies, teacher notes, line-up, or answer material.
create function public.live_history() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.has_role(auth.uid(), 'admin') or not exists (select 1 from public.profiles p where p.class_id = auth.uid()::text and p.archived_at is null) then
    raise exception 'This student cannot view live history' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'status', s.status, 'created_at', s.created_at,
      'joined_at', s.joined_at, 'ended_at', s.ended_at) order by s.created_at desc)
    from public.live_sessions s where s.student_id = auth.uid() and s.status = 'ended' and s.joined_at is not null
      and public.live_side(s.id) = 's'), '[]'::jsonb);
end
$$;

revoke all on function public.live_start(uuid), public.live_mine(), public.live_state(uuid, integer), public.live_act(uuid, jsonb), public.live_history() from public, anon, authenticated;
grant execute on function public.live_start(uuid), public.live_mine(), public.live_state(uuid, integer), public.live_act(uuid, jsonb), public.live_history() to authenticated;
