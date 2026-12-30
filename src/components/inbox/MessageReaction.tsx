import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { Bookmark, Copy, Plus, Reply, SmilePlus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { QUICK_EMOJIS, REACTIONS } from './emojis';

export interface ShownReaction { emoji: string; mine: boolean; name: string }

interface Props {
  /** Which side of the thread the bubble sits on. The reaction goes on its inner corner, as on a phone. */
  side: 'left' | 'right';
  reactions: ShownReaction[];
  onReact: (emoji: string | null) => void;
  onReply?: () => void;
  copyText?: string;
  onSave?: () => void;
  saved?: boolean;
  onDelete?: () => void;
  /** More buttons for a mouse or keyboard. They float on the message's edge with this one, so the text keeps the full width. */
  tools?: ReactNode;
  children: ReactNode;
}

const HOLD_MS = 420;

/**
 * Wraps one message. Hold it on a phone, or use the button beside it with a
 * mouse or keyboard, to pick an emoji. Picking the same one again takes it back.
 */
export function MessageReaction({ side, reactions, onReact, onReply, copyText, onSave, saved, onDelete, tools, children }: Props) {
  const [open, setOpen] = useState(false);
  const [held, setHeld] = useState(false);
  const [more, setMore] = useState(false);
  const hold = useRef<{ timer: number; x: number; y: number } | null>(null);
  const swallow = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  const mine = reactions.find((reaction) => reaction.mine)?.emoji;

  function show(byHand: boolean) {
    setHeld(byHand);
    setMore(!!mine && !REACTIONS.some((reaction) => reaction.emoji === mine));
    setOpen(true);
  }
  function drop() {
    if (hold.current) window.clearTimeout(hold.current.timer);
    hold.current = null;
  }
  function press(event: PointerEvent) {
    swallow.current = false;
    if (event.pointerType === 'mouse' || !event.isPrimary) return;
    drop();
    hold.current = {
      x: event.clientX,
      y: event.clientY,
      timer: window.setTimeout(() => {
        hold.current = null;
        swallow.current = true;
        try { navigator.vibrate?.(8); } catch { /* A buzz is only a nicety. */ }
        show(true);
      }, HOLD_MS),
    };
  }
  const choose = (emoji: string) => { onReact(emoji === mine ? null : emoji); setOpen(false); };
  const option = (emoji: string, name: string) => (
    <button key={emoji} type="button" aria-label={name} aria-pressed={mine === emoji} onClick={() => choose(emoji)}><span aria-hidden="true">{emoji}</span></button>
  );

  const starter = (
    <button ref={button} type="button" data-react-button className="msg-react-button" aria-label="React to this message" aria-expanded={open} aria-haspopup="dialog"
      onClick={() => open ? setOpen(false) : show(false)}>
      <SmilePlus size={16} aria-hidden="true" />
    </button>
  );

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      {tools ? <div className="msg-tools" data-side={side} data-open={open || undefined}>{starter}{tools}</div> : starter}
      <Popover.Anchor asChild>
        <div
          className="msg-react-anchor"
          data-side={side}
          data-open={open || undefined}
          data-reacted={reactions.length ? true : undefined}
          onPointerDown={press}
          onPointerMove={(event) => { if (hold.current && Math.hypot(event.clientX - hold.current.x, event.clientY - hold.current.y) > 8) drop(); }}
          onPointerUp={drop}
          onPointerCancel={drop}
          onContextMenu={(event) => { if (hold.current || swallow.current) event.preventDefault(); }}
          onClickCapture={(event) => {
            if (!swallow.current) return;
            swallow.current = false;
            event.preventDefault();
            event.stopPropagation();
          }}
        >
          {children}
          {reactions.length ? (
            <button type="button" data-react-button className="msg-react-badge" onClick={() => open ? setOpen(false) : show(false)}
              aria-label={`${reactions.map((reaction) => `${reaction.name} reacted ${reaction.emoji}`).join('. ')}. Change your reaction`}>
              {reactions.map((reaction) => <span key={reaction.name + reaction.emoji} data-mine={reaction.mine || undefined} aria-hidden="true">{reaction.emoji}</span>)}
            </button>
          ) : null}
        </div>
      </Popover.Anchor>
      <Popover.Portal>
        <Popover.Content
          className="msg-react-menu"
          side="top"
          align={side === 'right' ? 'end' : 'start'}
          sideOffset={reactions.length ? 18 : 8}
          collisionPadding={8}
          aria-label="React to this message"
          onInteractOutside={(event) => { if ((event.target as Element).closest?.('[data-react-button]')) event.preventDefault(); }}
          // Lifting the finger that opened the menu moves focus to the thread. That is not a way of leaving it.
          onFocusOutside={(event) => { if (swallow.current) event.preventDefault(); }}
          onCloseAutoFocus={(event) => { event.preventDefault(); swallow.current = false; if (!held) button.current?.focus({ preventScroll: true }); }}
        >
          <div className="msg-react-row">
            {REACTIONS.map(({ emoji, name }) => option(emoji, name))}
            <button type="button" className="msg-react-more" aria-label="More emoji" aria-expanded={more} onClick={() => setMore(!more)}><Plus size={18} aria-hidden="true" /></button>
          </div>
          {more ? <div className="msg-react-grid">{QUICK_EMOJIS.filter((emoji) => !REACTIONS.some((reaction) => reaction.emoji === emoji)).map((emoji) => option(emoji, emoji))}</div> : null}
          {held && !more && (onReply || copyText || onSave || onDelete) ? (
            <div className="msg-react-actions">
              {onReply ? <button type="button" onClick={() => { setOpen(false); onReply(); }}>Reply<Reply size={17} aria-hidden="true" /></button> : null}
              {copyText ? <button type="button" onClick={() => {
                setOpen(false);
                void navigator.clipboard.writeText(copyText).then(() => toast.success('Copied'), () => toast.error('Could not copy this message.'));
              }}>Copy<Copy size={16} aria-hidden="true" /></button> : null}
              {onSave ? <button type="button" onClick={() => { setOpen(false); onSave(); }}>{saved ? 'Remove from saved' : 'Save'}<Bookmark size={16} fill={saved ? 'currentColor' : 'none'} aria-hidden="true" /></button> : null}
              {onDelete ? <button type="button" onClick={() => { setOpen(false); onDelete(); }}>Delete<Trash2 size={16} aria-hidden="true" /></button> : null}
            </div>
          ) : null}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
