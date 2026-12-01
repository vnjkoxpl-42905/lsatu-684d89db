-- ROLLBACK ONLY. Changes nothing. Proves postgres can self-grant SET on timed_section_executor.
begin;

do $before$
begin
  if current_user <> 'postgres' or session_user <> 'postgres' then
    raise exception 'Section event log probe requires the postgres session role';
  end if;
  if pg_has_role('postgres', 'timed_section_executor', 'SET') then
    raise exception 'SET ROLE timed_section_executor is already available';
  end if;
end
$before$;

grant timed_section_executor to postgres with set true, inherit false granted by postgres;

do $after_grant$
begin
  if not pg_has_role('postgres', 'timed_section_executor', 'SET') then
    raise exception 'The temporary self-grant did not enable SET ROLE timed_section_executor';
  end if;
end
$after_grant$;

set local role timed_section_executor;
select current_user as effective_role;
reset role;

select pg_get_userbyid(member) as member,
       pg_get_userbyid(grantor) as grantor,
       admin_option, inherit_option, set_option
from pg_auth_members
where roleid = 'timed_section_executor'::regrole
order by member, grantor;

rollback;
