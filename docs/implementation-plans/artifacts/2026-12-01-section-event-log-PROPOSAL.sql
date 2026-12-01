-- NOT RUN. Requires Joshua's confirmation before managed execution.
begin;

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
  owner_name name;
begin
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
      if definition is not null then execute definition; end if;
      definition := pg_get_functiondef(edit.signature::regprocedure);
      pending_signature := edit.signature;
    end if;
    if length(definition) - length(replace(definition, edit.old_text, '')) <> length(edit.old_text) then
      raise exception 'Section event log patch anchor mismatch in %: %', edit.signature, edit.old_text;
    end if;
    definition := replace(definition, edit.old_text, edit.new_text);
  end loop;
  execute definition;

  for owner_name in select distinct pg_get_userbyid(proowner) from pg_proc where oid in (
    'public.close_standalone_section_v1(uuid,jsonb)'::regprocedure,
    'public.commit_timed_section_v1(jsonb)'::regprocedure
  ) loop
    execute format('grant execute on function public.append_section_events_v1(jsonb,jsonb,jsonb,text[]) to %I', owner_name);
  end loop;
end
$patch$;

commit;
