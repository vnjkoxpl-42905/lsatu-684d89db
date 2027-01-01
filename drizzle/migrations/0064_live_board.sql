-- Live Session: the shared whiteboard. Each finished drawing is one more action in
-- live_events, so a refresh or a lost connection works as it does for everything else.
-- Ending the session keeps the board with the student's other whiteboards, under the
-- session's own id. No table changes.
create function public.live_keep_board(p_session public.live_sessions) returns void
language sql set search_path = '' as $$
  insert into public.smartboard_sessions (id, student_id, created_by, title, excalidraw_scene_json)
  select p_session.id, p_session.student_id, p_session.teacher_id, 'Live session', jsonb_build_object(
    'elements', jsonb_agg(el order by el->>'index' collate "C", el->>'id' collate "C"),
    -- Opens with the drawing in view, wherever on the board it was made.
    'appState', jsonb_build_object('viewBackgroundColor', '#ffffff',
      'scrollX', 80 - min((el->>'x')::numeric), 'scrollY', 120 - min((el->>'y')::numeric)),
    'files', '{}'::jsonb)
  from (
    -- The newest copy of each drawing, chosen as both laptops choose it.
    select distinct on (v->>'id') v as el
    from public.live_events e cross join lateral jsonb_array_elements(e.body->'els') v
    where e.session_id = p_session.id and e.body->>'k' = 'els'
    order by v->>'id', (v->>'version')::numeric desc, (v->>'versionNonce')::numeric, e.rev desc
  ) newest
  where el->>'isDeleted' is distinct from 'true' and not (el->>'type' = 'text' and coalesce(el->>'text', '') = '')
  having count(*) > 0
  on conflict (id) do nothing
$$;
--> statement-breakpoint
revoke all on function public.live_keep_board(public.live_sessions) from public, anon, authenticated;
--> statement-breakpoint
-- As in 0062, with the board's two actions and the save at the end.
create or replace function public.live_act(p_session uuid, p_events jsonb) returns jsonb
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
    if kind is null or octet_length((item->'body')::text) > (case kind when 'els' then 100000 else 8000 end) or not (case my_side
      when 's' then kind in ('join', 'pick', 'out', 'flag', 'ink', 'send', 'reply', 'els')
      else kind in ('open', 'limit', 'more', 'hold', 'hide', 'said', 'again', 'show', 'why', 'ink',
        'card', 'row', 'lit', 'own', 'wide', 'queue', 'note', 'end', 'board', 'els') end) then
      raise exception 'That action is not allowed' using errcode = '22023';
    end if;
    -- What is drawn on the board is sorted and saved by these, so they must be what they claim.
    if kind = 'els' then
      if jsonb_typeof(item->'body'->'els') is distinct from 'array' or exists (
        select 1 from jsonb_array_elements(item->'body'->'els') v
        where jsonb_typeof(v) is distinct from 'object' or jsonb_typeof(v->'id') is distinct from 'string'
          or jsonb_typeof(v->'version') is distinct from 'number' or jsonb_typeof(v->'versionNonce') is distinct from 'number'
          or jsonb_typeof(v->'x') is distinct from 'number' or jsonb_typeof(v->'y') is distinct from 'number'
          or coalesce(v->>'type', '') not in ('rectangle', 'diamond', 'ellipse', 'arrow', 'line', 'freedraw', 'text', 'frame')
      ) then
        raise exception 'That drawing is not allowed' using errcode = '22023';
      end if;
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
      perform public.live_keep_board(session_row);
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
