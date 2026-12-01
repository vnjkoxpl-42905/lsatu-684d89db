-- NOT RUN. Requires Joshua's confirmation before managed execution.
-- Section flow round 2, PR 6: LR Training Sittings.
--
-- 1. close_standalone_section_v1 accepts payload.mode = 'training' on an
--    unassigned standalone section and writes that mode on the history row
--    and its attempts. Any other mode value, or training on assigned work,
--    is rejected. A payload with no mode saves 'full-section' as today.
-- 2. reconcile_standalone_section_v1 accepts a training row as well as a
--    full-section row, so a closed Training Sitting reconciles its resume row.
-- 3. standalone_section_capability_v1() tells the client the server can save
--    training. The setup screen offers the aids only when it returns
--    trainingSittings = true.
--
-- Both patched functions are owned by postgres, so no role change is needed.
-- Each edit replaces one reviewed anchor that must occur exactly once; any
-- drift aborts the whole transaction. No existing row is read or changed.
begin;

do $preflight$
declare
  target record;
  function_owner name;
begin
  if current_user <> 'postgres' then
    raise exception 'Training sittings migration requires the postgres role';
  end if;
  if to_regprocedure('public.standalone_section_capability_v1()') is not null then
    raise exception 'public.standalone_section_capability_v1 already exists';
  end if;
  for target in select * from (values
    ('public.close_standalone_section_v1(uuid,jsonb)'),
    ('public.reconcile_standalone_section_v1(uuid,uuid)')
  ) as targets(signature) loop
    select pg_get_userbyid(proowner) into function_owner
      from pg_proc where oid = to_regprocedure(target.signature);
    if function_owner::text is distinct from 'postgres' then
      raise exception 'Unexpected owner for %: expected postgres, found %',
        target.signature, coalesce(function_owner::text, '(function missing)');
    end if;
  end loop;
end
$preflight$;

do $patch$
declare
  edit record;
  definition text;
  pending_signature text;
begin
  for edit in select * from (values
    ('public.close_standalone_section_v1(uuid,jsonb)',
      $old$  qcount integer;
$old$,
      $new$  qcount integer;
  saved_mode text := case when p_payload->>'mode' = 'training' then 'training' else 'full-section' end;
$new$),
    ('public.close_standalone_section_v1(uuid,jsonb)',
      $old$    raise exception 'assignment missing' using errcode = '22023';
  end if;
$old$,
      $new$    raise exception 'assignment missing' using errcode = '22023';
  end if;
  if p_payload ? 'mode' and (p_payload->>'mode' is distinct from 'training'
     or assignment is not null or s.pool_key not like 'drill::section::%') then
    raise exception 'bad mode' using errcode = '22023'; end if;
$new$),
    ('public.close_standalone_section_v1(uuid,jsonb)',
      $old$(p_payload->>'section')::int, 'full-section',$old$,
      $new$(p_payload->>'section')::int, saved_mode,$new$),
    ('public.close_standalone_section_v1(uuid,jsonb)',
      $old$greatest(0, coalesce((a->>'time_ms')::int, 0)), 'full-section', a->>'selected_answer', now())$old$,
      $new$greatest(0, coalesce((a->>'time_ms')::int, 0)), saved_mode, a->>'selected_answer', now())$new$),
    ('public.reconcile_standalone_section_v1(uuid,uuid)',
      $old$practice_test_run_id is null and mode = 'full-section';$old$,
      $new$practice_test_run_id is null and mode in ('full-section', 'training');$new$)
  ) as edits(signature, old_text, new_text) order by signature loop
    if pending_signature is distinct from edit.signature then
      if definition is not null then
        execute definition;
      end if;
      select pg_get_functiondef(oid) into strict definition
        from pg_proc where oid = edit.signature::regprocedure;
      pending_signature := edit.signature;
    end if;
    if length(definition) - length(replace(definition, edit.old_text, '')) <> length(edit.old_text) then
      raise exception 'Training sittings patch anchor mismatch in %: %', edit.signature, edit.old_text;
    end if;
    definition := replace(definition, edit.old_text, edit.new_text);
  end loop;
  execute definition;
end
$patch$;

create function public.standalone_section_capability_v1()
returns jsonb
language sql stable set search_path = pg_catalog, public
as $capability$
  select jsonb_build_object('contractVersion', 1, 'trainingSittings', true);
$capability$;

revoke all on function public.standalone_section_capability_v1() from public, anon;
grant execute on function public.standalone_section_capability_v1() to authenticated;

do $verify$
begin
  if (select count(*) from pg_proc
      where oid = 'public.close_standalone_section_v1(uuid,jsonb)'::regprocedure
        and prosrc like '%saved_mode text :=%' and prosrc like '%''bad mode''%') <> 1 then
    raise exception 'close_standalone_section_v1 was not patched';
  end if;
  if (select count(*) from pg_proc
      where oid = 'public.reconcile_standalone_section_v1(uuid,uuid)'::regprocedure
        and prosrc like '%mode in (''full-section'', ''training'')%') <> 1 then
    raise exception 'reconcile_standalone_section_v1 was not patched';
  end if;
end
$verify$;

commit;
