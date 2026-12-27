import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MessageReaction, type ShownReaction } from './MessageReaction';

const onReact = vi.fn();
const onReply = vi.fn();
const onTap = vi.fn();
const show = (reactions: ShownReaction[] = []) => render(
  <MessageReaction side="left" reactions={reactions} onReact={onReact} onReply={onReply} copyText="Hello">
    <button type="button" onClick={onTap}>Hello</button>
  </MessageReaction>,
);
const touch = { pointerType: 'touch', isPrimary: true, clientX: 10, clientY: 10 };
// jsdom has no PointerEvent, so the fields a finger sends are set by hand.
const send = (type: string, more = {}) => {
  const event = new Event(type, { bubbles: true, cancelable: true });
  act(() => { screen.getByText('Hello').dispatchEvent(Object.assign(event, { ...touch, ...more })); });
};
afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); });

describe('MessageReaction', () => {
  it('reacts from the button beside the message and offers the rest behind More', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'React to this message' }));
    expect(screen.queryByRole('button', { name: 'Copy' })).toBeNull();
    expect(screen.queryByRole('button', { name: '🎯' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'More emoji' }));
    fireEvent.click(screen.getByRole('button', { name: '🎯' }));
    expect(onReact).toHaveBeenCalledExactlyOnceWith('🎯');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says who reacted, and picking the same emoji again takes it back', () => {
    show([{ emoji: '👍', mine: false, name: 'Joshua' }, { emoji: '❤️', mine: true, name: 'You' }]);
    fireEvent.click(screen.getByRole('button', { name: 'Joshua reacted 👍. You reacted ❤️. Change your reaction' }));
    expect(screen.getByRole('button', { name: 'Love' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Love' }));
    expect(onReact).toHaveBeenCalledExactlyOnceWith(null);
  });

  it('opens on a hold with Reply and Copy, and the hold does not count as a tap', () => {
    vi.useFakeTimers();
    show();
    send('pointerdown');
    act(() => { vi.advanceTimersByTime(500); });
    send('pointerup');
    act(() => { document.body.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); });
    fireEvent.click(screen.getByText('Hello'));
    expect(onTap).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reply' }));
    expect(onReply).toHaveBeenCalledOnce();
  });

  it('leaves a tap, a scroll and a mouse press alone', () => {
    vi.useFakeTimers();
    show();
    send('pointerdown'); act(() => { vi.advanceTimersByTime(100); }); send('pointerup');
    fireEvent.click(screen.getByText('Hello'));
    expect(onTap).toHaveBeenCalledOnce();
    send('pointerdown'); send('pointermove', { clientY: 40 }); act(() => { vi.advanceTimersByTime(500); });
    send('pointerdown', { pointerType: 'mouse' }); act(() => { vi.advanceTimersByTime(500); });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
