import { useStudentDesign } from '@/components/student693/StudentDesign'
import { useSavedMessages } from '@/components/student693/useSavedMessages'
import { TutorHeader } from '@/components/student693/TutorHeader';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ChevronDown, Clock3, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { useConversationMessages, type Conversation, type Message, type MessageAttachment } from '@/hooks/useInbox';
import { useMessageReactions } from '@/hooks/useMessageReactions';
import { useTypingIndicator } from '@/hooks/useTypingIndicator';
import { MessageBubble } from './MessageBubble';
import { MessageComposer, type ComposerSeed, type PendingHandlers } from './MessageComposer';
import { AdminIntelligencePanel } from './AdminIntelligencePanel';
import { formatParticipantName } from '@/lib/displayName';
import { useUserPermissions } from '@/hooks/useUserPermissions';
import { initialsFromName } from './inboxDisplay';
import { AttachmentPreviewSheet } from './AttachmentPreviewSheet';
import { buildDaySections } from './messageClusters';
import { ReplyQuote } from './ReplyQuote';
import { replyPreviewText, resolveReplyQuote, type ReplyDraft, type ReplyQuoteData } from './replyUtils';
import { isParticipantOnline } from './inboxPresence';
import { useSentWork } from './useSentWork';
import { readWorkMessage } from './workMessage';
import { isVisibleHelpAttachment } from '@/lib/inboxAttachments';
import './inbox-thread.css';

interface Props {
  conversation: Conversation;
  onBack?: () => void;
  onMessageSent?: () => void;
  /** When true, suppress the internal header — for embedded use inside a
   *  containing surface (e.g. FloatingMessenger) that renders its own. */
  hideHeader?: boolean;
  compact?: boolean;
  emptyStateLabel?: string;
  studentFacing?: boolean;
  /**
   * 'panel' (default) is the two-pane behaviour: the back button and the
   * identity block only show on mobile, because a sibling thread list supplies
   * both on desktop. 'stage' is for the standalone /inbox surface, where the
   * conversation owns the whole center stage and there is no list beside it —
   * back and identity must be visible at every width.
   */
  layout?: 'panel' | 'stage';
  contextDraft?: string | null;
}

const JOSHUA_ROBOT_AVATAR_SRC = '/mainhub/joshua-robot-avatar.png';

/** Distance (px) from the bottom within which we treat the reader as "caught
 *  up" and keep auto-scrolling on new messages. */
const NEAR_BOTTOM_PX = 120;

/** What the drawer shows of the thread: everything, only the work Joshua sent, or only files. */
type Lens = 'all' | 'work' | 'files';

interface PendingMessage {
  localId: string;
  body: string;
  createdAtMs: number;
  status: 'sending' | 'failed';
  replyToId?: string | null;
}

const STUDENT_PROMPTS = [
  'Can we go over a question from my homework?',
  'I keep missing the same question type. Can you help?',
  'Here is where I am in my studying this week.',
];

function ConversationSkeleton() {
  return (
    <div className="px-4 py-5 space-y-5">
      <div className="flex flex-col items-start gap-1.5">
        <div className="h-2 rounded bg-[var(--msg-line)] animate-pulse w-12 ml-1" />
        <div className="h-9 w-48 rounded-2xl rounded-bl-md bg-[var(--msg-line)] animate-pulse" />
        <div className="h-9 w-36 rounded-2xl bg-[var(--msg-line)] animate-pulse" />
      </div>
      <div className="flex flex-col items-end gap-1.5">
        <div className="h-9 w-56 rounded-2xl rounded-br-md bg-[var(--msg-line)]/70 animate-pulse" />
      </div>
      <div className="flex flex-col items-start gap-1.5">
        <div className="h-9 w-64 rounded-2xl rounded-bl-md bg-[var(--msg-line)] animate-pulse" />
      </div>
      <div className="flex flex-col items-end gap-1.5">
        <div className="h-9 w-44 rounded-2xl rounded-br-md bg-[var(--msg-line)]/70 animate-pulse" />
        <div className="h-9 w-60 rounded-2xl bg-[var(--msg-line)]/70 animate-pulse" />
      </div>
    </div>
  );
}

function TypingIndicatorRow({ name }: { name: string }) {
  return (
    <div className="flex items-center gap-2.5 px-1 pb-1">
      <div className="flex items-center gap-1 rounded-[16px] rounded-bl-[5px] border border-[var(--msg-line)] bg-[var(--msg-bubble-paper)] px-3.5 py-2.5 shadow-[var(--msg-shadow)]">
        <span className="msgs-typing-dot h-1.5 w-1.5 rounded-full bg-[var(--msg-meta)]" />
        <span className="msgs-typing-dot h-1.5 w-1.5 rounded-full bg-[var(--msg-meta)]" />
        <span className="msgs-typing-dot h-1.5 w-1.5 rounded-full bg-[var(--msg-meta)]" />
      </div>
      <span className="text-[12px] font-medium text-[var(--msg-meta)]">{name} is typing…</span>
    </div>
  );
}

export function ConversationView({
  conversation,
  onBack,
  onMessageSent,
  hideHeader = false,
  compact = false,
  emptyStateLabel = 'No communication logged',
  studentFacing = false,
  layout = 'panel',
  contextDraft = null,
}: Props) {
  const stageLayout = layout === 'stage';
  const { user } = useAuth();
  const { is_admin } = useUserPermissions();
  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase.channel(`receipt-${user.id}-${conversation.id}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'conversation_participants', filter: `conversation_id=eq.${conversation.id}` }, (payload) => {
        if (payload.new.user_id !== user.id) window.dispatchEvent(new CustomEvent('inbox:participants', { detail: { conversationId: conversation.id } }));
      }).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [conversation.id, user?.id]);
  const reducedMotion = useReducedMotion();
  const scrollRef = useRef<HTMLDivElement>(null);
  const nearBottomRef = useRef(true);
  const [readerAtBottom, setReaderAtBottom] = useState(true);
  const [readerVisible, setReaderVisible] = useState(false);
  const [lens, setLensState] = useState<Lens>('all');
  const lensRef = useRef<Lens>('all');
  // Looking at the work or the files is not reading the conversation, so nothing is marked read from there.
  const { messages, loading, error: threadError, refresh, deleteMessage } = useConversationMessages(conversation.id, readerVisible && readerAtBottom && lens === 'all');
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => setReaderVisible(entry.isIntersecting));
    observer.observe(element);
    return () => observer.disconnect();
  }, [conversation.id, user?.id]);
  const reactions = useMessageReactions(conversation.id);
  const prevCountRef = useRef(0);
  const [showScrollPill, setShowScrollPill] = useState(false);
  const [newWhileAway, setNewWhileAway] = useState(0);
  const [previewAttachment, setPreviewAttachment] = useState<MessageAttachment | null>(null);
  const [pending, setPending] = useState<PendingMessage[]>([]);
  const [composerSeed, setComposerSeed] = useState<ComposerSeed | null>(null);
  const [replyTo, setReplyTo] = useState<ReplyDraft | null>(null);
  const jumpAfterLens = useRef<string | null>(null);

  const setLens = useCallback((next: Lens) => {
    lensRef.current = next;
    setLensState(next);
  }, []);

  useEffect(() => {
    setReplyTo(null);
    setLens('all');
    nearBottomRef.current = true;
    prevCountRef.current = 0;
    setReaderAtBottom(true);
    setShowScrollPill(false);
    setNewWhileAway(0);
  }, [conversation.id, user?.id, setLens]);

  const { otherTyping, broadcastTyping, broadcastStopped } = useTypingIndicator(
    conversation.id,
    user?.id ?? null,
  );

  const canDeleteMessage = useCallback(
    (message: Message) => !!user && (message.sender_id === user.id || is_admin),
    [user, is_admin],
  );

  const handleDeleteMessage = useCallback(
    (messageId: string) => {
      void deleteMessage(messageId)
        .then(() => {
          toast.success('Message deleted');
          onMessageSent?.();
        })
        .catch((error: unknown) => {
          toast.error(error instanceof Error ? error.message : 'Could not delete the message');
        });
    },
    [deleteMessage, onMessageSent],
  );

  const messagesById = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);

  const authorOf = useCallback(
    (senderId: string) => {
      if (senderId === user?.id) return 'You';
      const participant = conversation.participants.find((p) => p.user_id === senderId);
      if (participant?.is_admin) return 'Joshua';
      return participant?.display_name?.trim() || 'Student';
    },
    [conversation.participants, user?.id],
  );

  const resolveQuote = useCallback(
    (message: Message): ReplyQuoteData | null =>
      resolveReplyQuote(message.reply_to_message_id, messagesById, authorOf),
    [messagesById, authorOf],
  );

  const handleReply = useCallback(
    (message: Message) => {
      setReplyTo({
        id: message.id,
        author: authorOf(message.sender_id),
        text: replyPreviewText(message),
      });
    },
    [authorOf],
  );

  const cancelReply = useCallback(() => setReplyTo(null), []);

  const jumpToMessage = useCallback(
    (messageId: string) => {
      const root = scrollRef.current;
      const target = root?.querySelector<HTMLElement>(`[data-message-id="${messageId}"]`);
      if (!target) {
        // It is in the conversation but not in this view of it.
        if (lensRef.current === 'all') return;
        jumpAfterLens.current = messageId;
        setLens('all');
        return;
      }
      target.scrollIntoView({ block: 'center', behavior: reducedMotion ? 'auto' : 'smooth' });
      target.classList.remove('msgs-jump-flash');
      void target.offsetWidth; // restart the animation if it is already running
      target.classList.add('msgs-jump-flash');
      window.setTimeout(() => target.classList.remove('msgs-jump-flash'), 1400);
    },
    [reducedMotion, setLens],
  );

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
    nearBottomRef.current = nearBottom;
    setReaderAtBottom(nearBottom);
    setShowScrollPill(!nearBottom);
    if (nearBottom && lensRef.current === 'all') setNewWhileAway(0);
  }, []);

  const scrollToBottom = useCallback(
    (smooth: boolean) => {
      const el = scrollRef.current;
      if (!el) return;
      el.scrollTo({ top: el.scrollHeight, behavior: smooth && !reducedMotion ? 'smooth' : 'auto' });
      if (lensRef.current === 'all') setNewWhileAway(0);
      nearBottomRef.current = true;
      setReaderAtBottom(true);
    },
    [reducedMotion],
  );

  // Auto-scroll only while the reader is already caught up; when they've
  // scrolled up into history, count arrivals for the jump pill instead.
  useEffect(() => {
    const firstLoad = prevCountRef.current === 0;
    const grew = messages.length > prevCountRef.current;
    prevCountRef.current = messages.length;
    if (lensRef.current === 'all' && (nearBottomRef.current || firstLoad)) {
      scrollToBottom(!firstLoad);
    } else if (grew) {
      setNewWhileAway((n) => n + 1);
    }
  }, [messages.length, pending.length, otherTyping, scrollToBottom]);

  // A card that gains its due date, or a picture that loads, must not leave the last message out of sight.
  const threadRef = useRef<HTMLDivElement>(null);
  const hasThread = !loading && !threadError && messages.length + pending.length > 0;
  useEffect(() => {
    if (!hasThread || !threadRef.current || !scrollRef.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => { if (nearBottomRef.current) scrollToBottom(false); });
    observer.observe(threadRef.current);
    observer.observe(scrollRef.current);
    return () => observer.disconnect();
  }, [hasThread, scrollToBottom]);

  // Each view of the thread opens at its newest entry, unless a quote asked for one message.
  const shownLens = useRef(lens);
  useEffect(() => {
    if (shownLens.current === lens) return;
    shownLens.current = lens;
    const wanted = jumpAfterLens.current;
    jumpAfterLens.current = null;
    if (wanted) jumpToMessage(wanted);
    else scrollToBottom(false);
  }, [lens, jumpToMessage, scrollToBottom]);

  // Reconcile optimistic sends: once the real row shows up in the fetched
  // thread, drop the matching pending bubble.
  useEffect(() => {
    if (pending.length === 0 || !user) return;
    setPending((prev) =>
      prev.filter(
        (p) =>
          p.status === 'failed' ||
          !messages.some(
            (m) =>
              m.sender_id === user.id &&
              m.body === p.body &&
              new Date(m.created_at).getTime() >= p.createdAtMs - 60_000,
          ),
      ),
    );
  }, [messages, pending.length, user]);

  const pendingHandlers = useMemo<PendingHandlers>(
    () => ({
      onPendingStart: ({ localId, body, replyToId }) => {
        setLens('all');
        setPending((prev) => [
          ...prev,
          { localId, body, replyToId: replyToId ?? null, createdAtMs: Date.now(), status: 'sending' },
        ]);
      },
      onPendingResolve: (localId, ok) => {
        if (ok) return; // success is reconciled against the fetched thread
        setPending((prev) =>
          prev.map((p) => (p.localId === localId ? { ...p, status: 'failed' } : p)),
        );
      },
    }),
    [setLens],
  );

  const retryPending = useCallback(
    async (localId: string) => {
      const item = pending.find((p) => p.localId === localId);
      if (!item || !user) return;
      setPending((prev) =>
        prev.map((p) => (p.localId === localId ? { ...p, status: 'sending' } : p)),
      );
      const { error } = await supabase
        .from('messages')
        .insert({
          conversation_id: conversation.id,
          sender_id: user.id,
          body: item.body,
          ...(item.replyToId ? { reply_to_message_id: item.replyToId } : {}),
        });
      if (error) {
        setPending((prev) =>
          prev.map((p) => (p.localId === localId ? { ...p, status: 'failed' } : p)),
        );
        toast.error('Still could not send. Check your connection and retry.');
        return;
      }
      refresh();
      onMessageSent?.();
    },
    [pending, user, conversation.id, refresh, onMessageSent],
  );

  // Where the reader left off, kept from the moment the thread opened. Opening it marks everything read.
  const opened = useRef<{ thread: string; at: number; readTo: number | null } | null>(null);
  if (opened.current?.thread !== conversation.id) {
    const read = conversation.participants.find((p) => p.user_id === user?.id)?.last_read_at;
    opened.current = { thread: conversation.id, at: Date.now(), readTo: read ? new Date(read).getTime() : null };
  }
  const firstNewId = useMemo(() => {
    const { at, readTo } = opened.current!;
    if (readTo === null) return null;
    return messages.find((m) => {
      const sent = new Date(m.created_at).getTime();
      return m.sender_id !== user?.id && sent > readTo && sent <= at;
    })?.id ?? null;
  }, [messages, user?.id]);

  const workIds = useMemo(() => new Set(messages.filter((m) => readWorkMessage(m.body ?? '')).map((m) => m.id)), [messages]);
  const fileCount = useMemo(() => messages.reduce((n, m) => n + m.attachments.filter(isVisibleHelpAttachment).length, 0), [messages]);
  const shown = useMemo(
    () => lens === 'work' ? messages.filter((m) => workIds.has(m.id))
      : lens === 'files' ? messages.filter((m) => m.attachments.some(isVisibleHelpAttachment)) : messages,
    [lens, messages, workIds],
  );
  const sections = useMemo(
    () => (user ? buildDaySections(shown, conversation.participants, user.id, firstNewId) : []),
    [shown, conversation.participants, user, firstNewId],
  );

  const others = user
    ? conversation.participants.filter((p) => p.user_id !== user.id)
    : [];
  const primaryOther = others[0] ?? null;
  const participantOnline = isParticipantOnline(primaryOther?.last_seen_at);
  const otherLastReadAt = primaryOther?.last_read_at ?? null;
  // Find the id of the caller's most-recently-sent message that the other
  // participant has already opened past — that's the one we mark "Seen".
  const lastSeenOwnMessageId = useMemo(() => {
    if (!user || !otherLastReadAt) return null;
    const readMs = new Date(otherLastReadAt).getTime();
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.sender_id !== user.id) continue;
      if (new Date(m.created_at).getTime() <= readMs) return m.id;
    }
    return null;
  }, [messages, otherLastReadAt, user]);
  const formattedNames = others
    .map((o) => formatParticipantName(o.display_name, o.is_admin))
    .filter((n) => n && n !== 'User');

  const adminView = is_admin && !studentFacing;
  const redesign = useStudentDesign();
  const newHeader = redesign && !adminView && stageLayout && !hideHeader;
  const bookmarks=useSavedMessages(newHeader?user?.id:undefined,conversation.id)
  /** The student's own view of the thread: their messages on the right, in ink. */
  const studentStage = newHeader || (redesign && !adminView && compact);
  const workState = useSentWork();

  const headerName = adminView
    ? formattedNames.join(', ') || conversation.subject || 'Conversation'
    : formattedNames.find((n) => n) || 'Joshua';
  const headerSubtitle = adminView
    ? conversation.subject || 'Student message thread'
    : 'Your coach';
  const typingName = adminView ? (formattedNames[0] || 'Student') : 'Joshua';

  const headerInitial = useMemo(() => {
    if (!adminView) return 'J';
    return initialsFromName(headerName);
  }, [adminView, headerName]);

  if (!user) return null;

  // A message on its way sits where it will land.
  const ownRight = studentStage || is_admin;

  return (
    <div className={cn('msgs-scope flex h-full flex-col', studentStage ? 'msg-stage' : stageLayout ? 'msgs-stage-paper' : 'bg-[var(--msg-page)]')}>
      {studentStage && compact && hideHeader && (
        <div className="msg-cap">
          <span className="msg-bead" aria-hidden="true">J</span>
          <p><strong>Joshua</strong><span data-online={participantOnline || undefined}>{participantOnline ? 'Online now' : 'Away'}</span></p>
          {workIds.size > 0 || fileCount > 0 ? (
            <div className="msg-lens" role="group" aria-label="Show in this conversation">
              <button type="button" aria-pressed={lens === 'all'} onClick={() => setLens('all')}>All</button>
              {workIds.size > 0 ? <button type="button" aria-pressed={lens === 'work'} onClick={() => setLens('work')}>Work <span>{workIds.size}</span></button> : null}
              {fileCount > 0 ? <button type="button" aria-pressed={lens === 'files'} onClick={() => setLens('files')}>Files <span>{fileCount}</span></button> : null}
            </div>
          ) : null}
        </div>
      )}
      {!hideHeader && newHeader && <TutorHeader key={conversation.id} messages={messages} online={!!participantOnline} jump={jumpToMessage} saved={bookmarks.saved}/>}
      {newHeader && bookmarks.failure && <p role="alert">Saved messages are unavailable in this browser. Your conversation is still here.</p>}
      {!hideHeader && !newHeader && (
        <div className="flex shrink-0 flex-col border-b border-[var(--msg-line)] bg-[var(--msg-panel)]">
          <div className={cn('flex items-center gap-4 px-4 py-3.5', stageLayout ? 'sm:px-6' : 'sm:px-6 lg:px-8')}>
            {onBack && (
              <Button
                variant="ghost"
                size="icon"
                onClick={onBack}
                className={cn('-ml-2 rounded-xl text-[var(--msg-ink)] hover:bg-[var(--msg-hover)]', !stageLayout && 'md:hidden')}
                aria-label="Back"
              >
                <ArrowLeft className="w-4 h-4" />
              </Button>
            )}
            <div className={cn('relative shrink-0', !stageLayout && 'md:hidden')}>
              <div
                className={cn(
                  'flex h-11 w-11 items-center justify-center overflow-hidden rounded-full text-[13px] font-black tracking-tight shadow-[var(--msg-shadow)]',
                  adminView
                    ? 'bg-[var(--msg-bubble-ink)] text-[var(--msg-bubble-ink-text)]'
                    : 'bg-[#070b11] ring-1 ring-black/10',
                )}
                aria-hidden="true"
              >
                {adminView ? (
                  headerInitial
                ) : (
                  <img
                    src={JOSHUA_ROBOT_AVATAR_SRC}
                    alt=""
                    draggable={false}
                    onError={(event) => {
                      event.currentTarget.style.display = 'none';
                    }}
                    className="h-full w-full object-cover"
                  />
                )}
              </div>
              <span
                className={cn(
                  'absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[var(--msg-panel)]',
                  participantOnline ? 'bg-emerald-500 msgs-presence-online' : 'bg-[var(--msg-meta-soft)]',
                )}
                aria-hidden="true"
              />
            </div>

            <div className={cn('min-w-0 flex-1', !stageLayout && 'md:hidden')}>
              <div className={cn(
                'truncate font-black leading-tight tracking-tight text-[var(--msg-ink)]',
                stageLayout ? 'text-base' : 'text-xl',
              )}>
                {headerName}
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 truncate text-xs font-semibold text-[var(--msg-meta)]">
                <span>{adminView ? headerSubtitle : 'Your coach'}</span>
                <span className="h-1 w-1 rounded-full bg-[var(--msg-meta-soft)]" aria-hidden="true" />
                <span className={cn(participantOnline && 'text-[var(--msg-online)]')}>
                  {participantOnline ? 'Online now' : 'Away'}
                </span>
              </div>
            </div>

            {adminView && (
              <div className={cn(
                'hidden min-w-0 items-center gap-4 md:flex',
                stageLayout ? 'shrink-0 justify-end' : 'flex-1 justify-between',
              )}>
                <div className={cn('min-w-0', stageLayout && 'hidden')}>
                  <div className="truncate text-base font-black leading-tight text-[var(--msg-ink)]">{headerName}</div>
                  <div className="mt-1 truncate text-xs font-semibold text-[var(--msg-meta)]">{headerSubtitle}</div>
                </div>
                <div className="flex shrink-0 flex-wrap justify-end gap-2 text-[10px] font-black uppercase tracking-[0.1em]">
                  <span className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5',
                    participantOnline
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-400'
                      : 'border-[var(--msg-line)] bg-[var(--msg-page)] text-[var(--msg-meta)]',
                  )}>
                    <span className={cn('w-1.5 h-1.5 rounded-full', participantOnline ? 'bg-emerald-500 msgs-presence-online' : 'bg-[var(--msg-meta-soft)]')} />
                    {participantOnline ? 'Online' : 'Away'}
                  </span>
                  <Popover>
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 rounded-full bg-[var(--msg-bubble-ink)] px-3 py-1.5 text-[var(--msg-bubble-ink-text)] transition hover:opacity-90"
                      >
                        Context
                        <ChevronDown className="h-3 w-3" />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent align="end" className="w-[360px] max-w-[calc(100vw-2rem)] border-0 bg-transparent p-0 shadow-none">
                      <AdminIntelligencePanel
                        conversation={conversation}
                        ownId={user.id}
                        className="!flex max-h-[72vh] w-full overflow-hidden rounded-2xl border border-[#1f2633] shadow-[0_24px_70px_rgba(0,0,0,0.30)]"
                      />
                    </PopoverContent>
                  </Popover>
                </div>
              </div>
            )}
            {!adminView && (
              <div className="hidden md:flex items-center gap-2 text-[11px] font-semibold text-[var(--msg-meta)]">
                <span className={cn('h-2 w-2 rounded-full', participantOnline ? 'bg-emerald-500 msgs-presence-online' : 'bg-[var(--msg-meta-soft)]')} />
                <span className={cn(participantOnline && 'text-[var(--msg-online)]')}>
                  {participantOnline ? 'Joshua is online' : 'Joshua is away'}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      <div className={cn('relative flex-1 min-h-0', studentStage && 'msg-well')}>
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className={cn(
            // overflow-x-hidden: a message pulled right for a reply may travel
            // into the page padding and must never add a sideways scrollbar.
            'msg-scroll flex h-full flex-col overflow-y-auto overflow-x-hidden scrollbar-thin scrollbar-thumb-border',
            compact ? 'px-4 pt-3 pb-5' : stageLayout ? 'px-4 py-8 sm:px-8' : 'px-6 py-8 lg:px-10',
          )}
        >
          {loading ? (
            <ConversationSkeleton />
          ) : threadError ? (
            <div className="mx-auto max-w-sm rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-center text-sm text-destructive">
              <div>{threadError}.</div>
              <Button size="sm" variant="outline" className="mt-3" onClick={() => refresh()}>
                Retry
              </Button>
            </div>
          ) : messages.length === 0 && pending.length === 0 ? (
            studentFacing || !adminView ? (
              <div className={cn('mx-auto my-auto w-full max-w-md text-center', compact ? 'py-10' : 'py-16')}>
                <span className="msg-bead mx-auto" data-large aria-hidden="true">J</span>
                <div className="mt-5 text-[22px] leading-tight text-[var(--msg-ink)] [font-family:var(--serif693)]">
                  Start the conversation with Joshua
                </div>
                <p className="mt-1.5 text-sm text-[var(--msg-meta)]">
                  Keep your questions, homework and screenshots together here.
                </p>
                <div className="mt-6 flex flex-col items-center gap-2">
                  {STUDENT_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => setComposerSeed({ text: prompt, nonce: Date.now() })}
                      className="msg-prompt"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className={cn('my-auto text-center text-sm font-medium text-[var(--msg-meta-soft)]', compact ? 'py-16' : 'py-32')}>
                {emptyStateLabel}
              </div>
            )
          ) : (
            <div ref={threadRef} className={cn(
              'mx-auto mt-auto w-full',
              compact ? 'space-y-5 max-w-none' : 'space-y-8',
              !compact && (adminView ? 'max-w-4xl' : 'max-w-3xl'),
            )}>
              {sections.map((section) => (
                <div key={section.key} className="space-y-5">
                  <div className={cn('flex justify-center', studentStage ? 'msg-day' : compact ? 'my-5' : 'my-8')}>
                    <span className={studentStage ? undefined : 'rounded-full border border-[var(--msg-line)] bg-[var(--msg-panel)] px-3.5 py-1 text-[12px] font-semibold text-[var(--msg-meta)] shadow-[var(--msg-shadow)]'}>
                      {section.label}
                    </span>
                  </div>
                  {section.clusters.map((cluster) => (
                    <Fragment key={`${section.key}-${cluster.senderId}-${cluster.createdAt}`}>
                    {cluster.startsNew ? <div className="msg-new" role="separator" aria-label="New messages">New</div> : null}
                    <MessageBubble
                      studentStage={studentStage}
                      bookmarks={newHeader?bookmarks:undefined}
                      workState={studentStage ? workState : undefined}
                      cluster={cluster}
                      onPreviewAttachment={setPreviewAttachment}
                      canDeleteMessage={canDeleteMessage}
                      onDeleteMessage={handleDeleteMessage}
                      lastSeenOwnMessageId={lastSeenOwnMessageId}
                      otherLastReadAt={otherLastReadAt}
                      onReply={handleReply}
                      resolveQuote={resolveQuote}
                      onJumpToMessage={jumpToMessage}
                      reactions={reactions.ready ? (message) => reactions.of(message.id).map(({ userId, emoji }) => ({ emoji, mine: userId === user?.id, name: authorOf(userId) })) : undefined}
                      onReact={(message, emoji) => reactions.react(message.id, emoji)}
                    />
                    </Fragment>
                  ))}
                </div>
              ))}

              <AnimatePresence>
                {pending.map((p) => (
                  <motion.div
                    key={p.localId}
                    initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.18, ease: 'easeOut' }}
                    className={cn('flex w-full', ownRight ? 'justify-end' : 'justify-start')}
                  >
                    <div className={cn('flex max-w-[520px] flex-col gap-1', ownRight ? 'items-end' : 'items-start')}>
                      <div
                        data-tone={ownRight ? 'ink' : 'paper'}
                        className={cn(
                          'msg-bubble break-words whitespace-pre-wrap px-[18px] py-[13px] text-[15px] leading-[1.6]',
                          ownRight ? 'rounded-[18px] rounded-br-[5px]' : 'rounded-[18px] rounded-bl-[5px]',
                          p.status === 'sending' && 'opacity-70',
                        )}
                      >
                        {(() => {
                          const pendingQuote = resolveReplyQuote(p.replyToId, messagesById, authorOf);
                          return pendingQuote ? (
                            <ReplyQuote
                              quote={pendingQuote}
                              tone={ownRight ? 'ink' : 'paper'}
                              onJump={jumpToMessage}
                            />
                          ) : null;
                        })()}
                        {p.body}
                      </div>
                      {p.status === 'sending' ? (
                        <span className="flex items-center gap-1 pr-1 text-[12px] font-medium text-[var(--msg-meta)]">
                          <Clock3 className="h-3 w-3 animate-pulse" aria-hidden="true" />
                          Sending…
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void retryPending(p.localId)}
                          className="flex min-h-[44px] items-center gap-1.5 pr-1 text-[13px] font-semibold text-[var(--msg-ink)] underline underline-offset-2"
                        >
                          <RotateCcw className="h-3 w-3" aria-hidden="true" />
                          Not sent. Tap to try again
                        </button>
                      )}
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>

              {otherTyping ? <TypingIndicatorRow name={typingName} /> : null}
            </div>
          )}
        </div>

        <AnimatePresence>
          {(showScrollPill || (lens !== 'all' && newWhileAway > 0)) && (
            <motion.button
              type="button"
              initial={reducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.16 }}
              onClick={() => { if (lens !== 'all' && newWhileAway > 0) setLens('all'); else scrollToBottom(true); }}
              className="msg-latest"
              aria-label="Jump to latest messages"
            >
              <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
              {newWhileAway > 0 ? `${newWhileAway} new` : 'Latest'}
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      <div className={cn('shrink-0', studentStage ? 'msg-dock' : 'border-t border-[var(--msg-line)] bg-[var(--msg-panel)]/95 backdrop-blur-md')}>
        <MessageComposer
          key={JSON.stringify([user?.id, conversation.id])}
          contextDraft={contextDraft}
          conversationId={conversation.id}
          onPartialSave={() => { refresh(); onMessageSent?.(); }}
          onSent={() => { refresh(); onMessageSent?.(); }}
          studentFacing={studentFacing}
          seed={composerSeed}
          pendingHandlers={pendingHandlers}
          onTyping={broadcastTyping}
          onTypingStop={broadcastStopped}
          replyTo={replyTo}
          onCancelReply={cancelReply}
        />
      </div>

      <AttachmentPreviewSheet
        attachment={previewAttachment}
        open={!!previewAttachment}
        onOpenChange={(open) => {
          if (!open) setPreviewAttachment(null);
        }}
      />
    </div>
  );
}
