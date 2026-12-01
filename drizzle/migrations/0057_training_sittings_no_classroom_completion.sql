-- Section flow round 2, PR 6 follow-up (Codex inspection TR-01).
--
-- 0056 let reconcile_standalone_section_v1 accept Training Sitting rows. Its
-- classroom step marks any assigned timed-section task for the same PT and
-- section complete, so a Training Sitting could complete real assigned work.
-- This keeps resume reconciliation for training rows and skips the classroom
-- step for them. Training is never assigned, so the homework branch (which
-- needs an assignment id) is already unreachable.
--
-- One reviewed anchor, which must occur exactly once; any drift aborts the
-- whole transaction. No existing row is read or changed.
begin;

do $patch$
declare
  definition text;
  function_owner name;
  old_text constant text := $old$  update public.classroom_items c set status = 'completed', completed_at = sitting.closed_at
  where c.student_id = uid and c.status in ('assigned', 'in_progress')$old$;
  new_text constant text := $new$  update public.classroom_items c set status = 'completed', completed_at = sitting.closed_at
  where saved.mode is distinct from 'training'
    and c.student_id = uid and c.status in ('assigned', 'in_progress')$new$;
begin
  if current_user <> 'postgres' then
    raise exception 'Training classroom guard requires the postgres role';
  end if;
  select pg_get_functiondef(oid), pg_get_userbyid(proowner) into strict definition, function_owner
    from pg_proc where oid = 'public.reconcile_standalone_section_v1(uuid,uuid)'::regprocedure;
  if function_owner <> 'postgres' then
    raise exception 'Unexpected owner for reconcile_standalone_section_v1: %', function_owner;
  end if;
  if position($m$mode in ('full-section', 'training')$m$ in definition) = 0 then
    raise exception 'reconcile_standalone_section_v1 does not accept training rows yet; apply 0056 first';
  end if;
  if length(definition) - length(replace(definition, old_text, '')) <> length(old_text) then
    raise exception 'Training classroom guard anchor mismatch';
  end if;
  execute replace(definition, old_text, new_text);
end
$patch$;

do $verify$
begin
  if (select count(*) from pg_proc
      where oid = 'public.reconcile_standalone_section_v1(uuid,uuid)'::regprocedure
        and prosrc like '%where saved.mode is distinct from ''training''%') <> 1 then
    raise exception 'reconcile_standalone_section_v1 was not patched';
  end if;
end
$verify$;

commit;
