-- Live Session: what is shown while it happens and never saved, such as the
-- pointer and a stroke still being drawn. It has its own channel, ink:<session id>,
-- so the live:<session id> channel still carries only what live_act saved.
create policy live_ink_receive on realtime.messages
  for select to authenticated using (
    case when realtime.topic() ~ '^ink:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      then public.is_live_participant(split_part(realtime.topic(), ':', 2)::uuid) else false end
  );
--> statement-breakpoint
create policy live_ink_send on realtime.messages
  for insert to authenticated with check (
    extension = 'broadcast' and
    case when realtime.topic() ~ '^ink:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      then public.is_live_participant(split_part(realtime.topic(), ':', 2)::uuid) else false end
  );
