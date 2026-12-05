-- Workbook progress must be read through an available assignment. Saves compare the version
-- the student actually restored and update the assignment in the same transaction.
begin;

alter table public.workbook_progress
  add column if not exists revision bigint not null default 1,
  add column if not exists last_request_id uuid;

drop policy if exists "own workbook progress select" on public.workbook_progress;
drop policy if exists "own workbook progress insert" on public.workbook_progress;
drop policy if exists "own workbook progress update" on public.workbook_progress;
drop policy if exists "admin read workbook progress" on public.workbook_progress;
create policy "admin read workbook progress" on public.workbook_progress
  for select to authenticated using (public.has_role(auth.uid(), 'admin'));

revoke all on public.workbook_progress from public, anon, authenticated;
grant select on public.workbook_progress to authenticated;

-- Other guided drills may still advance directly through their existing progress endpoints.
-- A security definer lookup also recognizes the workbook while its catalogue row is hidden.
create or replace function public.is_keyword_workbook_drill(p_drill_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select from public.guided_drills
    where id = p_drill_id and slug = 'keyword-extraction-workbook'
  )
$$;

revoke all on function public.is_keyword_workbook_drill(uuid) from public, anon;
grant execute on function public.is_keyword_workbook_drill(uuid) to authenticated;

drop policy if exists "keyword workbook progress requires save" on public.guided_drill_assignments;
create policy "keyword workbook progress requires save" on public.guided_drill_assignments
  as restrictive for update to authenticated
  using (public.has_role(auth.uid(), 'admin') or not public.is_keyword_workbook_drill(guided_drill_id))
  with check (public.has_role(auth.uid(), 'admin') or not public.is_keyword_workbook_drill(guided_drill_id));

create or replace function public.load_keyword_workbook_progress(p_assignment_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  saved public.workbook_progress%rowtype;
begin
  if not coalesce(public.can_open_keyword_workbook(p_assignment_id, false), false) then
    raise exception 'Workbook assignment is unavailable' using errcode = '42501';
  end if;

  select * into saved from public.workbook_progress
  where user_id = auth.uid() and workbook_id = 'keyword-extraction';

  return jsonb_build_object(
    'revision', coalesce(saved.revision, 0), 'data', saved.data, 'last_request_id', saved.last_request_id
  );
end;
$$;

create or replace function public.save_keyword_workbook_progress(
  p_assignment_id uuid,
  p_revision bigint,
  p_request_id uuid,
  p_data jsonb
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  student uuid := auth.uid();
  saved public.workbook_progress%rowtype;
  stamp timestamptz;
  required_count constant integer := 13;
  verified_count integer;
  saved_revision bigint;
  assignment_done boolean;
begin
  -- Also serialize first writes when there is no workbook row to lock yet.
  if student is null then
    raise exception 'Workbook assignment is unavailable' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('keyword-workbook:' || student::text, 0));
  perform 1 from public.guided_drill_assignments
  where id = p_assignment_id and student_id = student
  for update;
  if not found or not coalesce(public.can_open_keyword_workbook(p_assignment_id, false), false) then
    raise exception 'Workbook assignment is unavailable' using errcode = '42501';
  end if;

  if p_revision is null or p_revision < 0 or p_request_id is null
     or jsonb_typeof(p_data) is distinct from 'object'
     or jsonb_typeof(p_data->'fields') is distinct from 'object'
     or jsonb_typeof(p_data->'checked') is distinct from 'object'
     or octet_length(p_data::text) > 1000000 then
    raise exception 'Invalid workbook snapshot' using errcode = '22023';
  end if;

  select * into saved from public.workbook_progress
  where user_id = student and workbook_id = 'keyword-extraction'
  for update;

  if saved.last_request_id = p_request_id and saved.revision - 1 = p_revision and saved.data = p_data then
    select status = 'completed' into assignment_done
    from public.guided_drill_assignments where id = p_assignment_id;
    return jsonb_build_object('status', 'saved', 'revision', saved.revision, 'completed', assignment_done);
  end if;
  if p_revision <> coalesce(saved.revision, 0) or saved.last_request_id = p_request_id then
    return jsonb_build_object('status', 'conflict', 'revision', coalesce(saved.revision, 0));
  end if;

  -- Count required practice only. The worked example, bonus, and viewing a key without
  -- writing a translation or requirement do not satisfy a required drill.
  select count(*) into verified_count
  from generate_series(2, 14) as drills(n)
  where p_data->'checked'->(drills.n::text) = 'true'::jsonb
    and exists (
      select from unnest(array['-means', '-must']) as field(suffix)
      where jsonb_typeof(p_data->'fields'->(drills.n::text || field.suffix)) = 'string'
        and p_data->'fields'->>(drills.n::text || field.suffix) !~ '^[[:space:]]*$'
    );

  stamp := clock_timestamp();
  insert into public.workbook_progress as progress
    (user_id, workbook_id, data, checked, total, completed_at, updated_at, revision, last_request_id)
  values
    (student, 'keyword-extraction', p_data, verified_count, required_count,
     case when verified_count = required_count then stamp end, stamp, p_revision + 1, p_request_id)
  on conflict (user_id, workbook_id) do update
  set data = excluded.data,
      checked = excluded.checked,
      total = excluded.total,
      completed_at = coalesce(progress.completed_at, excluded.completed_at),
      updated_at = excluded.updated_at,
      revision = excluded.revision,
      last_request_id = excluded.last_request_id
  returning revision into saved_revision;

  update public.guided_drill_assignments
  set status = case when verified_count = required_count then 'completed' else 'started' end,
      read_card_at = coalesce(read_card_at, stamp),
      started_at = coalesce(started_at, stamp),
      completed_at = case when verified_count = required_count then coalesce(completed_at, stamp) end
  where id = p_assignment_id and student_id = student and status <> 'completed'
    and (status <> 'started' or verified_count = required_count);

  if verified_count = required_count then
    update public.weekly_plan_items item set status = 'completed'
    where item.student_id = student and item.status <> 'completed'
      and item.metadata_json->'action'->>'ref_id' = p_assignment_id::text
      and exists (
        select from public.weekly_plans plan
        where plan.id = item.weekly_plan_id and plan.student_id = student and plan.status = 'published'
      );
  end if;

  select status = 'completed' into assignment_done
  from public.guided_drill_assignments where id = p_assignment_id;
  return jsonb_build_object('status', 'saved', 'revision', saved_revision, 'completed', assignment_done);
end;
$$;

revoke all on function public.load_keyword_workbook_progress(uuid) from public, anon;
revoke all on function public.save_keyword_workbook_progress(uuid, bigint, uuid, jsonb) from public, anon;
grant execute on function public.load_keyword_workbook_progress(uuid) to authenticated;
grant execute on function public.save_keyword_workbook_progress(uuid, bigint, uuid, jsonb) to authenticated;

commit;
