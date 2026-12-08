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
    perform public.save_self_chosen_rc_review_v1('00000000-0000-4000-8000-000000000001','[]','complete');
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
    perform public.save_self_chosen_rc_review_v1(sid,'[{"questionId":4,"letter":"C"}]','save');
    raise exception 'unknown question accepted';
  exception when raise_exception then if sqlerrm <> 'Invalid review answers' then raise; end if; end;
  result := public.save_self_chosen_rc_review_v1(sid, answers, 'save');
  assert result->'review'->>'state'='draft';
  assert (select r.answers from public.self_chosen_rc_reviews_v1 r where sitting_id=sid)=answers;
  result := public.save_self_chosen_rc_review_v1(sid,answers,'complete');
  assert result->'review'->>'state'='completed';
  assert result=public.save_self_chosen_rc_review_v1(sid,answers,'complete'), 'terminal retry';
  -- A lost-response retry resends the same choices with more review time.
  assert result=public.save_self_chosen_rc_review_v1(sid,
    '[{"questionId":2,"letter":"C","timeMs":40},{"questionId":1,"letter":"E","timeMs":7}]','complete'), 'retry with added time';
  begin
    perform public.save_self_chosen_rc_review_v1(sid,'[{"questionId":1,"letter":"D"},{"questionId":2,"letter":"C"}]','complete');
    raise exception 'changed choice accepted after finish';
  exception when raise_exception then if sqlerrm <> 'Review already finished' then raise; end if; end;
  begin
    perform public.save_self_chosen_rc_review_v1(sid,'[]','save');
    raise exception 'terminal rewrite succeeded';
  exception when raise_exception then if sqlerrm <> 'Review already finished' then raise; end if; end;
  result := public.save_self_chosen_rc_review_v1('00000000-0000-4000-8000-000000000005','[]','skip');
  assert result->'review'->>'state'='skipped';
end $$;
reset role;
do $$ begin
  assert (select snapshot from public.timed_section_sittings_v1 where id='00000000-0000-4000-8000-000000000001')=
    '[{"questionId":1,"letter":"A"},{"questionId":2,"letter":"C"}]'::jsonb, 'original timed answers';
end $$;
