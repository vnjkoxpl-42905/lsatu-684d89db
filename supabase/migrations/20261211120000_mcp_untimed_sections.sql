-- Let the hosted MCP connector assign untimed PrepTest sections (LR and RC).
--
-- homework_assignments.section_timing_mode has accepted 'unlimited' since
-- 20261127193000, and both section runners honour it (the RC protected sitting
-- maps it to pace 'untimed' with a null budget). Only this planner refused it.
-- Redefined from 20261127210000 with two changes, nothing else:
--   1. 'unlimited' is an accepted timing mode.
--   2. An untimed section's Classroom title ends in ' · Untimed', so the
--      student sees the label the clock actually matches.
begin;

create or replace function public.mcp_teaching_assignment_plan(p_actor uuid, p_student_id uuid, p_item jsonb, p_settings jsonb)
returns jsonb language plpgsql stable set search_path = pg_catalog, public as $$
declare
  student public.profiles%rowtype;
  drill public.guided_drills%rowtype;
  activity public.activities%rowtype;
  kind text := p_item->>'kind';
  item_id text := p_item->>'id';
  target_pt integer;
  target_section integer;
  section_type text;
  manifest text;
  qids text[];
  set_id uuid;
  set_created boolean;
  level text;
  question_count integer;
  timing text;
  item_title text;
  item_description text;
  item_route text;
  activity_behavior jsonb;
  revision text;
  item_meta jsonb := '{}';
  notify boolean := coalesce((p_settings->>'notify')::boolean, true);
  allow_repeat boolean := false;
  unlock_at timestamptz;
  due_at timestamptz;
  days jsonb;
  duplicate_rows jsonb;
  access_issue text;
  zone text := p_settings->>'time_zone';
begin
  select * into student from public.profiles p where p.class_id = p_student_id::text and p.archived_at is null;
  if not found or p_student_id = p_actor or public.has_role(p_student_id, 'admin') then
    raise exception 'Choose an active student account' using errcode = '22023';
  end if;
  if not coalesce(student.has_classroom_access, false) then
    access_issue := 'The student needs Classroom access.';
  end if;

  if coalesce(jsonb_typeof(p_item), '') <> 'object' or coalesce(jsonb_typeof(p_settings), '') <> 'object'
    or octet_length(p_item::text) > 50000 or octet_length(p_settings::text) > 10000
    or kind is null then
    raise exception 'Invalid assignment inputs' using errcode = '22023';
  end if;
  if p_settings ? 'allow_repeat' then
    if kind not in ('guided_drill','activity') or coalesce(jsonb_typeof(p_settings->'allow_repeat'), '') <> 'boolean' then
      raise exception 'Repeat overrides apply only to guided drills and activities' using errcode = '22023';
    end if;
    allow_repeat := (p_settings->>'allow_repeat')::boolean;
  end if;
  if p_settings ? 'scheduled_for' or p_settings ? 'due_on' then
    if zone is null or not exists(select from pg_catalog.pg_timezone_names where name = zone) then
      raise exception 'A valid time zone is required for calendar dates' using errcode = '22023';
    end if;
    if (p_settings ? 'scheduled_for' and coalesce(p_settings->>'scheduled_for', '') !~ '^\d{4}-\d{2}-\d{2}$')
      or (p_settings ? 'due_on' and coalesce(p_settings->>'due_on', '') !~ '^\d{4}-\d{2}-\d{2}$') then
      raise exception 'Use YYYY-MM-DD for calendar dates' using errcode = '22023';
    end if;
    unlock_at := (p_settings->>'scheduled_for')::date::timestamp at time zone zone;
    due_at := ((p_settings->>'due_on')::date + time '23:59:59') at time zone zone;
    if due_at < unlock_at then raise exception 'The due date precedes the scheduled unlock' using errcode = '22023'; end if;
  end if;

  if kind = 'prep_test_section' then
    target_pt := (p_item->>'pt')::integer;
    target_section := (p_item->>'section')::integer;
    section_type := p_item->>'section_type';
    timing := coalesce(p_settings->>'timing_mode', '35');
    if target_pt is null or target_pt not between 1 and 999 or target_section is null or target_section not between 1 and 4
       or section_type is null or section_type not in ('lr','rc') or timing not in ('35','52.5','70','unlimited') then
      raise exception 'Invalid PrepTest section or timing' using errcode = '22023';
    end if;
    if section_type = 'lr' then
      -- This private identity-only mirror is generated together with the
      -- searchable app question-bank catalog. It preserves original order.
      select catalog.question_qids into qids
      from public.mcp_lr_section_catalog catalog
      where catalog.prep_test = target_pt and catalog.section_number = target_section;
    else
      -- The RC runner uses this exact active protected source and will refuse an
      -- unseeded manifest. The catalog tool only exposes non-secret identities.
      select m.manifest_sha256, array(select jsonb_array_elements_text(m.definition->'qids'))
      into manifest, qids
      from public.timed_section_configuration_v1 c
      join public.timed_section_content_manifests_v1 m on m.manifest_sha256 = c.manifest_sha256
      where c.singleton and c.enabled and m.pt = target_pt and m.section = target_section and m.kind = 'rc';
    end if;
    if coalesce(cardinality(qids), 0) = 0 or to_jsonb(qids) is distinct from p_item->'question_ids' then
      raise exception 'The canonical section and its original question order could not be verified in the active question bank' using errcode = '22023';
    end if;
    item_id := format('PT%s.S%s', target_pt, target_section);
    item_title := format('%s (%s)', item_id, upper(section_type))
      || case when timing = 'unlimited' then ' · Untimed' else '' end;
    item_description := format('PrepTest %s, Section %s. %s.', target_pt, target_section,
      case section_type when 'lr' then 'Logical Reasoning' else 'Reading Comprehension' end);
    item_meta := jsonb_build_object('pt', target_pt, 'section', target_section, 'section_kind', section_type, 'section_timing_mode', timing);
    select s.id into set_id from public.homework_sets s
      where s.created_by = p_actor and s.question_qids = qids and not coalesce(s.is_guided_set, false)
      order by (s.title = item_title) desc, s.created_at, s.id limit 1;
    set_created := set_id is null;
    select coalesce(jsonb_agg(jsonb_build_object('assignment_id', ha.id, 'classroom_item_id', ci.id,
      'status', ha.status) order by ha.id, ci.id), '[]') into duplicate_rows
    from public.homework_assignments ha
    left join public.classroom_items ci on ci.student_id = ha.student_id and ci.source_table = 'homework_assignments' and ci.source_id = ha.id::text
    where ha.student_id = p_student_id and ha.status <> 'completed' and ha.question_qids = qids
      and (section_type = 'lr' or (ha.section_kind = 'rc' and ha.section_preptest = target_pt and ha.section_number = target_section));

  elsif kind = 'guided_drill' then
    select * into drill from public.guided_drills where id = item_id::uuid;
    if not found then raise exception 'Guided drill not found' using errcode = '22023'; end if;
    item_title := drill.title;
    item_description := 'New guided drill: ' || drill.title;
    item_meta := jsonb_build_object('guided_drill_id', drill.id);
    revision := md5(to_jsonb(drill)::text);
    level := case when p_settings ? 'drill_level' then p_settings->>'drill_level' else student.proficiency_level end;
    question_count := (p_settings->>'question_count')::integer;
    if level not in ('beginner','intermediate','advanced') or question_count < 1 then
      raise exception 'Invalid guided-drill level or count' using errcode = '22023';
    end if;

    select coalesce(jsonb_agg(jsonb_build_object('assignment_id', a.id, 'classroom_item_id', ci.id,
      'status', a.status) order by a.id, ci.id), '[]') into duplicate_rows
    from public.guided_drill_assignments a
    left join public.classroom_items ci on ci.student_id = a.student_id and ci.source_table = 'guided_drill_assignments' and ci.source_id = a.id::text
    where a.student_id = p_student_id and a.guided_drill_id = drill.id and a.status not in ('completed', 'archived', 'abandoned');

  elsif kind = 'activity' then
    select * into activity from public.activities where id = item_id::uuid;
    if not found then raise exception 'Activity not found' using errcode = '22023'; end if;
    item_title := activity.title;
    item_description := activity.subtitle;
    item_meta := jsonb_build_object('activity_id', activity.id);
    revision := md5(to_jsonb(activity)::text);
    activity_behavior := jsonb_build_object('mode', activity.mode, 'time_goal_minutes', activity.time_goal_minutes,
      'item_format', activity.item_format, 'source_section', activity.source_section);
    select coalesce(jsonb_agg(jsonb_build_object('assignment_id', a.id, 'classroom_item_id', ci.id,
      'status', a.status) order by a.id, ci.id), '[]') into duplicate_rows
    from public.activity_assignments a
    left join public.classroom_items ci on ci.student_id = a.student_id and ci.source_table = 'activity_assignments' and ci.source_id = a.id::text
    where a.student_id = p_student_id and a.activity_id = activity.id and a.status not in ('completed', 'archived', 'abandoned');

  elsif kind = 'bootcamp' then
    item_title := p_item->>'title';
    item_description := p_item->>'description';
    item_route := p_item->>'route';
    item_meta := p_item->'metadata';
    -- The app planner supplies the grant, but direct authenticated RPC callers
    -- are still confined to known curriculum routes and grant metadata.
    if coalesce(jsonb_typeof(item_meta), '') <> 'object'
      or item_meta->>'bootcamp_id' is distinct from item_id
      or item_meta - array['bootcamp_id','assigned_day_ids','conditional_target','conditional_target_key','conditional_requirements'] <> '{}'::jsonb
      or item_route is null or length(item_route) > 2000
      or not (case item_id
        when 'conditional-indicators-refresher' then item_route = '/conditional-indicators-refresher'
        when 'unless-drill' then item_route = '/quick-drills/unless-drill'
        when 'abstraction' then item_route = '/topics/abstract'
        when 'conditionals' then item_route ~ '^/bootcamp/conditionals(/practice|/lessons/[a-z0-9-]+)?(\?[a-zA-Z0-9%_.~+&=:-]+)?$'
        when 'principle-flaw' then item_route = '/bootcamp/principle-flaw'
        when 'intro-to-lr' then item_route = '/bootcamp/intro-to-lr'
        when 'causation-station' then item_route = '/bootcamp/causation-station'
        when 'fallacy-flaw' then item_route = '/bootcamp/fallacy-flaw'
        when 'rc-engaging-with-the-passage' then item_route = '/bootcamp/rc-engaging-with-the-passage'
        else false end)
      or (item_id <> 'conditionals' and item_meta ?| array['conditional_target','conditional_target_key','conditional_requirements'])
      or (item_id = 'conditionals' and (
        coalesce(jsonb_typeof(item_meta->'conditional_target'), '') <> 'object'
        or coalesce(item_meta->'conditional_target'->>'scope', '') not in ('course','stage','area','skill','general','activity')
        or length(coalesce(item_meta->>'conditional_target_key', '')) not between 1 and 250
        or item_route ~ '[?&]assignment='
        or (item_meta->'conditional_target' ? 'courseEdition' and (
          item_meta->'conditional_target'->>'courseEdition' is distinct from 'full-conditionals-v3'
          or item_meta->'conditional_target'->>'curriculumVersion' is distinct from '3'
          or item_route !~ '^/bootcamp/conditionals\?'
          or item_route !~ '[?&]edition=full-conditionals-v3(&|$)')))) then
      raise exception 'Invalid bootcamp assignment' using errcode = '22023';
    end if;
    days := item_meta->'assigned_day_ids';
    if days is not null and (
      item_id <> 'principle-flaw' or jsonb_typeof(days) <> 'array'
      or jsonb_array_length(days) not between 1 and 14
      or exists (select from jsonb_array_elements_text(days) d(day) where d.day !~ '^([1-9]|1[0-4])$')
    ) then
      raise exception 'Invalid assigned bootcamp days' using errcode = '22023';
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('assignment_id', null, 'classroom_item_id', c.id,
      'status', c.status) order by c.created_at, c.id), '[]') into duplicate_rows
    from public.classroom_items c
    where c.student_id = p_student_id and c.source_table = 'bootcamps' and c.type = 'bootcamp_module'
      and c.status not in ('completed', 'archived') and c.metadata_json->>'bootcamp_id' = item_id
      and (item_id <> 'conditionals' or
        (coalesce(c.metadata_json->>'conditional_target_key','course') = coalesce(item_meta->>'conditional_target_key','course')
          and c.metadata_json->'conditional_requirements' is not distinct from item_meta->'conditional_requirements'));
  else
    raise exception 'Unsupported teaching assignment kind' using errcode = '22023';
  end if;

  item_title := coalesce(nullif(btrim(p_settings->>'title'), ''), item_title);
  item_description := coalesce(nullif(btrim(p_settings->>'description'), ''), item_description);
  if coalesce(length(item_title), 0) not between 1 and 200 or length(item_description) > 4000 then
    raise exception 'Invalid Classroom title or description' using errcode = '22023';
  end if;

  return jsonb_build_object(
    'student', jsonb_build_object('id', p_student_id, 'display_name', student.display_name),
    'kind', kind, 'catalog_id', item_id, 'title', item_title, 'description', item_description,
    'route', item_route, 'metadata', item_meta, 'source_revision', revision,
    'unlock_at', unlock_at, 'due_at', due_at, 'notification_requested', notify,
    'notification_window', case when not notify then 'none' when unlock_at > now() then 'future' else 'now' end,
    'schedule_date', p_settings->>'scheduled_for', 'time_zone', zone,
    'timing_mode', timing, 'question_order', qids, 'section_manifest', manifest,
    'set_id', set_id, 'would_create_set', set_created, 'drill_level', level,
    'question_count', coalesce(cardinality(qids), question_count, drill.question_count),
    'question_count_override', question_count, 'activity_behavior', activity_behavior,
    'duplicates', duplicate_rows, 'allow_repeat', allow_repeat, 'access_issue', access_issue);
end
$$;
revoke all on function public.mcp_teaching_assignment_plan(uuid, uuid, jsonb, jsonb) from public, anon, authenticated;

commit;
