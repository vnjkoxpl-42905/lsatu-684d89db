import { useState } from 'react';
import { format, isToday } from 'date-fns';
import { Bookmark, CheckCheck, Reply, Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { AttachmentCard } from './AttachmentCard';
import { ScreenshotContextCard } from './ScreenshotContextCard';
import {
  isVisibleHelpAttachment,
  findHelpContextAttachment,
  findHelpScreenshotAttachment,
  stripHelpContextFromBody,
} from '@/lib/inboxAttachments';
import type { Message, MessageAttachment } from '@/hooks/useInbox';
import { CLUSTER_GAP_MS, type MessageCluster } from './messageClusters';
import { MessageReaction, type ShownReaction } from './MessageReaction';
import { SwipeToReply } from './SwipeToReply';
import { ReplyQuote } from './ReplyQuote';
import type { ReplyQuoteData } from './replyUtils';
import { WorkSlip } from './WorkSlip';
import { readWorkMessage } from './workMessage';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

interface Props {
  studentStage?: boolean;
  bookmarks?: {saved: string[];toggle: (id:string)=>void};
  /** Where sent work stands now, by the title it was sent under. */
  workState?: (title: string) => { done: boolean; text: string } | null;
  cluster: MessageCluster;
  /** The messages just above on the same day. A quick reply to them does not repeat the time. */
  follows?: MessageCluster;
  onPreviewAttachment?: (attachment: MessageAttachment) => void;
  canDeleteMessage?: (message: Message) => boolean;
  onDeleteMessage?: (messageId: string) => void;
  /** Id of the caller's own most-recent message the other participant has
   *  opened past. When it matches a message in this cluster, we render a
   *  "Seen · <time>" indicator underneath. */
  lastSeenOwnMessageId?: string | null;
  otherLastReadAt?: string | null;
  /** Open a reply to this message (swipe right, or the Reply button). */
  onReply?: (message: Message) => void;
  /** What a reply shows above its own text; null when it is not a reply. */
  resolveQuote?: (message: Message) => ReplyQuoteData | null;
  /** Scroll the thread to the quoted original. */
  onJumpToMessage?: (messageId: string) => void;
  /** Everyone's reaction to a message. Absent when reactions are not available, and then none are offered. */
  reactions?: (message: Message) => ShownReaction[];
  onReact?: (message: Message, emoji: string | null) => void;
}

function ReplyButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="shrink-0 rounded-full p-1.5 text-[var(--msg-meta-soft)] opacity-0 transition hover:bg-[var(--msg-hover)] hover:text-[var(--msg-ink)] focus:opacity-100 group-hover/msg:opacity-100 [@media(pointer:coarse)]:hidden"
    >
      <Reply className="h-3.5 w-3.5" />
    </button>
  );
}

function shortTime(date: Date) {
  if (isToday(date)) return format(date, 'h:mm a');
  return format(date, 'MMM d, h:mm a');
}

function extractRouteAction(body: string) {
  const match = body.match(/(^|\s)(\/[A-Za-z0-9_/?#=&.%:-]+)/);
  const route = match?.[2];
  if (!route) return { displayBody: body, route: null };

  const displayBody = body
    .replace(route, '')
    .trim()
    .replace(/[ \t]+([.,!?;:])/g, '$1');

  return { displayBody, route };
}

const LINK_PATTERN =
  /\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)|(https?:\/\/[^\s]+|mailto:[^\s]+)/g;

const JOSHUA_ROBOT_AVATAR_SRC = '/mainhub/joshua-robot-avatar.png';

function renderBody(text: string, alignRight: boolean) {
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  const linkClass = cn(
    'underline underline-offset-2 break-all transition-colors',
    alignRight
      ? 'text-inherit hover:opacity-80'
      : 'text-[var(--msg-accent)] hover:opacity-80',
  );

  LINK_PATTERN.lastIndex = 0;
  while ((match = LINK_PATTERN.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const label = match[1] ?? match[3];
    let href = match[2] ?? match[3];
    // Trim trailing punctuation that commonly follows a bare URL in prose.
    const trailing = !match[1] ? (href.match(/[).,!?;:]+$/)?.[0] ?? '') : '';
    if (trailing) href = href.slice(0, href.length - trailing.length);
    const display = !match[1] && trailing ? label.slice(0, label.length - trailing.length) : label;

    nodes.push(
      <a
        key={`lnk-${key++}`}
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={linkClass}
      >
        {display}
      </a>,
    );
    if (trailing) nodes.push(trailing);
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes.length > 0 ? nodes : text;
}

/** iMessage-style cluster shaping: bubbles inside a run tighten the corners
 *  that face their neighbours on the sender's side, so a burst reads as one
 *  connected shape with a tail on the final bubble. */
function bubbleCorners(alignRight: boolean, index: number, count: number) {
  const first = index === 0;
  const last = index === count - 1;
  if (count === 1) return alignRight ? 'rounded-[18px] rounded-br-[5px]' : 'rounded-[18px] rounded-bl-[5px]';
  if (alignRight) {
    if (first) return 'rounded-[18px] rounded-br-[5px]';
    if (last) return 'rounded-[18px] rounded-tr-[5px] rounded-br-[5px]';
    return 'rounded-[18px] rounded-tr-[5px] rounded-br-[5px]';
  }
  if (first) return 'rounded-[18px] rounded-bl-[5px]';
  if (last) return 'rounded-[18px] rounded-tl-[5px] rounded-bl-[5px]';
  return 'rounded-[18px] rounded-tl-[5px] rounded-bl-[5px]';
}

export function MessageBubble({
  studentStage = false,
  bookmarks,
  workState,
  cluster,
  follows,
  onPreviewAttachment,
  canDeleteMessage,
  onDeleteMessage,
  lastSeenOwnMessageId,
  otherLastReadAt,
  onReply,
  resolveQuote,
  onJumpToMessage,
  reactions,
  onReact,
}: Props) {
  const navigate = useNavigate();
  const reducedMotion = useReducedMotion();
  const headerTime = shortTime(new Date(cluster.createdAt));
  // The dark, right-aligned bubble belongs to the sender in the student view.
  const alignRight = studentStage ? cluster.isOwn : cluster.isInstructor;
  const lastAbove = follows?.messages[follows.messages.length - 1];
  const quickReply = !!lastAbove && new Date(cluster.createdAt).getTime() - new Date(lastAbove.created_at).getTime() < CLUSTER_GAP_MS;
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  // Tap-to-reveal timestamp for touch devices; hover covers pointer-fine.
  const [revealedTimeId, setRevealedTimeId] = useState<string | null>(null);

  return (
    <div
      className={cn(
        'flex w-full',
        alignRight ? 'justify-end' : 'justify-start',
      )}
    >
      <div
        className={cn(
          'flex max-w-full gap-3',
          alignRight ? 'flex-row-reverse' : 'flex-row',
        )}
      >
        {cluster.showAvatar && !studentStage ? (
          <div className="pt-[22px] shrink-0">
            <div
              className={cn(
                'flex h-8 w-8 items-center justify-center overflow-hidden rounded-full shadow-[var(--msg-shadow)]',
                alignRight
                  ? 'bg-[#070b11] ring-1 ring-black/10'
                  : 'bg-[var(--msg-accent-soft)] text-[12px] font-bold text-[var(--msg-ink)] ring-1 ring-[var(--msg-line)]',
              )}
            >
              {alignRight ? (
                <img
                  src={JOSHUA_ROBOT_AVATAR_SRC}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                  onError={(event) => {
                    event.currentTarget.style.display = 'none';
                  }}
                  className="h-full w-full object-cover"
                />
              ) : (
                cluster.speakerInitials
              )}
            </div>
          </div>
        ) : null}

        <div
          className={cn(
            'flex min-w-0 flex-col',
            alignRight ? 'items-end' : 'items-start',
          )}
        >
          {studentStage ? (
            // Side and colour already say who is speaking. A screen reader still hears the name and the time.
            <p className={quickReply ? 'sr-only' : 'msg-when'}><span className="sr-only">{cluster.isOwn ? 'You' : cluster.speakerName}, </span>{format(new Date(cluster.createdAt), 'h:mm a')}</p>
          ) : (
          <div
            className={cn(
              'mb-[6px] flex items-center gap-1.5',
              alignRight ? 'justify-end' : 'justify-start',
            )}
          >
            <span
              className={cn(
                'text-[12px] font-[650] leading-none',
                alignRight ? 'text-[var(--msg-ink)]' : 'text-[var(--msg-accent)] brightness-90',
              )}
            >
              {cluster.speakerName}
            </span>
            <span
              className={cn(
                'h-1 w-1 rounded-full',
                'bg-[var(--msg-meta-soft)]',
              )}
              aria-hidden="true"
            />
            <span className="text-[11px] font-medium leading-none text-[var(--msg-meta)]">
              {cluster.speakerRoleLabel} · {headerTime}
            </span>
          </div>
          )}

          <div className={cn('flex flex-col gap-[3px]', alignRight ? 'items-end' : 'items-start')}>
            {cluster.messages.map((message, messageIndex) => {
              // Help-flow screenshot messages carry a matched image + hidden
              // context.json pair. Render them as a single polished card and
              // strip the (legacy) leaked context out of the body — the route
              // comes from the structured snapshot, not scraped body text.
              const helpContext = findHelpContextAttachment(message.attachments);
              const helpScreenshot = findHelpScreenshotAttachment(message.attachments);
              const isHelpScreenshot = !!helpContext && !!helpScreenshot;

              const displayBodyText = isHelpScreenshot
                ? stripHelpContextFromBody(message.body)
                : message.body;
              const hasBody = !!displayBodyText;
              const visibleAttachments = message.attachments.filter(isVisibleHelpAttachment);
              const hasAttachments = visibleAttachments.length > 0;
              // Work the app announced reads as a card. A route inside an ordinary message keeps its button.
              const work = hasBody && !isHelpScreenshot ? readWorkMessage(displayBodyText) : null;
              const routeAction =
                hasBody && !isHelpScreenshot && !work ? extractRouteAction(displayBodyText) : null;
              const isSaved = !!bookmarks?.saved.includes(message.id);
              const canDelete = canDeleteMessage?.(message) ?? false;
              const timeRevealed = revealedTimeId === message.id;
              const quote = resolveQuote?.(message) ?? null;
              // Help-flow screenshot cards are system-generated, so they are not
              // something a person replies to.
              const canReply = !!onReply && !isHelpScreenshot && (hasBody || hasAttachments);
              const files = visibleAttachments.map((attachment) => (
                <AttachmentCard key={attachment.id} attachment={attachment} onPreview={onPreviewAttachment} />
              ));
              const mark = bookmarks && !isHelpScreenshot ? (
                <button type="button" className="s-mark-message"
                  aria-label="Save message" aria-pressed={isSaved}
                  onClick={()=>bookmarks.toggle(message.id)}>
                  <Bookmark size={16} fill={isSaved?'currentColor':'none'}/>
                </button>
              ) : null;
              const replyButton = canReply ? (
                <ReplyButton onClick={() => onReply?.(message)} label="Reply to this message" />
              ) : null;
              const deleteButton = canDelete && onDeleteMessage ? (
                <button
                  type="button"
                  onClick={() => setPendingDelete(message.id)}
                  className="shrink-0 rounded-full p-1.5 text-[var(--msg-meta-soft)] opacity-0 transition hover:bg-[var(--msg-hover)] hover:text-[var(--msg-ink)] focus:opacity-100 group-hover/msg:opacity-100 [@media(pointer:coarse)]:opacity-50"
                  aria-label="Delete message"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              ) : null;
              const canReact = !!reactions && !!onReact && !isHelpScreenshot;
              const tools = studentStage && (replyButton || mark || deleteButton) ? <>{replyButton}{mark}{deleteButton}</> : undefined;
              const reactable = (content: React.ReactNode, copyText?: string) => reactions && onReact && canReact ? (
                <MessageReaction
                  side={alignRight ? 'right' : 'left'}
                  reactions={reactions(message)}
                  onReact={(emoji) => onReact(message, emoji)}
                  onReply={canReply ? () => onReply?.(message) : undefined}
                  copyText={copyText}
                  tools={tools}
                  saved={isSaved}
                  onSave={studentStage && bookmarks ? () => bookmarks.toggle(message.id) : undefined}
                  onDelete={studentStage && canDelete && onDeleteMessage ? () => setPendingDelete(message.id) : undefined}
                >
                  {content}
                </MessageReaction>
              ) : content;

              return (
                <motion.div
                  key={message.id}
                  data-message-id={message.id}
                  initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22, ease: 'easeOut' }}
                  className={cn(
                    'group/msg flex min-w-0 flex-col gap-3',
                    alignRight ? 'items-end' : 'items-start',
                  )}
                >
                  <SwipeToReply
                    disabled={!canReply}
                    onReply={() => onReply?.(message)}
                    className={cn(
                      'flex min-w-0 flex-col gap-3',
                      alignRight ? 'items-end' : 'items-start',
                    )}
                  >
                  {hasBody ? (
                    <div
                      className={cn(
                        'flex items-center gap-1.5',
                        alignRight ? 'flex-row' : 'flex-row-reverse',
                      )}
                    >
                      {!studentStage && <>
                        <span
                          className={cn(
                            'shrink-0 text-[10px] font-semibold tabular-nums text-[var(--msg-meta)] transition-opacity duration-150',
                            timeRevealed ? 'opacity-100' : 'opacity-0 group-hover/msg:opacity-100',
                          )}
                          aria-hidden={!timeRevealed}
                        >
                          {format(new Date(message.created_at), 'h:mm a')}
                        </span>
                        {mark}
                        {replyButton}
                        {deleteButton}
                      </>}
                      {tools && !canReact ? <div className="msg-tools" data-side={alignRight ? 'right' : 'left'} data-alone>{tools}</div> : null}
                      {work ? reactable(
                        <div>
                          {quote ? <ReplyQuote quote={quote} tone="paper" onJump={onJumpToMessage} /> : null}
                          <WorkSlip work={work} state={workState?.(work.sentTitle)} onOpen={navigate} />
                        </div>, displayBodyText) : reactable(<div
                        onClick={() => setRevealedTimeId(timeRevealed ? null : message.id)}
                        data-tone={alignRight ? 'ink' : 'paper'}
                        className={cn(
                          'msg-bubble relative break-words whitespace-pre-wrap px-[18px] py-[13px] text-[15px] leading-[1.6] transition-shadow',
                          bubbleCorners(alignRight, messageIndex, cluster.messages.length),
                          alignRight ? 'max-w-[520px]' : 'max-w-[620px]',
                        )}
                      >
                        {quote ? (
                          <ReplyQuote
                            quote={quote}
                            tone={alignRight ? 'ink' : 'paper'}
                            onJump={onJumpToMessage}
                          />
                        ) : null}
                        {renderBody(routeAction?.displayBody || displayBodyText, alignRight)}
                        {routeAction?.route ? (
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              navigate(routeAction.route);
                            }}
                            className={cn(
                              'mt-3 flex min-h-[40px] items-center rounded-full px-4 text-[13px] font-semibold transition hover:opacity-90',
                              alignRight
                                ? 'bg-[var(--msg-bubble-ink-text)] text-[var(--msg-bubble-ink-solid)]'
                                : 'bg-[var(--msg-accent)] text-[var(--msg-accent-ink)]',
                            )}
                          >
                            Open assignment
                          </button>
                        ) : null}
                      </div>, displayBodyText)}
                    </div>
                  ) : null}
                  {studentStage && isSaved ? <p className="msg-when"><Bookmark size={12} fill="currentColor" aria-hidden="true" /> Saved</p> : null}
                  {studentStage && timeRevealed && hasBody ? <p className="msg-when" role="status">{format(new Date(message.created_at), 'h:mm a')}</p> : null}

                  {isHelpScreenshot ? (
                    <div
                      className={cn(
                        'flex w-full max-w-full flex-col gap-3',
                        alignRight ? 'items-end' : 'items-start',
                      )}
                    >
                      <ScreenshotContextCard
                        image={helpScreenshot}
                        context={helpContext}
                      />
                    </div>
                  ) : hasAttachments ? (
                    <div
                      className={cn(
                        'flex w-full max-w-full flex-col gap-3',
                        alignRight ? 'items-end' : 'items-start',
                      )}
                    >
                      {!hasBody && quote ? (
                        <div className="w-full max-w-[420px]">
                          <ReplyQuote
                            quote={quote}
                            tone="paper"
                            onJump={onJumpToMessage}
                          />
                        </div>
                      ) : null}
                      {!hasBody && !studentStage ? replyButton : null}
                      {!hasBody && tools && !canReact ? <div className="msg-tools" data-side={alignRight ? 'right' : 'left'} data-alone>{tools}</div> : null}
                      {hasBody ? files : (
                        <div className={cn('flex max-w-full items-center gap-1.5', alignRight ? 'flex-row' : 'flex-row-reverse')}>
                          {reactable(<div className="flex min-w-0 flex-col gap-3">{files}</div>)}
                        </div>
                      )}
                    </div>
                  ) : null}
                  </SwipeToReply>
                </motion.div>
              );
            })}
            {cluster.isOwn && lastSeenOwnMessageId && cluster.messages.some((m) => m.id === lastSeenOwnMessageId) ? (
              <motion.div
                initial={reducedMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                className="mt-1.5 flex items-center justify-end gap-1 pr-1 text-[12px] font-medium text-[var(--msg-meta)]"
              >
                <CheckCheck className="h-3 w-3 text-[var(--msg-accent)]" aria-hidden="true" />
                Seen{otherLastReadAt ? ` · ${shortTime(new Date(otherLastReadAt))}` : ''}
              </motion.div>
            ) : null}
          </div>
        </div>
      </div>

      <AlertDialog open={!!pendingDelete} onOpenChange={(open) => { if (!open) setPendingDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this message?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the message and any attachments for everyone in the thread. This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 text-white hover:bg-red-700"
              onClick={() => {
                if (pendingDelete) onDeleteMessage?.(pendingDelete);
                setPendingDelete(null);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
