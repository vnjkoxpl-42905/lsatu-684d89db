-- One emoji reaction per person per message. Taking a reaction back sets the
-- emoji to null instead of deleting the row, so both people hear about it
-- through the same row-level-security-checked update.
create table public.message_reactions (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  emoji text check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
--> statement-breakpoint
create index message_reactions_conversation_idx on public.message_reactions (conversation_id);
--> statement-breakpoint
alter table public.message_reactions enable row level security;
--> statement-breakpoint
revoke all on public.message_reactions from public, anon, authenticated;
--> statement-breakpoint
grant select, insert, update on public.message_reactions to authenticated;
--> statement-breakpoint
-- Same audience as the messages themselves.
create policy message_reactions_read on public.message_reactions
  for select to authenticated using (
    public.is_conversation_participant(conversation_id, (select auth.uid()))
    or public.has_role((select auth.uid()), 'admin')
  );
--> statement-breakpoint
create policy message_reactions_add on public.message_reactions
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and (public.is_conversation_participant(conversation_id, (select auth.uid()))
      or public.has_role((select auth.uid()), 'admin'))
    and exists (select 1 from public.messages m
      where m.id = message_id and m.conversation_id = message_reactions.conversation_id)
  );
--> statement-breakpoint
create policy message_reactions_change on public.message_reactions
  for update to authenticated using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (public.is_conversation_participant(conversation_id, (select auth.uid()))
      or public.has_role((select auth.uid()), 'admin'))
    and exists (select 1 from public.messages m
      where m.id = message_id and m.conversation_id = message_reactions.conversation_id)
  );
--> statement-breakpoint
alter publication supabase_realtime add table public.message_reactions;
