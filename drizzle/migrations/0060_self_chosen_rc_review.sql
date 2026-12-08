-- Only sections that finish after this migration enter blind review. An earlier
-- completed report may already have disclosed the key.
create table public.self_chosen_rc_reviews_v1 (
  sitting_id uuid primary key references public.timed_section_sittings_v1(id),
  owner_id uuid not null,
  state text not null default 'pending' check (state in ('pending','draft','completed','skipped')),
  answers jsonb not null default '[]'::jsonb check (jsonb_typeof(answers) = 'array'),
  -- Review aids only (flags, cross-outs, highlights, position); never scored.
  workspace jsonb not null default '{}'::jsonb check (jsonb_typeof(workspace) = 'object'),
  completed_at timestamptz,
  -- Each accepted write advances revision and records the tab that made it,
  -- so a stale tab cannot silently overwrite a newer save.
  revision integer not null default 0 check (revision >= 0),
  last_writer uuid,
  check ((state in ('completed','skipped')) = (completed_at is not null))
);
--> statement-breakpoint
alter table public.self_chosen_rc_reviews_v1 enable row level security;
--> statement-breakpoint
revoke all on public.self_chosen_rc_reviews_v1 from public, anon, authenticated;
--> statement-breakpoint
grant select on public.self_chosen_rc_reviews_v1 to authenticated;
--> statement-breakpoint
create policy self_chosen_rc_review_owner on public.self_chosen_rc_reviews_v1
  for select to authenticated using (owner_id = (select auth.uid()));
--> statement-breakpoint
create function public.open_self_chosen_rc_review_v1()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- A sitting that completes again keeps the review it already has, whatever its state.
  insert into public.self_chosen_rc_reviews_v1 (sitting_id, owner_id) values (new.id, new.owner_id)
    on conflict (sitting_id) do nothing;
  return new;
end $$;
--> statement-breakpoint
revoke all on function public.open_self_chosen_rc_review_v1() from public, anon, authenticated;
--> statement-breakpoint
create trigger open_self_chosen_rc_review_v1 after update of phase on public.timed_section_sittings_v1
  for each row when (old.phase <> 'complete' and new.phase = 'complete'
    and new.source_kind = 'manual-canonical' and new.kind = 'rc')
  execute function public.open_self_chosen_rc_review_v1();
--> statement-breakpoint
create function public.save_self_chosen_rc_review_v1(
  p_sitting_id uuid, p_answers jsonb, p_action text, p_expected_revision integer, p_writer uuid,
  p_workspace jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  review public.self_chosen_rc_reviews_v1%rowtype;
  roster text[];
  next_state text;
begin
  select * into review from public.self_chosen_rc_reviews_v1
    where sitting_id = p_sitting_id and owner_id = auth.uid() for update;
  if not found then raise exception 'Review unavailable'; end if;
  if p_action is null or p_action not in ('save','complete','skip') or jsonb_typeof(p_answers) is distinct from 'array'
    or p_expected_revision is null or p_writer is null
    or jsonb_typeof(p_workspace) is distinct from 'object'
    or (p_workspace - 'position' - 'questions' - 'marks') <> '{}'::jsonb
    or octet_length(p_workspace::text) > 65536
    then raise exception 'Invalid review'; end if;
  next_state := case p_action when 'save' then 'draft' when 'complete' then 'completed' else 'skipped' end;
  if review.state in ('completed','skipped') then
    -- A retried finish carries a few more milliseconds of review time. The
    -- same action with the same choices is the same finish, so return it.
    if next_state = review.state and (
      select coalesce(jsonb_agg(jsonb_build_array(e->'questionId', e->'letter') order by e->>'questionId'), '[]'::jsonb)
      from jsonb_array_elements(review.answers) e
    ) = (
      select coalesce(jsonb_agg(jsonb_build_array(e->'questionId', e->'letter') order by e->>'questionId'), '[]'::jsonb)
      from jsonb_array_elements(p_answers) e
    ) then return jsonb_build_object('review', to_jsonb(review)); end if;
    raise exception 'Review already finished';
  end if;
  -- A tab may write only over the revision it last read, or over its own last
  -- write (its earlier response may have been lost). Anything else is stale.
  if review.revision <> p_expected_revision and review.last_writer is distinct from p_writer then
    raise exception 'Review changed elsewhere';
  end if;
  select frozen_qids into strict roster from public.timed_section_sittings_v1
    where id = p_sitting_id and owner_id = review.owner_id and kind = 'rc' and source_kind = 'manual-canonical' and phase = 'complete';
  if jsonb_array_length(p_answers) > cardinality(roster) or (p_action = 'skip' and p_answers <> '[]'::jsonb)
    or exists (
      select 1 from jsonb_array_elements(p_answers) as e
      where jsonb_typeof(e) is distinct from 'object'
        or jsonb_typeof(e->'questionId') is distinct from 'number'
        or (e->>'questionId' = any(roster)) is not true
        or (e->>'letter' in ('A','B','C','D','E')) is not true
        or (e - 'questionId' - 'letter' - 'timeMs') <> '{}'::jsonb
        or (e ? 'timeMs' and (jsonb_typeof(e->'timeMs') is distinct from 'number' or e->>'timeMs' !~ '^[0-9]{1,15}$'))
    ) or exists (select 1 from jsonb_array_elements(p_answers) e group by e->>'questionId' having count(*) > 1)
    then raise exception 'Invalid review answers'; end if;
  update public.self_chosen_rc_reviews_v1 set state = next_state, answers = p_answers,
    workspace = case when next_state = 'draft' then p_workspace else '{}'::jsonb end,
    completed_at = case when next_state in ('completed','skipped') then now() end,
    revision = review.revision + 1, last_writer = p_writer
    where sitting_id = p_sitting_id returning * into review;
  return jsonb_build_object('review', to_jsonb(review));
end $$;
--> statement-breakpoint
revoke all on function public.save_self_chosen_rc_review_v1(uuid,jsonb,text,integer,uuid,jsonb) from public, anon, authenticated;
--> statement-breakpoint
grant execute on function public.save_self_chosen_rc_review_v1(uuid,jsonb,text,integer,uuid,jsonb) to authenticated;
