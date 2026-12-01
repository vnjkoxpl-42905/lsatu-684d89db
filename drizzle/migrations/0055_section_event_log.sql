-- NOT RUN. Requires Joshua's confirmation before managed execution.
begin;

-- Temporarily enable SET on the existing self-grant without changing membership.
do $role_start$
begin
  if current_user <> 'postgres' or session_user <> 'postgres' then
    raise exception 'Section event log migration requires the postgres session role';
  end if;
  if pg_has_role('postgres', 'timed_section_executor', 'SET') or not exists (
    select 1 from pg_auth_members
    where roleid = 'timed_section_executor'::regrole
      and member = 'postgres'::regrole and grantor = 'postgres'::regrole
      and not admin_option and not inherit_option and not set_option
  ) then
    raise exception 'Unexpected starting state for the postgres executor self-grant';
  end if;
end
$role_start$;

grant timed_section_executor to postgres with set true, inherit false granted by postgres;

-- Check the production starting state before changing the schema or writers.
do $preflight$
declare
  target record;
  function_owner name;
begin
  if not pg_has_role('postgres', 'timed_section_executor', 'SET') then
    raise exception 'The temporary self-grant did not enable SET ROLE timed_section_executor';
  end if;
  if current_user <> 'postgres' then
    raise exception 'Section event log migration requires the postgres role';
  end if;
  if exists (
    select 1 from pg_attribute
    where attrelid = 'public.section_history'::regclass
      and attname = 'events_json' and attnum > 0 and not attisdropped
  ) then
    raise exception 'public.section_history.events_json already exists';
  end if;
  if to_regprocedure('public.append_section_events_v1(jsonb,jsonb,jsonb,text[])') is not null then
    raise exception 'public.append_section_events_v1 already exists';
  end if;

  for target in select * from (values
    ('public.close_standalone_section_v1(uuid,jsonb)', 'postgres'),
    ('public.commit_timed_section_v1(jsonb)', 'timed_section_executor'),
    ('public.timed_section_close_v1(public.timed_section_sittings_v1,jsonb,timestamptz)', 'timed_section_executor'),
    ('public.timed_section_capability_v1()', 'timed_section_executor')
  ) as targets(signature, expected_owner) loop
    select pg_get_userbyid(proowner) into function_owner
      from pg_proc where oid = to_regprocedure(target.signature);
    if function_owner::text is distinct from target.expected_owner then
      raise exception 'Unexpected owner for %: expected %, found %',
        target.signature, target.expected_owner, coalesce(function_owner::text, '(function missing)');
    end if;
  end loop;

  if not has_schema_privilege('timed_section_executor', 'public', 'CREATE')
     and not has_schema_privilege(current_user, 'public', 'CREATE WITH GRANT OPTION') then
    raise exception 'The postgres role cannot temporarily grant CREATE on schema public';
  end if;
end
$preflight$;

alter table public.section_history add column events_json jsonb;

-- SQL NULL rejects the telemetry only. The existing answer command still applies.
create function public.append_section_events_v1(
  previous jsonb, batch jsonb, offset_json jsonb, roster text[]
) returns jsonb
language plpgsql immutable set search_path = pg_catalog, public
as $events$
declare
  prior jsonb := coalesce(nullif(previous, 'null'::jsonb), '[]'::jsonb);
  tail jsonb := '[]'::jsonb;
  event jsonb;
  prior_count integer;
  start_at integer;
  pos integer;
  kind text;
  elapsed bigint;
  last_elapsed bigint;
begin
  if jsonb_typeof(prior) <> 'array'
     or jsonb_typeof(batch) is distinct from 'array'
     or jsonb_typeof(offset_json) is distinct from 'number'
     or (offset_json #>> '{}') !~ '^[0-9]{1,4}$'
     or pg_column_size(batch) > 300000 then return null; end if;

  prior_count := jsonb_array_length(prior);
  start_at := (offset_json #>> '{}')::integer;
  if start_at > prior_count or prior_count > 2000
     or start_at + jsonb_array_length(batch) > 2000 then return null; end if;
  last_elapsed := case when start_at = 0 then 0 else (prior->(start_at - 1)->>'t')::bigint end;
  pos := start_at;

  for event in select value from jsonb_array_elements(batch) with ordinality as e(value, ord) order by ord loop
    if jsonb_typeof(event) <> 'object'
       or jsonb_typeof(event->'t') is distinct from 'number'
       or coalesce(event->>'t', '') !~ '^[0-9]{1,16}$'
       or jsonb_typeof(event->'k') is distinct from 'string' then return null; end if;
    elapsed := (event->>'t')::bigint;
    if elapsed < last_elapsed or elapsed > 9007199254740991 then return null; end if;
    kind := event->>'k';
    if kind = 'truncated' then
      if pos <> 1999 or event - array['t','k'] <> '{}'::jsonb then return null; end if;
    else
      if pos >= 1999
         or kind not in ('visit','pick','cross','uncross','flag','unflag')
         or jsonb_typeof(event->'q') is distinct from 'string'
         or ((event->>'q') = any(roster)) is not true then return null; end if;
      if kind in ('pick','cross','uncross') then
        if jsonb_typeof(event->'v') is distinct from 'string'
           or event->>'v' !~ '^[A-E]$'
           or event - array['t','k','q','v'] <> '{}'::jsonb then return null; end if;
      elsif event - array['t','k','q'] <> '{}'::jsonb then return null;
      end if;
    end if;

    if pos < prior_count and prior->pos is distinct from event then return null; end if;
    last_elapsed := elapsed;
    pos := pos + 1;
  end loop;

  select coalesce(jsonb_agg(value order by ord), '[]'::jsonb) into tail
    from jsonb_array_elements(batch) with ordinality as e(value, ord)
    where start_at + ord > prior_count;
  return prior || tail;
end
$events$;

revoke all on function public.append_section_events_v1(jsonb,jsonb,jsonb,text[]) from public, anon, authenticated;

-- Patch only reviewed anchors, retaining the installed functions' owners,
-- grants, security settings and other patches. Drift aborts the transaction.
do $patch$
declare
  edit record;
  definition text;
  pending_signature text;
  function_owner name;
  owner_name name;
  migration_role name := current_user;
  needs_create_grant boolean := not has_schema_privilege('timed_section_executor', 'public', 'CREATE');
begin
  if needs_create_grant then
    grant create on schema public to timed_section_executor;
  end if;

  for edit in select * from (values
    ('public.close_standalone_section_v1(uuid,jsonb)',
      $old$pg_column_size(p_payload) > 1000000$old$,
      $new$pg_column_size(p_payload - 'events') > 1000000$new$),
    ('public.close_standalone_section_v1(uuid,jsonb)',
      $old$questions_json, analysis_json, total_questions, time_taken_ms)$old$,
      $new$questions_json, analysis_json, events_json, total_questions, time_taken_ms)$new$),
    ('public.close_standalone_section_v1(uuid,jsonb)',
      $old$qs, p_payload->'analysis', qcount,$old$,
      $new$qs, p_payload->'analysis', public.append_section_events_v1(null,p_payload->'events','0',array(select q->>'qid' from jsonb_array_elements(qs) q)), qcount,$new$),
    ('public.commit_timed_section_v1(jsonb)',
      $old$outcome jsonb;$old$,
      $new$outcome jsonb; canonical jsonb;$new$),
    ('public.commit_timed_section_v1(jsonb)',
      $old$perform public.timed_section_validate_command_v1(p_command,false);$old$,
      $new$perform public.timed_section_validate_command_v1(p_command,false);
  canonical := case when op='checkpoint' then jsonb_set(p_command,'{payload}',payload - array['events','eventsOffset']) else p_command end;$new$),
    ('public.commit_timed_section_v1(jsonb)',
      $old$rec.canonical_command<>p_command$old$,
      $new$rec.canonical_command<>canonical$new$),
    ('public.commit_timed_section_v1(jsonb)',
      $old$perform public.timed_section_save_checkpoint_v1(r,payload,at_time);$old$,
      $new$perform public.timed_section_save_checkpoint_v1(r,canonical->'payload',at_time);$new$),
    ('public.commit_timed_section_v1(jsonb)',
      $old$r.snapshot:=payload;$old$,
      $new$r.snapshot:=(canonical->'payload') || jsonb_build_object('events',
      coalesce(public.append_section_events_v1(r.snapshot->'events',payload->'events',payload->'eventsOffset',r.frozen_qids),r.snapshot->'events'));$new$),
    ('public.commit_timed_section_v1(jsonb)',
      $old$values(actor,r.id,cid,p_command,r.revision,outcome)$old$,
      $new$values(actor,r.id,cid,canonical,r.revision,outcome)$new$),
    ('public.timed_section_close_v1(public.timed_section_sittings_v1,jsonb,timestamptz)',
      $old$time_taken_ms,questions_json,analysis_json,$old$,
      $new$time_taken_ms,questions_json,events_json,analysis_json,$new$),
    ('public.timed_section_close_v1(public.timed_section_sittings_v1,jsonb,timestamptz)',
      $old$total,question_time,stats,p_payload->'analysis',$old$,
      $new$total,question_time,stats,nullif(p_run.snapshot->'events','null'::jsonb),p_payload->'analysis',$new$),
    ('public.timed_section_capability_v1()',
      $old$jsonb_build_object('contractVersion',1,'workKind','standalone-section',$old$,
      $new$jsonb_build_object('contractVersion',1,'workKind','standalone-section','sectionEvents',true,$new$)
  ) as edits(signature, old_text, new_text) order by signature loop
    if pending_signature is distinct from edit.signature then
      if definition is not null then
        execute format('set local role %I', function_owner);
        execute definition;
        reset role;
        if current_user <> migration_role then
          execute format('set local role %I', migration_role);
        end if;
      end if;
      select pg_get_functiondef(oid), pg_get_userbyid(proowner)
        into strict definition, function_owner
        from pg_proc where oid = edit.signature::regprocedure;
      pending_signature := edit.signature;
    end if;
    if length(definition) - length(replace(definition, edit.old_text, '')) <> length(edit.old_text) then
      raise exception 'Section event log patch anchor mismatch in %: %', edit.signature, edit.old_text;
    end if;
    definition := replace(definition, edit.old_text, edit.new_text);
  end loop;
  execute format('set local role %I', function_owner);
  execute definition;
  reset role;
  if current_user <> migration_role then
    execute format('set local role %I', migration_role);
  end if;

  if needs_create_grant then
    revoke create on schema public from timed_section_executor;
  end if;

  for owner_name in select distinct pg_get_userbyid(proowner) from pg_proc where oid in (
    'public.close_standalone_section_v1(uuid,jsonb)'::regprocedure,
    'public.commit_timed_section_v1(jsonb)'::regprocedure
  ) loop
    execute format('grant execute on function public.append_section_events_v1(jsonb,jsonb,jsonb,text[]) to %I', owner_name);
  end loop;
end
$patch$;

grant timed_section_executor to postgres with set false, inherit false granted by postgres;

do $role_end$
begin
  if pg_has_role('postgres', 'timed_section_executor', 'SET') or not exists (
    select 1 from pg_auth_members
    where roleid = 'timed_section_executor'::regrole
      and member = 'postgres'::regrole and grantor = 'postgres'::regrole
      and not admin_option and not inherit_option and not set_option
  ) then
    raise exception 'The postgres executor self-grant was not restored';
  end if;
end
$role_end$;

commit;
