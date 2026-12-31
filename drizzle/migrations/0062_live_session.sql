-- Live Session: one teacher and one student on the same question screen.
-- live_events is the record. Both laptops, and the saved session on the
-- student's page, replay it. Nothing here touches attempts or any other table.
create table public.live_sessions (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid references auth.users(id) on delete set null,
  student_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'waiting' check (status in ('waiting', 'live', 'ended')),
  rev integer not null default 0,
  created_at timestamptz not null default now(),
  joined_at timestamptz,
  ended_at timestamptz
);
--> statement-breakpoint
create unique index live_sessions_one_open on public.live_sessions (student_id) where status <> 'ended';
--> statement-breakpoint
create index live_sessions_student_idx on public.live_sessions (student_id, created_at desc);
--> statement-breakpoint
create table public.live_events (
  session_id uuid not null references public.live_sessions(id) on delete cascade,
  rev integer not null,
  -- The sender's own id for the action, so a repeated send is saved once.
  cid uuid not null,
  side text not null check (side in ('t', 's')),
  at timestamptz not null,
  body jsonb not null,
  primary key (session_id, rev),
  unique (session_id, cid)
);
--> statement-breakpoint
alter table public.live_sessions enable row level security;
--> statement-breakpoint
alter table public.live_events enable row level security;
--> statement-breakpoint
revoke all on public.live_sessions, public.live_events from public, anon, authenticated;
--> statement-breakpoint
-- Students reach a session only through the functions below, which hide the
-- teacher's note and line-up. Writes go through the functions for everyone.
grant select on public.live_sessions, public.live_events to authenticated;
--> statement-breakpoint
create policy live_sessions_teacher_read on public.live_sessions
  for select to authenticated using (public.has_role((select auth.uid()), 'admin'));
--> statement-breakpoint
create policy live_events_teacher_read on public.live_events
  for select to authenticated using (public.has_role((select auth.uid()), 'admin'));
--> statement-breakpoint
-- 't', 's', or null for anyone who does not belong in this session.
create function public.live_side(p_session uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when s.teacher_id = auth.uid() and public.has_role(auth.uid(), 'admin') then 't'
    when s.student_id = auth.uid() and exists (
      select 1 from public.profiles p where p.class_id = s.student_id::text and p.archived_at is null
    ) then 's'
  end
  from public.live_sessions s where s.id = p_session
$$;
--> statement-breakpoint
create function public.is_live_participant(p_session uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.live_side(p_session) is not null
    and exists (select 1 from public.live_sessions s where s.id = p_session and s.status <> 'ended')
$$;
--> statement-breakpoint
-- One saved action as a reader may see it. A student gets a blank in place of
-- the teacher's private ones, so the numbering has no holes.
create function public.live_row(p_event public.live_events, p_side text) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('rev', p_event.rev, 'cid', p_event.cid, 'by', p_event.side,
    'at', floor(extract(epoch from p_event.at) * 1000),
    'body', case when p_side is distinct from 't' and p_event.body->>'k' in ('note', 'queue')
      then '{"k":"private"}'::jsonb else p_event.body end)
$$;
--> statement-breakpoint
create function public.live_start(p_student uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  open_session public.live_sessions%rowtype;
  new_id uuid;
begin
  if me is null or not public.has_role(me, 'admin') then
    raise exception 'Only the teacher can start a live session' using errcode = '42501';
  end if;
  if p_student is null or p_student = me or not exists (
    select 1 from public.profiles p where p.class_id = p_student::text and p.archived_at is null
  ) then
    raise exception 'Choose an active student' using errcode = '22023';
  end if;
  insert into public.live_sessions (teacher_id, student_id) values (me, p_student)
    on conflict (student_id) where status <> 'ended' do nothing returning id into new_id;
  if new_id is null then
    select * into open_session from public.live_sessions s where s.student_id = p_student and s.status <> 'ended';
    if open_session.teacher_id is distinct from me then
      raise exception 'This student is already in a live session' using errcode = '55000';
    end if;
    return open_session.id;
  end if;
  perform realtime.send(jsonb_build_object('session', new_id), 'live', 'user:' || p_student, true);
  return new_id;
end
$$;
--> statement-breakpoint
-- The signed-in student's open session, for the Join bar and the /live link.
create function public.live_mine() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'status', s.status)
  from public.live_sessions s
  where s.student_id = auth.uid() and s.status <> 'ended' and public.live_side(s.id) = 's'
$$;
--> statement-breakpoint
create function public.live_state(p_session uuid, p_after integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  my_side text := public.live_side(p_session);
begin
  if my_side is null then
    raise exception 'This live session is not yours' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object('id', s.id, 'student', s.student_id, 'status', s.status, 'side', my_side, 'rev', s.rev,
      'now', floor(extract(epoch from clock_timestamp()) * 1000),
      'rows', coalesce((select jsonb_agg(public.live_row(e, my_side) order by e.rev)
        from public.live_events e where e.session_id = s.id and e.rev > p_after), '[]'::jsonb))
    from public.live_sessions s where s.id = p_session);
end
$$;
--> statement-breakpoint
-- Save a run of actions in order, number them, and send them to both laptops.
-- Each is {cid, ago, body}; ago is how many milliseconds ago it happened, for
-- work done while the connection was down.
create function public.live_act(p_session uuid, p_events jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  my_side text := public.live_side(p_session);
  session_row public.live_sessions%rowtype;
  item jsonb;
  kind text;
  saved public.live_events%rowtype;
  last_at timestamptz;
  stamp timestamptz;
  mine jsonb := '[]';
  fresh jsonb := '[]';
begin
  if my_side is null then
    raise exception 'This live session is not yours' using errcode = '42501';
  end if;
  if coalesce(jsonb_typeof(p_events), '') <> 'array' or jsonb_array_length(p_events) not between 1 and 20 then
    raise exception 'Send between 1 and 20 actions' using errcode = '22023';
  end if;
  select * into session_row from public.live_sessions s where s.id = p_session for update;
  select max(e.at) into last_at from public.live_events e where e.session_id = p_session;

  for item in select value from jsonb_array_elements(p_events) loop
    select * into saved from public.live_events e where e.session_id = p_session and e.cid = (item->>'cid')::uuid;
    if found then
      mine := mine || public.live_row(saved, my_side);
      continue;
    end if;
    kind := item->'body'->>'k';
    if kind is null or octet_length((item->'body')::text) > 8000 or not (case my_side
      when 's' then kind in ('join', 'pick', 'out', 'flag', 'ink', 'send', 'reply')
      else kind in ('open', 'limit', 'more', 'hold', 'hide', 'said', 'again', 'show', 'why', 'ink',
        'card', 'row', 'lit', 'own', 'wide', 'queue', 'note', 'end') end) then
      raise exception 'That action is not allowed' using errcode = '22023';
    end if;
    -- After the end, only the teacher's own note can still change.
    if session_row.status = 'ended' and kind <> 'note' then
      raise exception 'This live session has ended' using errcode = '55000';
    end if;
    if kind = 'join' and session_row.status = 'live' then
      continue;
    end if;
    if kind = 'join' then
      session_row.status := 'live';
      session_row.joined_at := clock_timestamp();
    elsif kind = 'end' then
      session_row.status := 'ended';
      session_row.ended_at := clock_timestamp();
    end if;
    -- The server keeps the time, and time never runs backwards.
    stamp := greatest(last_at, clock_timestamp()
      - make_interval(secs => least(greatest(coalesce((item->>'ago')::numeric, 0), 0), 600000)::double precision / 1000));
    last_at := stamp;
    session_row.rev := session_row.rev + 1;
    insert into public.live_events (session_id, rev, cid, side, at, body)
      values (p_session, session_row.rev, (item->>'cid')::uuid, my_side, stamp, item->'body') returning * into saved;
    mine := mine || public.live_row(saved, my_side);
    fresh := fresh || public.live_row(saved, 's');
  end loop;

  update public.live_sessions s set rev = session_row.rev, status = session_row.status,
    joined_at = session_row.joined_at, ended_at = session_row.ended_at where s.id = p_session;
  if jsonb_array_length(fresh) > 0 then
    -- A failed broadcast only warns, so each laptop also re-reads on a timer.
    perform realtime.send(jsonb_build_object('rows', fresh), 'rows', 'live:' || p_session, true);
    if session_row.status = 'ended' then
      perform realtime.send(jsonb_build_object('session', null), 'live', 'user:' || session_row.student_id, true);
    end if;
  end if;
  return jsonb_build_object('rev', session_row.rev, 'now', floor(extract(epoch from clock_timestamp()) * 1000), 'rows', mine);
end
$$;
--> statement-breakpoint
revoke all on function public.live_side(uuid), public.is_live_participant(uuid), public.live_row(public.live_events, text),
  public.live_start(uuid), public.live_mine(), public.live_state(uuid, integer), public.live_act(uuid, jsonb) from public, anon, authenticated;
--> statement-breakpoint
grant execute on function public.is_live_participant(uuid), public.live_start(uuid), public.live_mine(),
  public.live_state(uuid, integer), public.live_act(uuid, jsonb) to authenticated;
--> statement-breakpoint
-- Two rules added beside the existing conversation:/user: ones, which stay as they are.
create policy live_participants_receive on realtime.messages
  for select to authenticated using (
    case when realtime.topic() ~ '^live:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      then public.is_live_participant(split_part(realtime.topic(), ':', 2)::uuid) else false end
  );
--> statement-breakpoint
-- Presence only ("Joshua is here"). Actions come from live_act, so neither side can fake the other's.
create policy live_participants_presence on realtime.messages
  for insert to authenticated with check (
    extension = 'presence' and
    case when realtime.topic() ~ '^live:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      then public.is_live_participant(split_part(realtime.topic(), ':', 2)::uuid) else false end
  );
