-- Install the workbook schema with student delivery disabled. Seed the authored
-- content through the local operator script. Enable publication after verification.
begin;

create table if not exists public.workbook_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  workbook_id text not null,
  data jsonb not null default '{}'::jsonb,
  checked integer not null default 0,
  total integer not null default 0,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (user_id, workbook_id)
);

create index if not exists workbook_progress_workbook_idx
  on public.workbook_progress(workbook_id, updated_at desc);

alter table public.workbook_progress enable row level security;
drop policy if exists "own workbook progress select" on public.workbook_progress;
drop policy if exists "own workbook progress insert" on public.workbook_progress;
drop policy if exists "own workbook progress update" on public.workbook_progress;
drop policy if exists "admin read workbook progress" on public.workbook_progress;
revoke all on public.workbook_progress from public, anon, authenticated;
grant select on public.workbook_progress to authenticated;
grant all on public.workbook_progress to service_role;
create policy "admin read workbook progress" on public.workbook_progress
  for select to authenticated using (public.has_role(auth.uid(), 'admin'));

create table if not exists public.keyword_workbook_content (
  singleton boolean primary key default true check (singleton),
  payload jsonb not null check (
    jsonb_typeof(payload -> 'drill' -> 'items') is not distinct from 'array'
    and jsonb_typeof(payload -> 'answerKey') is not distinct from 'array'
  )
);
alter table public.keyword_workbook_content enable row level security;
revoke all on public.keyword_workbook_content from public, anon, authenticated;
grant all on public.keyword_workbook_content to service_role;

insert into public.guided_drills
  (slug, week, order_in_week, title, category, estimated_minutes, question_count,
   question_types, question_features, reasoning_types, source_file, is_published)
values
  ('keyword-extraction-workbook', 2, 17,
   'Keyword Extraction', 'Process', 60, 13,
   array['Role'], array['Keyword Extraction'], array['Argument Structure'],
   '110_keyword_extraction/index.html', false)
on conflict (slug) do update set
  week = excluded.week, order_in_week = excluded.order_in_week, title = excluded.title,
  category = excluded.category, estimated_minutes = excluded.estimated_minutes,
  question_count = excluded.question_count, question_types = excluded.question_types,
  question_features = excluded.question_features, reasoning_types = excluded.reasoning_types,
  source_file = excluded.source_file, is_published = false, updated_at = now();

create or replace function public.can_open_keyword_workbook(p_assignment_id uuid, p_preview boolean)
returns boolean language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null then
    return false;
  end if;
  if p_preview is true then
    return p_assignment_id is null and coalesce(public.has_role(actor, 'admin'), false);
  end if;
  if p_preview is null or p_assignment_id is null then
    return false;
  end if;

  return exists (
    select 1
    from public.guided_drill_assignments assignment
    join public.guided_drills drill on drill.id = assignment.guided_drill_id
    where assignment.id = p_assignment_id
      and assignment.student_id = actor
      and drill.slug = 'keyword-extraction-workbook'
      and drill.is_published
      and coalesce(
        (public.student_work_state('guided_drill_assignments', assignment.id, actor) ->> 'available')::boolean,
        false
      )
  );
end $$;

create or replace function public.get_keyword_workbook_content(p_assignment_id uuid, p_preview boolean)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  content jsonb;
begin
  if not public.can_open_keyword_workbook(p_assignment_id, p_preview) then
    raise exception 'Workbook access is unavailable' using errcode = '42501';
  end if;

  select payload into content from public.keyword_workbook_content where singleton;
  if content is null then
    raise exception 'Workbook content has not been installed' using errcode = 'P0002';
  end if;
  return content;
end $$;

create or replace function public.get_keyword_workbook_teacher_prompts()
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  prompts jsonb;
begin
  if auth.uid() is null or not coalesce(public.has_role(auth.uid(), 'admin'), false) then
    raise exception 'Teacher workbook access is unavailable' using errcode = '42501';
  end if;

  select jsonb_object_agg(item ->> 'number', item ->> 'prompt') into prompts
  from public.keyword_workbook_content content
  cross join lateral jsonb_array_elements(content.payload -> 'drill' -> 'items') item
  where content.singleton;

  return coalesce(prompts, '{}'::jsonb);
end $$;

revoke all on function public.can_open_keyword_workbook(uuid, boolean) from public, anon, authenticated;
revoke all on function public.get_keyword_workbook_content(uuid, boolean) from public, anon, authenticated;
revoke all on function public.get_keyword_workbook_teacher_prompts() from public, anon, authenticated;
grant execute on function public.get_keyword_workbook_content(uuid, boolean) to authenticated;
grant execute on function public.get_keyword_workbook_teacher_prompts() to authenticated;

commit;
