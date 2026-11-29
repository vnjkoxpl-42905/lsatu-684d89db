-- B7: blind review for assigned RC sittings, so their report can stay sealed until it is done.
-- Plan: plans/section-flow-7sage-round2.md, B7. DRAFT. Not run. Joshua confirms this text before it runs.
--
-- What it does
--   1. A new table holding one blind review per assigned RC sitting: the review answers and when it was finished.
--   2. One function a signed-in student calls to save their review, with every check done on the server.
-- What it never does
--   It does not touch rc_attempts, rc_drill_sessions or timed_section_sittings_v1, so the first answers and the
--   guarded protected rows stay exactly as they are. It updates no existing row. It grades nothing: the results
--   page already holds the answer key once the seal lifts, and grades the review there.
-- Who can do what
--   Student: read their own review; write it only through the function, only on their own finished assigned RC
--   sitting, and never after it is marked complete. Admin (teacher): read every review. Nobody writes the table directly.

begin;

create table public.timed_section_rc_reviews_v1 (
  sitting_id   uuid primary key references public.timed_section_sittings_v1(id),  -- no action on delete, as the other five tables pointing at sittings do
  owner_id     uuid not null,
  -- [{ "questionId": 7660, "letter": "B", "timeMs": 41000 }], one entry per question reviewed.
  answers      jsonb not null default '[]'::jsonb,
  completed_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint timed_section_rc_reviews_answers_shape_v1
    check (jsonb_typeof(answers) = 'array' and jsonb_array_length(answers) <= 40)
);

alter table public.timed_section_rc_reviews_v1 enable row level security;

create policy rc_review_owner_read_v1 on public.timed_section_rc_reviews_v1
  for select to authenticated using (owner_id = auth.uid());
create policy rc_review_admin_read_v1 on public.timed_section_rc_reviews_v1
  for select to authenticated using (public.has_role(auth.uid(), 'admin'::app_role));

revoke all on public.timed_section_rc_reviews_v1 from anon, authenticated;
grant select on public.timed_section_rc_reviews_v1 to authenticated;

-- p_complete = false saves progress; true finishes the review, after which nothing can change it.
create or replace function public.save_timed_rc_review_v1(p_sitting_id uuid, p_answers jsonb, p_complete boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  uid uuid := auth.uid();
  s public.timed_section_sittings_v1;
  saved public.timed_section_rc_reviews_v1;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;

  select * into s from public.timed_section_sittings_v1 where id = p_sitting_id and owner_id = uid for share;
  if s.id is null then raise exception 'not found' using errcode = '42501'; end if;
  if s.kind <> 'rc' or s.source_kind <> 'assigned-canonical' then
    raise exception 'only assigned RC sittings are reviewed here' using errcode = '42501'; end if;
  if s.phase <> 'complete' then raise exception 'section not finished' using errcode = '22023'; end if;

  -- Shape: an array of at most 40 objects, each exactly {questionId, letter} or {questionId, letter, timeMs}.
  if p_complete is null or jsonb_typeof(p_answers) is distinct from 'array' or jsonb_array_length(p_answers) > 40 then
    raise exception 'bad answers' using errcode = '22023'; end if;
  if exists (
    select 1 from jsonb_array_elements(p_answers) a
    where jsonb_typeof(a) <> 'object'
       or jsonb_typeof(a->'questionId') is distinct from 'number'
       or a->>'letter' is null or a->>'letter' not in ('A','B','C','D','E')
       or (a ? 'timeMs' and (jsonb_typeof(a->'timeMs') <> 'number' or (a->>'timeMs')::numeric < 0
                             or (a->>'timeMs')::numeric > 86400000))
       or exists (select 1 from jsonb_object_keys(a) k where k not in ('questionId','letter','timeMs'))
  ) then raise exception 'bad answers' using errcode = '22023'; end if;
  -- Every answer belongs to this sitting's frozen questions, once.
  if exists (
    select 1 from jsonb_array_elements(p_answers) a
    where not exists (select 1 from jsonb_array_elements(s.frozen_source->'questions') q
                      where (q->>'questionId')::numeric = (a->>'questionId')::numeric)
  ) then raise exception 'answer outside section' using errcode = '22023'; end if;
  if (select count(*) from jsonb_array_elements(p_answers))
     <> (select count(distinct (a->>'questionId')::numeric) from jsonb_array_elements(p_answers) a) then
    raise exception 'duplicate answer' using errcode = '22023'; end if;

  select * into saved from public.timed_section_rc_reviews_v1 where sitting_id = s.id for update;
  if saved.completed_at is not null then
    return jsonb_build_object('status', 'already_complete', 'review', to_jsonb(saved));
  end if;

  insert into public.timed_section_rc_reviews_v1(sitting_id, owner_id, answers, completed_at)
    values (s.id, uid, p_answers, case when p_complete then now() end)
  on conflict (sitting_id) do update
    set answers = excluded.answers, completed_at = excluded.completed_at, updated_at = now()
  returning * into saved;

  return jsonb_build_object('status', case when p_complete then 'complete' else 'saved' end, 'review', to_jsonb(saved));
end
$function$;

revoke all on function public.save_timed_rc_review_v1(uuid, jsonb, boolean) from public, anon;
grant execute on function public.save_timed_rc_review_v1(uuid, jsonb, boolean) to authenticated;

commit;

-- After running, prove it (read-only):
--   select count(*) from public.timed_section_rc_reviews_v1;                                   -- 0
--   select policyname from pg_policies where tablename = 'timed_section_rc_reviews_v1';        -- 2 rows
--   select has_function_privilege('anon', 'public.save_timed_rc_review_v1(uuid,jsonb,boolean)', 'execute');  -- false
--
-- Rollback (nothing else depends on these until the client ships):
--   begin;
--   drop function if exists public.save_timed_rc_review_v1(uuid, jsonb, boolean);
--   drop table if exists public.timed_section_rc_reviews_v1;
--   commit;
