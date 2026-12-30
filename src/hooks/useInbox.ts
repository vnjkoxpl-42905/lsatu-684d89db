import { useEffect, useState, useCallback, useRef, useMemo, useSyncExternalStore } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { clearConversationNotifications } from '@/hooks/useNotifications';

export interface Participant {
  id: string;
  conversation_id: string;
  user_id: string;
  last_read_at: string;
  home_cleared_at?: string | null;
  display_name?: string | null;
  is_admin?: boolean;
  last_seen_at?: string | null;
}

export interface Conversation {
  id: string;
  subject: string | null;
  created_by: string;
  created_at: string;
  last_message_at: string;
  participants: Participant[];
  last_message?: { body: string; created_at: string; sender_id: string } | null;
  unread: boolean;
  /** Newest incoming unread message, independent of the latest overall send. */
  latest_unread_message?: { body: string; created_at: string; sender_id: string } | null;
  latest_unread_at?: string | null;
  /**
   * The viewer's own Home card is cleared through this instant. A message at or
   * before it is not news on Home; a newer one is. Null means never cleared.
   * Server state, so every device and every surface agrees without a sync step.
   */
  home_cleared_at: string | null;
  hasAttachments: boolean;
}

export interface MessageAttachment {
  id: string;
  message_id: string;
  storage_path: string | null;
  file_name: string;
  file_size: number;
  mime_type: string;
  kind?: 'storage' | 'drive' | null;
  web_view_link?: string | null;
  drive_file_id?: string | null;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  /** Set when this message quotes an earlier one in the same thread. */
  reply_to_message_id?: string | null;
  attachments: MessageAttachment[];
}

/** Something already loaded on this page, kept in memory so a popup can show it at once. */
function kept<T>() {
  let value: T | null = null;
  const readers = new Set<() => void>();
  return {
    get: () => value,
    set: (next: T | null) => { value = next; readers.forEach((reread) => reread()); },
    watch: (reread: () => void) => { readers.add(reread); return () => { readers.delete(reread); }; },
  };
}
const nothing = () => null;
const unwatched = () => () => {};
const useKept = <T,>(store: ReturnType<typeof kept<T>>, on = true) =>
  useSyncExternalStore<T | null>(on ? store.watch : unwatched, on ? store.get : nothing);
// The last list any inbox finished loading, and the last thread a student had
// ready. Each says whose it is, and signing out drops both.
const lastInbox = kept<{ viewerId: string; conversations: Conversation[] }>();
const lastThread = kept<{ identity: string; messages: Message[] }>();
const threadIdentity = (viewerId: string | undefined, conversationId: string | null) => `${viewerId ?? ''}:${conversationId ?? ''}`;

/** The viewer's own thread with a teacher. */
export const teacherThread = (conversations: Conversation[], viewerId: string) =>
  conversations.find(({ participants }) => participants.some((person) => person.user_id !== viewerId && person.is_admin));

/**
 * Every conversation the viewer is in, or null when a required read failed.
 *
 * A swallowed error on a required read would yield null data and an empty inbox
 * rendered as if the student had no messages: a swallowed-error AND a
 * truthful-UI violation. The caller keeps what it already shows instead.
 *
 * Reads that do not depend on each other go out together. In a row they were
 * seven round trips; this is three. `onIds` hears which conversations there are
 * after the first.
 */
async function readInbox(viewerId: string, onIds?: (ids: string[]) => void): Promise<Conversation[] | null> {
  const failed = (what: string, error: unknown) => { console.error(`[inbox] load ${what} failed:`, error); return null; };

  const { data: myParts, error: partsError } = await supabase
    .from('conversation_participants')
    .select('conversation_id, last_read_at, home_cleared_at')
    .eq('user_id', viewerId);
  if (partsError) return failed('participants', partsError);

  const convIds = (myParts ?? []).map((p) => p.conversation_id);
  if (convIds.length === 0) return [];
  onIds?.(convIds);

  const lastReadMap = new Map<string, number>(
    (myParts ?? []).map((p) => {
      const timestamp = p.last_read_at ? new Date(p.last_read_at).getTime() : 0;
      return [p.conversation_id, Number.isFinite(timestamp) ? timestamp : 0];
    })
  );
  const homeClearedMap = new Map<string, string | null>(
    (myParts ?? []).map((p) => [p.conversation_id, p.home_cleared_at ?? null])
  );

  // Match the rail badge: a conversation is unread when it contains any
  // incoming message newer than this viewer's read timestamp, even if a
  // later message in the thread was sent by the viewer.
  const readUnread = async () => {
    const readTimes = Array.from(lastReadMap.values()).filter(Number.isFinite);
    const oldestReadAt = readTimes.length ? Math.min(...readTimes) : 0;
    const rows: Array<{ id: string; conversation_id: string; created_at: string }> = [];
    for (let offset = 0; ; offset += 500) {
      const { data: page, error } = await supabase
        .from('messages').select('id, conversation_id, created_at')
        .in('conversation_id', convIds).neq('sender_id', viewerId)
        .gt('created_at', new Date(oldestReadAt).toISOString())
        .order('created_at', { ascending: true }).order('id', { ascending: true }).range(offset, offset + 499);
      if (error) return { rows, error };
      rows.push(...(page ?? []));
      if ((page?.length ?? 0) < 500) return { rows, error: null };
    }
  };

  const [
    { data: convs, error: convsError },
    { data: allParts, error: allPartsError },
    // Last message per conversation via DISTINCT ON RPC (get_latest_messages):
    // exactly one row per conversation, computed in Postgres, no full-table
    // download. RLS on `messages` still governs via SECURITY INVOKER.
    { data: msgs, error: msgsError },
    { rows: unreadMessages, error: unreadMessagesError },
    // Per-conversation attachment presence via RPC: exact across ALL messages in
    // the conversation. Non-fatal: on failure the paperclip is simply missing.
    { data: attConvs, error: attsError },
  ] = await Promise.all([
    supabase.from('conversations').select('*').in('id', convIds).order('last_message_at', { ascending: false }),
    supabase.from('conversation_participants').select('id, conversation_id, user_id, last_read_at').in('conversation_id', convIds),
    supabase.rpc('get_latest_messages', { conv_ids: convIds }),
    readUnread(),
    supabase.rpc('get_conversations_with_attachments', { conv_ids: convIds }),
  ]);
  if (convsError) return failed('conversations', convsError);
  if (allPartsError) return failed('all participants', allPartsError);
  if (msgsError) return failed('messages', msgsError);
  if (unreadMessagesError) return failed('unread messages', unreadMessagesError);
  if (attsError) console.warn('[inbox] attachment presence read failed:', attsError.message);

  const newestUnread = new Map<string, (typeof unreadMessages)[number]>();
  for (const message of unreadMessages) {
    const timestamp = new Date(message.created_at).getTime();
    if (timestamp <= (lastReadMap.get(message.conversation_id) ?? 0)) continue;
    const previous = newestUnread.get(message.conversation_id);
    if (!previous || timestamp > new Date(previous.created_at).getTime()
      || (timestamp === new Date(previous.created_at).getTime() && message.id > previous.id)) {
      newestUnread.set(message.conversation_id, message);
    }
  }

  // Read full bodies only for one newest unread incoming message per thread.
  // Keep the paginated unread scan lean, even for long-unread conversations.
  const readPreviews = async () => {
    const previews = new Map<string, { body: string; created_at: string; sender_id: string }>();
    const previewIds = Array.from(newestUnread.values(), (message) => message.id);
    for (let offset = 0; offset < previewIds.length; offset += 100) {
      const { data, error } = await supabase
        .from('messages').select('id, conversation_id, body, created_at, sender_id')
        .in('id', previewIds.slice(offset, offset + 100));
      if (error) {
        // The unread scan already established fresh counts and timestamps.
        // An optional body preview must not prevent that snapshot from loading.
        console.warn('[inbox] load unread previews failed:', error);
        continue;
      }
      for (const message of data ?? []) {
        previews.set(message.conversation_id, { body: message.body, created_at: message.created_at, sender_id: message.sender_id });
      }
    }
    return previews;
  };

  const [{ data: nameRows, error: namesError }, unreadPreviewMap] = await Promise.all([
    // Resolve display names via SECURITY DEFINER RPC: RLS on `profiles` blocks
    // non-admin cross-user SELECTs, so a direct `.from('profiles').select(...)`
    // silently drops the admin row and leaves the thread titled "Conversation".
    // The RPC returns display_name only for users who share a conversation with
    // the caller.
    supabase.rpc('get_conversation_participant_names', { _user_ids: Array.from(new Set((allParts ?? []).map((p) => p.user_id))) }),
    readPreviews(),
  ]);
  if (namesError) {
    // Non-fatal: names just fall back to "Conversation". Warn, don't blank.
    console.warn('[inbox] participant names RPC failed:', namesError.message);
  }
  const rows = (nameRows ?? []) as Array<{
    user_id: string;
    display_name: string | null;
    is_admin: boolean;
    last_seen_at: string | null;
  }>;
  const nameMap = new Map(rows.map((r) => [r.user_id, r.display_name]));
  const lastSeenMap = new Map(rows.map((r) => [r.user_id, r.last_seen_at]));
  // RLS on user_roles blocks students from reading other users' roles, so
  // admin status is sourced from the RPC (which runs SECURITY DEFINER).
  const adminSet = new Set(rows.filter((r) => r.is_admin).map((r) => r.user_id));
  const lastMsgMap = new Map((msgs ?? []).map((m) => [m.conversation_id, { body: m.body, created_at: m.created_at, sender_id: m.sender_id }]));
  const attachmentConvIds = new Set((attConvs ?? []).map((row) => row.conversation_id));

  return (convs ?? []).map((c) => ({
    ...c,
    participants: (allParts ?? [])
      .filter((p) => p.conversation_id === c.id)
      .map((p) => ({
        id: p.id,
        conversation_id: p.conversation_id,
        user_id: p.user_id,
        last_read_at: p.last_read_at,
        display_name: nameMap.get(p.user_id) ?? null,
        is_admin: adminSet.has(p.user_id),
        last_seen_at: lastSeenMap.get(p.user_id) ?? null,
      })),
    last_message: lastMsgMap.get(c.id) ?? null,
    unread: newestUnread.has(c.id),
    latest_unread_message: unreadPreviewMap.get(c.id) ?? null,
    latest_unread_at: newestUnread.get(c.id)?.created_at ?? null,
    home_cleared_at: homeClearedMap.get(c.id) ?? null,
    hasAttachments: attachmentConvIds.has(c.id),
  }));
}

/** Every message in one conversation with its files, or what to tell the reader when it could not load. */
async function readThread(conversationId: string): Promise<{ messages: Message[] } | { error: string }> {
  const msgs: Array<Omit<Message, 'attachments'>> = [];
  for (let offset = 0; ; offset += 500) {
    const { data: page, error } = await supabase.from('messages').select('*')
      .eq('conversation_id', conversationId).order('created_at', { ascending: true }).order('id', { ascending: true }).range(offset, offset + 499);
    if (error) {
      console.error('[inbox] load thread failed:', error);
      return { error: 'Could not load this conversation' };
    }
    msgs.push(...(page ?? []));
    if ((page?.length ?? 0) < 500) break;
  }
  const ids = msgs.map((m) => m.id);
  // Keep each request below the URL limit even on long-running threads.
  const batches: string[][] = [];
  for (let offset = 0; offset < ids.length; offset += 80) batches.push(ids.slice(offset, offset + 80));
  const files = await Promise.all(batches.map((batch) => supabase.from('message_attachments').select('*').in('message_id', batch)));
  if (files.some(({ error }) => error)) return { error: 'Files could not be loaded. Try again' };
  const attMap = new Map<string, MessageAttachment[]>();
  for (const a of files.flatMap(({ data }) => data ?? [])) {
    const arr = attMap.get(a.message_id) ?? []; arr.push(a as MessageAttachment); attMap.set(a.message_id, arr);
  }
  return { messages: msgs.map((m) => ({ ...m, attachments: attMap.get(m.id) ?? [] })) };
}

/**
 * Has a student's thread with Joshua loaded before they ask for it, and again
 * whenever a newer message lands, so opening it does not wait on the network.
 * Nothing is marked read here: only a reader looking at the thread does that.
 */
export function useThreadReady(viewerId: string | null) {
  const list = useKept(lastInbox);
  const mine = !!viewerId && list?.viewerId === viewerId;
  const thread = mine ? teacherThread(list.conversations, viewerId) : undefined;
  const threadId = thread?.id ?? null;
  const newest = thread?.last_message?.created_at;
  const early = useRef<{ identity: string; read: ReturnType<typeof readThread> } | null>(null);

  useEffect(() => {
    if (!viewerId || mine) return;
    let stopped = false;
    void readInbox(viewerId, (ids) => {
      // A student has one conversation, so its messages need not wait for the rest of the list.
      if (stopped || ids.length !== 1) return;
      const read = readThread(ids[0]);
      read.catch(() => {}); // Whoever takes this read below reports it.
      early.current = { identity: threadIdentity(viewerId, ids[0]), read };
    }).then((conversations) => {
      // An inbox that finished first has the newer list.
      if (!stopped && conversations && lastInbox.get()?.viewerId !== viewerId) lastInbox.set({ viewerId, conversations });
    }).catch((error: unknown) => console.warn('[inbox] early load failed:', error));
    return () => { stopped = true; };
  }, [viewerId, mine]);

  useEffect(() => {
    if (!viewerId || !threadId) return;
    const identity = threadIdentity(viewerId, threadId);
    const before = lastThread.get();
    if (before?.identity === identity && before.messages.at(-1)?.created_at === newest) return;
    let stopped = false;
    const begun = early.current?.identity === identity ? early.current.read : null;
    early.current = null;
    void (begun ?? readThread(threadId)).then((result) => {
      // An open reader that finished first has the newer thread.
      if (!stopped && 'messages' in result && lastThread.get() === before) lastThread.set({ identity, messages: result.messages });
    }).catch((error: unknown) => console.warn('[inbox] early thread load failed:', error));
    return () => { stopped = true; };
  }, [viewerId, threadId, newest]);
}
/**
 * `showLast` hands back the list this page already loaded for the same person
 * while this copy does its own first load. `loading` and `loaded` still describe
 * this copy, so an empty result is never taken as final early.
 */
export function useInbox({ showLast = false }: { showLast?: boolean } = {}) {
  const { user } = useAuth();
  const last = useKept(lastInbox, showLast);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [conversationOwner, setConversationOwner] = useState<string | null>(null);
  const inboxIdentity = useRef(user?.id);
  inboxIdentity.current = user?.id;
  const inboxRequest = useRef(0);
  // Whose list is already on screen. A background refresh (a read receipt, a
  // new message anywhere) must not swap a loaded list for the skeleton: that
  // blink is what made leaving a thread look like it had not registered.
  const loadedFor = useRef<string | null>(null);

  const loadConversations = useCallback(async () => {
    if (!user) {
      lastInbox.set(null);
      lastThread.set(null);
      setConversations([]);
      setLoading(false);
      return;
    }
    const viewerId = user.id;
    const sequence = ++inboxRequest.current;
    const isCurrent = () => inboxIdentity.current === viewerId && inboxRequest.current === sequence;
    if (loadedFor.current !== viewerId) setLoading(true);

    const next = await readInbox(viewerId);
    if (!isCurrent()) return;
    if (!next) {
      setError('Could not load your messages');
      setLoading(false);
      return;
    }

    setError(null);
    setConversationOwner(viewerId);
    setConversations(next);
    lastInbox.set({ viewerId, conversations: next });
    loadedFor.current = viewerId;
    setLoading(false);
  }, [user]);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  // Realtime: refresh on any new message in conversations the user participates in
  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(`inbox-feed-${user.id}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, () => {
        loadConversations();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'conversation_participants', filter: `user_id=eq.${user.id}` }, () => {
        loadConversations();
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'conversation_participants', filter: `user_id=eq.${user.id}` }, () => {
        loadConversations();
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, loadConversations]);

  // A thread view marks itself read after its messages load. Refresh this
  // hook's list after that write so the Unread filter clears immediately in
  // the same tab, even if Realtime is delayed.
  useEffect(() => {
    const handleRead = (event: Event) => {
      // The read is already saved when this fires. Clear the row now, then
      // reconcile with the server, so leaving the thread shows it read at once
      // instead of after the full reload.
      const detail = (event as CustomEvent<{ userId?: string; conversationId?: string; readThrough?: string }>).detail;
      if (detail?.conversationId && detail.readThrough && detail.userId === user?.id) {
        const through = new Date(detail.readThrough).getTime();
        setConversations((prev) => prev.map((c) => {
          if (c.id !== detail.conversationId || !c.unread) return c;
          const newest = c.latest_unread_at ? new Date(c.latest_unread_at).getTime() : 0;
          // A message newer than what was read stays unread.
          if (newest > through) return c;
          return { ...c, unread: false, latest_unread_message: null, latest_unread_at: null };
        }));
      }
      void loadConversations();
    };
    const handleParticipants = () => void loadConversations();
    window.addEventListener('inbox:read', handleRead);
    window.addEventListener('inbox:participants', handleParticipants);
    return () => {
      window.removeEventListener('inbox:read', handleRead);
      window.removeEventListener('inbox:participants', handleParticipants);
    };
  }, [loadConversations, user?.id]);

  const deleteConversation = useCallback(async (conversationId: string) => {
    // Optimistic remove; messages + participants cascade off the conversation row.
    setConversations((prev) => prev.filter((c) => c.id !== conversationId));
    const { error } = await supabase.from('conversations').delete().eq('id', conversationId);
    if (error) {
      // Restore on failure so the list reflects reality.
      await loadConversations();
      throw error;
    }
  }, [loadConversations]);

  // Reading a thread without opening it: Home's message card clears one from
  // the preview, and a card the student has cleared must not keep counting as
  // unread anywhere else. Same write ConversationView does on open, so the
  // rail badge and the inbox agree with the card.
  const markConversationRead = useCallback(async (conversationId: string) => {
    if (!user || conversationOwner !== user.id) return;
    const through = conversations.find((conversation) => conversation.id === conversationId)?.last_message?.created_at;
    if (!through) return;
    await acknowledgeConversationMessages(user.id, conversationId, through);
  }, [user, conversations, conversationOwner]);

  /**
   * Clear a thread off the Classroom Home card, through the message the viewer
   * was actually looking at.
   *
   * This is deliberately NOT mark-as-read and NOT a delete. The conversation,
   * its messages and its unread state are all left alone, so the inbox still
   * shows the thread as unread and every per-student surface keeps its dot.
   * Clearing only says "not on my Home screen". Because the watermark is the
   * message's own timestamp rather than now(), a message that arrives while
   * the request is in flight is never swallowed - it is newer, so it comes
   * back to Home as new, which is the whole point.
   */
  const clearConversationFromHome = useCallback(async (conversationId: string, throughIso: string) => {
    if (!user) return;
    const previous = conversations;
    setConversations((prev) =>
      prev.map((c) => (c.id === conversationId ? { ...c, home_cleared_at: throughIso } : c)),
    );
    const { error: clearError } = await supabase
      .from('conversation_participants')
      .update({ home_cleared_at: throughIso })
      .eq('conversation_id', conversationId)
      .eq('user_id', user.id);
    if (clearError) {
      // Put the card back rather than leave it hidden on a write that failed:
      // a silently-swallowed clear is a message the viewer never sees again.
      console.error('[inbox] clear-from-home failed:', clearError);
      setConversations(previous);
      throw clearError;
    }
    window.dispatchEvent(new CustomEvent('inbox:home-cleared'));
  }, [user, conversations]);

  const ownedConversations = conversationOwner === user?.id ? conversations
    : last && last.viewerId === user?.id ? last.conversations : [];
  const unreadCount = ownedConversations.filter((c) => c.unread).length;

  return {
    conversations: ownedConversations,
    loaded: !!user && conversationOwner === user.id,
    loading: loading || (!!user && conversationOwner !== user.id && !error),
    error,
    unreadCount,
    refresh: loadConversations,
    deleteConversation,
    clearConversationFromHome,
    markConversationRead,
  };
}

/** Acknowledge only messages actually loaded for this viewer, never client wall-clock time. */
export async function acknowledgeConversationMessages(userId: string, conversationId: string, through: string) {
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (auth.user?.id !== userId) throw new Error('The signed-in reader changed before this conversation could be marked read');
  const { data, error } = await supabase.from('conversation_participants')
    .update({ last_read_at: through })
    .eq('conversation_id', conversationId).eq('user_id', userId)
    .or(`last_read_at.is.null,last_read_at.lt.${through}`).select('conversation_id,last_read_at');
  if (error) throw error;
  if (!data?.length) {
    const { data: participant, error: verifyError } = await supabase.from('conversation_participants')
      .select('last_read_at').eq('conversation_id', conversationId).eq('user_id', userId).maybeSingle();
    if (verifyError) throw verifyError;
    if (!participant?.last_read_at || new Date(participant.last_read_at).getTime() < new Date(through).getTime()) {
      throw new Error('Could not confirm that this conversation was marked read');
    }
  }
  try { await clearConversationNotifications(userId, conversationId, through); }
  catch (notificationError) { console.warn('[inbox] message notification reconciliation failed:', notificationError); }
  window.dispatchEvent(new CustomEvent('inbox:read', { detail: { userId, conversationId, readThrough: through } }));
}

/** `showLast` shows the copy of this thread the page already has while a fresh one loads. */
export function useConversationMessages(conversationId: string | null, readEnabled = true, showLast = false) {
  const { user } = useAuth();
  const userId = user?.id;
  const identity = threadIdentity(userId, conversationId);
  const last = useKept(lastThread, showLast);
  const ready = !!conversationId && !!userId && last?.identity === identity ? last.messages : null;
  const identityRef = useRef(identity);
  identityRef.current = identity;
  const request = useRef(0);
  const [snapshot, setSnapshot] = useState<{ identity: string; messages: Message[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [foreground, setForeground] = useState(() => document.visibilityState === 'visible' && document.hasFocus());
  const messages = useMemo(() => snapshot?.identity === identity ? snapshot.messages : ready ?? [], [identity, snapshot, ready]);

  useEffect(() => {
    const update = () => setForeground(document.visibilityState === 'visible' && document.hasFocus());
    document.addEventListener('visibilitychange', update);
    window.addEventListener('focus', update);
    window.addEventListener('blur', update);
    return () => {
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('focus', update);
      window.removeEventListener('blur', update);
    };
  }, []);

  const load = useCallback(async () => {
    const sequence = ++request.current;
    if (!conversationId || !userId) { setSnapshot(null); setLoading(false); setError(null); return; }
    const current = () => identityRef.current === identity && request.current === sequence;
    setLoading(true);
    setError(null);
    const result = await readThread(conversationId);
    if (!current()) return;
    if ('error' in result) { setError(result.error); setLoading(false); return; }
    setSnapshot({ identity, messages: result.messages });
    if (showLast) lastThread.set({ identity, messages: result.messages });
    setLoading(false);
  }, [conversationId, userId, identity, showLast]);

  const deleteMessage = useCallback(async (messageId: string) => {
    const startedAs = identityRef.current;
    const { error } = await supabase.from('messages').delete().eq('id', messageId);
    if (error) throw error;
    if (identityRef.current !== startedAs) return;
    setSnapshot((prev) => prev?.identity === startedAs ? { ...prev, messages: prev.messages.filter((m) => m.id !== messageId) } : prev);
    const copy = lastThread.get();
    if (copy?.identity === startedAs) lastThread.set({ ...copy, messages: copy.messages.filter((m) => m.id !== messageId) });
  }, []);

  useEffect(() => { void load(); return () => { request.current++; }; }, [load]);

  const acknowledged = useRef(new Map<string, string>());
  useEffect(() => { acknowledged.current.delete(identity); }, [identity]);
  useEffect(() => {
    if (!conversationId || !userId || !readEnabled || !foreground || loading || error || snapshot?.identity !== identity) return;
    const through = messages.filter((message) => message.sender_id !== userId)
      .reduce<string | null>((latest, message) => !latest || new Date(message.created_at) > new Date(latest) ? message.created_at : latest, null);
    if (!through || (acknowledged.current.get(identity) ?? '') >= through) return;
    acknowledged.current.set(identity, through);
    void acknowledgeConversationMessages(userId, conversationId, through).catch((markError) => {
      if (acknowledged.current.get(identity) === through) acknowledged.current.delete(identity);
      console.warn('[inbox] mark-as-read failed:', markError);
    });
  }, [conversationId, userId, identity, messages, snapshot, readEnabled, foreground, loading, error]);

  useEffect(() => {
    if (!conversationId || !userId) return;
    const channel = supabase.channel(`conv-${userId}-${conversationId}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` }, () => void load())
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [conversationId, userId, load]);
  return { messages, loading: !ready && (loading || (!!conversationId && !!userId && snapshot?.identity !== identity && !error)), error, refresh: load, deleteMessage };
}
