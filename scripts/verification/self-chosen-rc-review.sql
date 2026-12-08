\set ON_ERROR_STOP on
-- Run only in a new, disposable PostgreSQL database.
create role anon;
create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid;
$$;
grant usage on schema auth to authenticated;
create table public.timed_section_sittings_v1 (
  id uuid primary key, owner_id uuid not null, kind text not null, source_kind text not null,
  phase text not null, frozen_qids text[] not null, snapshot jsonb not null default '{}'
);
\ir ../../supabase/migrations/20261207183000_self_chosen_rc_review.sql
insert into public.timed_section_sittings_v1
  select ('00000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid,
    '00000000-0000-4000-8000-000000000100'::uuid, case when n=2 then 'lr' else 'rc' end,
    case when n=3 then 'assigned-canonical' else 'manual-canonical' end,
    case when n=4 then 'complete' else 'running' end, array['1','2'],
    '[{"questionId":1,"letter":"A"},{"questionId":2,"letter":"C"}]'::jsonb
  from generate_series(1,6) n;
update public.timed_section_sittings_v1 set phase='complete' where phase='running';
do $$ begin
  assert (select count(*) from public.self_chosen_rc_reviews_v1)=3, 'only newly completed manual RC';
end $$;
set role authenticated;
set request.jwt.claim.sub='00000000-0000-4000-8000-000000000101';
do $$ begin
  assert not exists(select 1 from public.self_chosen_rc_reviews_v1), 'other owner RLS';
  begin
    perform public.save_self_chosen_rc_review_v1('00000000-0000-4000-8000-000000000001','[]','complete',0,'00000000-0000-4000-8000-0000000000a1');
    raise exception 'unauthorized write succeeded';
  exception when raise_exception then if sqlerrm <> 'Review unavailable' then raise; end if; end;
end $$;
set request.jwt.claim.sub='00000000-0000-4000-8000-000000000100';
do $$
declare
  sid uuid := '00000000-0000-4000-8000-000000000001';
  answers jsonb := '[{"questionId":1,"letter":"E"},{"questionId":2,"letter":"C"}]';
  result jsonb;
begin
  assert (select count(*) from public.self_chosen_rc_reviews_v1)=3, 'owner sees rows';
  begin
    update public.self_chosen_rc_reviews_v1 set state='draft';
    raise exception 'direct update succeeded';
  exception when insufficient_privilege then null; end;
  begin
    perform public.save_self_chosen_rc_review_v1(sid,'[{"questionId":4,"letter":"C"}]','save',0,'00000000-0000-4000-8000-0000000000a1');
    raise exception 'unknown question accepted';
  exception when raise_exception then if sqlerrm <> 'Invalid review answers' then raise; end if; end;
  result := public.save_self_chosen_rc_review_v1(sid, answers, 'save',0,'00000000-0000-4000-8000-0000000000a1');
  assert result->'review'->>'state'='draft';
  assert (select r.answers from public.self_chosen_rc_reviews_v1 r where sitting_id=sid)=answers;
  result := public.save_self_chosen_rc_review_v1(sid,answers,'complete',1,'00000000-0000-4000-8000-0000000000a1');
  assert result->'review'->>'state'='completed';
  assert result=public.save_self_chosen_rc_review_v1(sid,answers,'complete',1,'00000000-0000-4000-8000-0000000000a1'), 'terminal retry';
  -- A lost-response retry resends the same choices with more review time.
  assert result=public.save_self_chosen_rc_review_v1(sid,
    '[{"questionId":2,"letter":"C","timeMs":40},{"questionId":1,"letter":"E","timeMs":7}]','complete',1,'00000000-0000-4000-8000-0000000000a1'), 'retry with added time';
  begin
    perform public.save_self_chosen_rc_review_v1(sid,'[{"questionId":1,"letter":"D"},{"questionId":2,"letter":"C"}]','complete',1,'00000000-0000-4000-8000-0000000000a1');
    raise exception 'changed choice accepted after finish';
  exception when raise_exception then if sqlerrm <> 'Review already finished' then raise; end if; end;
  begin
    perform public.save_self_chosen_rc_review_v1(sid,'[]','save',2,'00000000-0000-4000-8000-0000000000a1');
    raise exception 'terminal rewrite succeeded';
  exception when raise_exception then if sqlerrm <> 'Review already finished' then raise; end if; end;
  result := public.save_self_chosen_rc_review_v1('00000000-0000-4000-8000-000000000005','[]','skip',0,'00000000-0000-4000-8000-0000000000a1');
  assert result->'review'->>'state'='skipped';
end $$;
-- Two tabs on one review. Each names the revision it last read and its own writer ID.
do $$
declare
  sid uuid := '00000000-0000-4000-8000-000000000006';
  tab_a uuid := '00000000-0000-4000-8000-0000000000aa';
  tab_b uuid := '00000000-0000-4000-8000-0000000000bb';
  a_answers jsonb := '[{"questionId":1,"letter":"E"},{"questionId":2,"letter":"C"}]';
begin
  assert (public.save_self_chosen_rc_review_v1(sid, a_answers, 'save', 0, tab_a))->'review'->>'revision' = '1', 'tab A saved';
  begin
    perform public.save_self_chosen_rc_review_v1(sid, '[{"questionId":1,"letter":"A"},{"questionId":2,"letter":"D"}]', 'complete', 0, tab_b);
    raise exception 'stale tab finished over a newer save';
  exception when raise_exception then if sqlerrm <> 'Review changed elsewhere' then raise; end if; end;
  begin
    perform public.save_self_chosen_rc_review_v1(sid, '[]', 'skip', 0, tab_b);
    raise exception 'stale tab skipped over a newer save';
  exception when raise_exception then if sqlerrm <> 'Review changed elsewhere' then raise; end if; end;
  assert (select answers from public.self_chosen_rc_reviews_v1 where sitting_id = sid) = a_answers, 'tab A answers kept';
  -- Tab A never got its response, so it still names revision 0. Its own write may be replaced.
  assert (public.save_self_chosen_rc_review_v1(sid, a_answers, 'save', 0, tab_a))->'review'->>'revision' = '2', 'lost-response save';
  -- Tab B reloads at revision 2, then tab A, now behind tab B, is refused.
  assert (public.save_self_chosen_rc_review_v1(sid, '[{"questionId":1,"letter":"B"}]', 'save', 2, tab_b))->'review'->>'revision' = '3', 'tab B after reload';
  begin
    perform public.save_self_chosen_rc_review_v1(sid, a_answers, 'save', 2, tab_a);
    raise exception 'tab A overwrote tab B';
  exception when raise_exception then if sqlerrm <> 'Review changed elsewhere' then raise; end if; end;
  begin
    perform public.save_self_chosen_rc_review_v1(sid, a_answers, 'save', null, tab_a);
    raise exception 'missing revision accepted';
  exception when raise_exception then if sqlerrm <> 'Invalid review' then raise; end if; end;
  assert (select answers from public.self_chosen_rc_reviews_v1 where sitting_id = sid) = '[{"questionId":1,"letter":"B"}]'::jsonb, 'tab B answers kept';
  -- Review aids ride along with a draft and are checked for shape and size.
  perform public.save_self_chosen_rc_review_v1(sid, '[{"questionId":1,"letter":"B"}]', 'save', 3, tab_b,
    '{"position":1,"questions":{"2":{"flagged":true,"eliminations":["A"]}},"marks":{"9":[{"target":"passage","start":0,"end":4,"color":"pink"}]}}');
  assert (select workspace->'questions'->'2'->>'flagged' from public.self_chosen_rc_reviews_v1 where sitting_id = sid) = 'true', 'aids saved';
  begin
    perform public.save_self_chosen_rc_review_v1(sid, '[]', 'save', 4, tab_b, '{"score":27}');
    raise exception 'unknown workspace key accepted';
  exception when raise_exception then if sqlerrm <> 'Invalid review' then raise; end if; end;
  begin
    perform public.save_self_chosen_rc_review_v1(sid, '[]', 'save', 4, tab_b,
      jsonb_build_object('marks', jsonb_build_object('9', (select jsonb_agg(jsonb_build_object('target','passage','start',n,'end',n+1,'color','pink')) from generate_series(1,2000) n))));
    raise exception 'oversized workspace accepted';
  exception when raise_exception then if sqlerrm <> 'Invalid review' then raise; end if; end;
  begin
    perform public.save_self_chosen_rc_review_v1(sid, '[]', 'save', 4, tab_b, '[]');
    raise exception 'array workspace accepted';
  exception when raise_exception then if sqlerrm <> 'Invalid review' then raise; end if; end;
  -- Finishing clears the aids; the answers are what the report reads.
  perform public.save_self_chosen_rc_review_v1(sid, '[{"questionId":1,"letter":"B"}]', 'complete', 4, tab_b);
  assert (select workspace from public.self_chosen_rc_reviews_v1 where sitting_id = sid) = '{}'::jsonb, 'aids cleared on finish';
end $$;
reset role;
do $$ begin
  assert (select snapshot from public.timed_section_sittings_v1 where id='00000000-0000-4000-8000-000000000001')=
    '[{"questionId":1,"letter":"A"},{"questionId":2,"letter":"C"}]'::jsonb, 'original timed answers';
end $$;
-- A sitting that completes a second time keeps the review it already has, finished or skipped.
create temp table reviews_before as select * from public.self_chosen_rc_reviews_v1;
update public.timed_section_sittings_v1 set phase = 'running' where id in ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000005');
update public.timed_section_sittings_v1 set phase = 'complete' where id in ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000005');
do $$ begin
  assert (select count(*) from public.self_chosen_rc_reviews_v1) = 3, 'no second review row';
  assert not exists (select * from public.self_chosen_rc_reviews_v1 except select * from reviews_before), 'existing reviews unchanged';
  assert (select state from public.self_chosen_rc_reviews_v1 where sitting_id = '00000000-0000-4000-8000-000000000005') = 'skipped', 'skip kept';
end $$;
