import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';

/** One row per person per message. A null emoji is a reaction that was taken back. */
interface ReactionRow { message_id: string; user_id: string; emoji: string | null }
const TABLE = 'message_reactions' as never;

export interface MessageReactions {
  /** False until reactions have loaded, so nobody is offered one that cannot be saved. */
  ready: boolean;
  of: (messageId: string) => { userId: string; emoji: string }[];
  react: (messageId: string, emoji: string | null) => void;
}

const put = (rows: ReactionRow[], next: ReactionRow) =>
  [...rows.filter((row) => row.message_id !== next.message_id || row.user_id !== next.user_id), next];

export function useMessageReactions(conversationId: string | null): MessageReactions {
  const userId = useAuth().user?.id;
  const client = useQueryClient();
  const key = useMemo(() => ['message-reactions', userId, conversationId], [userId, conversationId]);
  // Saves for one message run in order, so the last tap is the one that stays.
  const saving = useRef(new Map<string, { count: number; last: Promise<void> }>());

  const query = useQuery({
    queryKey: key,
    enabled: !!userId && !!conversationId,
    staleTime: 30_000,
    retry: 1,
    queryFn: async () => {
      const { data, error } = await supabase.from(TABLE).select('message_id,user_id,emoji').eq('conversation_id', conversationId!);
      if (error) throw error;
      return (data ?? []) as unknown as ReactionRow[];
    },
  });

  useEffect(() => {
    if (!userId || !conversationId) return;
    const take = (payload: { new: unknown }) => {
      const row = payload.new as ReactionRow;
      // My own newer tap is on screen already. An echo of the one before must not undo it.
      if (row.user_id === userId && saving.current.has(row.message_id)) return;
      client.setQueryData<ReactionRow[]>(key, (rows) => rows && put(rows, { message_id: row.message_id, user_id: row.user_id, emoji: row.emoji }));
    };
    const on = { schema: 'public', table: 'message_reactions', filter: `conversation_id=eq.${conversationId}` };
    const channel = supabase.channel(`reactions-${userId}-${conversationId}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: 'INSERT', ...on }, take)
      .on('postgres_changes', { event: 'UPDATE', ...on }, take)
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [client, conversationId, key, userId]);

  const react = useCallback((messageId: string, emoji: string | null) => {
    if (!userId || !conversationId) return;
    void client.cancelQueries({ queryKey: key });
    client.setQueryData<ReactionRow[]>(key, (rows) => put(rows ?? [], { message_id: messageId, user_id: userId, emoji }));
    const queue = saving.current.get(messageId) ?? { count: 0, last: Promise.resolve() };
    queue.count += 1;
    saving.current.set(messageId, queue);
    queue.last = queue.last.then(async () => {
      let failed = false;
      try {
        const { error } = await supabase.from(TABLE).upsert(
          { message_id: messageId, conversation_id: conversationId, user_id: userId, emoji } as never,
          { onConflict: 'message_id,user_id' },
        );
        failed = !!error;
      } catch { failed = true; }
      queue.count -= 1;
      if (queue.count) return;
      saving.current.delete(messageId);
      if (failed) {
        toast.error('Your reaction did not save. Try again.');
        // Show what is really stored, not a guess at what was there before.
        void client.invalidateQueries({ queryKey: key });
      }
    });
  }, [client, conversationId, key, userId]);

  const rows = query.data;
  const of = useCallback(
    (messageId: string) => (rows ?? []).flatMap((row) => row.message_id === messageId && row.emoji ? [{ userId: row.user_id, emoji: row.emoji }] : []),
    [rows],
  );
  return { ready: !!rows, of, react };
}
