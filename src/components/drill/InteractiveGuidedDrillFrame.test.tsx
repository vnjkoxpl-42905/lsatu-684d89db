import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, waitFor } from '@testing-library/react';

const calls = vi.hoisted(() => ({
  load: vi.fn(),
  save: vi.fn(),
  markCardRead: vi.fn(async () => undefined),
  markStarted: vi.fn(async () => undefined),
  markCompleted: vi.fn(async () => undefined),
}));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'student-1' } }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/guidedDrills', () => ({
  markCardRead: calls.markCardRead,
  markStarted: calls.markStarted,
  markCompleted: calls.markCompleted,
}));
vi.mock('@/lib/workbookProgress', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/workbookProgress')>();
  return {
    ...real,
    loadWorkbook: (...args: unknown[]) => calls.load(...args),
    createWorkbookSaver: () => (...args: unknown[]) => calls.save(...args),
  };
});

import { InteractiveGuidedDrillFrame } from './InteractiveGuidedDrillFrame';

function mount(props: Partial<React.ComponentProps<typeof InteractiveGuidedDrillFrame>> = {}) {
  const view = render(
    <InteractiveGuidedDrillFrame
      src="about:blank"
      title="Keyword Extraction"
      assignmentId="assignment-1"
      assignmentStatus="assigned"
      workbook="keyword-extraction"
      onReturn={() => undefined}
      {...props}
    />,
  );
  const frame = view.container.querySelector('iframe') as HTMLIFrameElement;
  const post = vi.spyOn(frame.contentWindow as Window, 'postMessage');
  const send = (data: unknown) =>
    window.dispatchEvent(new MessageEvent('message', { data, origin: window.location.origin, source: frame.contentWindow }));
  return { frame, post, send };
}

describe('InteractiveGuidedDrillFrame with a workbook', () => {
  beforeEach(() => {
    Object.values(calls).forEach((fn) => fn.mockClear());
    calls.load.mockResolvedValue({ fields: { '2-means': 'saved' }, savedAt: 5 });
    calls.save.mockResolvedValue(true);
  });

  it('answers the workbook with the student\'s saved work', async () => {
    const { post, send } = mount();
    send({ type: 'lsatu:workbook-ready', workbook: 'keyword-extraction' });
    await waitFor(() => expect(post).toHaveBeenCalled());
    expect(calls.load).toHaveBeenCalledWith('student-1', 'keyword-extraction');
    expect(post.mock.calls.at(-1)?.[0]).toEqual({
      type: 'lsatu:workbook-state',
      workbook: 'keyword-extraction',
      user: 'student-1',
      data: { fields: { '2-means': 'saved' }, savedAt: 5 },
    });
  });

  it('saves each change to the account and marks the assignment started', async () => {
    const { send } = mount();
    send({ type: 'lsatu:workbook-save', workbook: 'keyword-extraction', data: { fields: {} }, checked: 3, total: 14 });
    await waitFor(() => expect(calls.markStarted).toHaveBeenCalledWith('assignment-1'));
    expect(calls.save).toHaveBeenCalledWith({ fields: {} }, 3, 14);
    expect(calls.markCompleted).not.toHaveBeenCalled();
  });

  it('completes the assignment once every practice drill is checked', async () => {
    const { send } = mount();
    send({ type: 'lsatu:workbook-save', workbook: 'keyword-extraction', data: {}, checked: 14, total: 14 });
    await waitFor(() => expect(calls.markCompleted).toHaveBeenCalledWith('assignment-1'));
  });

  it('ignores messages from anywhere but its own frame, and for another workbook', async () => {
    const { send } = mount();
    window.dispatchEvent(new MessageEvent('message', {
      data: { type: 'lsatu:workbook-save', workbook: 'keyword-extraction', data: {}, checked: 1, total: 14 },
      origin: window.location.origin,
      source: window,
    }));
    send({ type: 'lsatu:workbook-save', workbook: 'other', data: {}, checked: 1, total: 14 });
    await new Promise((r) => setTimeout(r, 20));
    expect(calls.save).not.toHaveBeenCalled();
  });

  it('saves nothing for a drill that is not a workbook', async () => {
    const { send } = mount({ workbook: null });
    send({ type: 'lsatu:workbook-save', workbook: 'keyword-extraction', data: {}, checked: 1, total: 14 });
    await new Promise((r) => setTimeout(r, 20));
    expect(calls.save).not.toHaveBeenCalled();
  });
});
