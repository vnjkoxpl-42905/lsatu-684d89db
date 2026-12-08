begin;

-- Teacher-only projection. A running sitting or a pending blind review never
-- returns answers or a score. Existing owner policies do not change.
create function public.teacher_rc_section_review_v1(p_owner_id uuid, p_sitting_ids uuid[])
returns table (sitting_id uuid, review_state text, review_answers jsonb, elapsed_ms bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(public.has_role(auth.uid(), 'admin'), false) then
    raise exception 'Teacher access required' using errcode = '42501';
  end if;

  return query
  select s.id,
    case
      when s.source_kind = 'assigned-canonical' and a.completed_at is not null then 'completed'
      when s.source_kind = 'assigned-canonical' then 'pending'
      when c.state = 'completed' then 'completed'
      when c.state = 'skipped' then 'skipped'
      when c.state in ('pending', 'draft') then 'pending'
      else 'unrecorded'
    end,
    case
      when s.source_kind = 'assigned-canonical' and a.completed_at is not null then a.answers
      when s.source_kind = 'manual-canonical' and c.state = 'completed' then c.answers
      else null
    end,
    s.elapsed_ms
  from public.timed_section_sittings_v1 s
  left join public.timed_section_rc_reviews_v1 a on a.sitting_id = s.id and a.owner_id = s.owner_id
  left join public.self_chosen_rc_reviews_v1 c on c.sitting_id = s.id and c.owner_id = s.owner_id
  where s.owner_id = p_owner_id and s.kind = 'rc' and s.phase = 'complete'
    and s.source_kind in ('assigned-canonical', 'manual-canonical')
    and s.id = any(p_sitting_ids);
end;
$$;

revoke all on function public.teacher_rc_section_review_v1(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.teacher_rc_section_review_v1(uuid, uuid[]) to authenticated;

commit;
