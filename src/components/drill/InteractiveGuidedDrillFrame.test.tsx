import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

const calls = vi.hoisted(() => ({
  load: vi.fn(),
  save: vi.fn(),
  markCardRead: vi.fn(async () => undefined),
  markStarted: vi.fn(async () => undefined),
  markCompleted: vi.fn(async () => undefined),
}));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'student-1' } }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn() } }));
vi.mock('@/lib/guidedDrills', () => ({
  markCardRead: calls.markCardRead,
  markStarted: calls.markStarted,
  markCompleted: calls.markCompleted,
}));
vi.mock('@/lib/workbookProgress', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/workbookProgress')>(),
  loadWorkbook: calls.load,
  saveWorkbook: calls.save,
}));

import { InteractiveGuidedDrillFrame } from './InteractiveGuidedDrillFrame';

const workbook = 'keyword-extraction';
const requestId = '99429848-8c5c-456c-b899-2e76328a8dfe';
const ready = { type: 'lsatu:workbook-ready', workbook };
const save = {
  type: 'lsatu:workbook-save', workbook, requestId, revision: 4,
  data: { fields: { '2-means': 'An example of a premise.' }, checked: { 2: true } },
};

function mount(props: Partial<React.ComponentProps<typeof InteractiveGuidedDrillFrame>> = {}) {
  const view = render(
    <InteractiveGuidedDrillFrame
      src="about:blank"
      title="Keyword Extraction"
      assignmentId="assignment-1"
      assignmentStatus="assigned"
      workbook={workbook}
      onReturn={() => undefined}
      {...props}
    />,
  );
  const frame = view.container.querySelector('iframe') as HTMLIFrameElement;
  const post = vi.spyOn(frame.contentWindow as Window, 'postMessage');
  const send = (data: unknown, source = frame.contentWindow, origin = window.location.origin) =>
    window.dispatchEvent(new MessageEvent('message', { data, origin, source }));
  return { frame, post, send };
}

describe('InteractiveGuidedDrillFrame with a workbook', () => {
  beforeEach(() => {
    Object.values(calls).forEach((fn) => fn.mockClear());
    calls.load.mockResolvedValue({ status: 'ready', data: { fields: { '2-means': 'saved' } }, revision: 4 });
    calls.save.mockResolvedValue({ status: 'saved', revision: 5, completed: true });
  });

  it('blocks saves while a restore is pending, then delivers even a delayed restore', async () => {
    let sendRestore: (value: unknown) => void;
    calls.load.mockReturnValueOnce(new Promise(resolve => { sendRestore = resolve; }));
    const { post, send } = mount();
    send(ready);
    send(ready);
    send(save);
    expect(calls.load).toHaveBeenCalledExactlyOnceWith('assignment-1');
    expect(calls.save).not.toHaveBeenCalled();
    expect(post).toHaveBeenLastCalledWith({
      type: 'lsatu:workbook-save-result', workbook, requestId, status: 'unavailable',
    }, window.location.origin);

    await act(async () => sendRestore({ status: 'ready', data: { fields: { '2-means': 'saved' } }, revision: 4 }));
    expect(post).toHaveBeenLastCalledWith({
      type: 'lsatu:workbook-state', workbook, user: 'student-1', status: 'ready',
      data: { fields: { '2-means': 'saved' } }, revision: 4,
    }, window.location.origin);
    expect(calls.save).not.toHaveBeenCalled();
  });

  it('never opens writes after a failed restore and can retry a confirmed empty account', async () => {
    calls.load.mockResolvedValueOnce({ status: 'unavailable' }).mockResolvedValueOnce({ status: 'ready', revision: 0, data: null });
    const { post, send } = mount();
    send(ready);
    await waitFor(() => expect(post).toHaveBeenLastCalledWith({
      type: 'lsatu:workbook-state', workbook, user: 'student-1', status: 'unavailable',
    }, window.location.origin));
    send(save);
    expect(calls.save).not.toHaveBeenCalled();

    send(ready);
    await waitFor(() => expect(post).toHaveBeenLastCalledWith({
      type: 'lsatu:workbook-state', workbook, user: 'student-1', status: 'ready', data: null, revision: 0,
    }, window.location.origin));
  });

  it.each([
    { status: 'saved', revision: 5, completed: true },
    { status: 'conflict', revision: 7 },
    { status: 'unavailable' },
  ])('relays $status without issuing separate assignment mutations', async result => {
    calls.save.mockResolvedValueOnce(result);
    const { post, send } = mount();
    send(ready);
    await waitFor(() => expect(post).toHaveBeenCalled());
    send(save);
    send({ type: 'lsatu:interactive-guided-complete', score: 13, total: 13 });
    await waitFor(() => expect(post).toHaveBeenLastCalledWith({
      ...result, type: 'lsatu:workbook-save-result', workbook, requestId,
    }, window.location.origin));
    expect(calls.save).toHaveBeenCalledWith('assignment-1', {
      kind: 'save', workbook, requestId, revision: 4, data: save.data,
    });
    expect(calls.markCardRead).not.toHaveBeenCalled();
    expect(calls.markStarted).not.toHaveBeenCalled();
    expect(calls.markCompleted).not.toHaveBeenCalled();
  });

  it('provides an account-free srcDoc preview', async () => {
    const { frame, post, send } = mount({ srcDoc: '<!doctype html><title>Workbook</title>', preview: true });
    expect(frame.getAttribute('src')).toBeNull();
    expect(frame.getAttribute('srcDoc')).toContain('<title>Workbook</title>');
    send(ready);
    expect(post).toHaveBeenLastCalledWith({
      type: 'lsatu:workbook-state', workbook, user: 'student-1', status: 'preview',
    }, window.location.origin);
    send(save);
    expect(calls.load).not.toHaveBeenCalled();
    expect(calls.save).not.toHaveBeenCalled();
  });

  it('ignores requests from a different frame, origin, or workbook', () => {
    const { post, send } = mount();
    send(ready, window);
    send(ready, undefined, 'https://different.example');
    send({ ...ready, workbook: 'other' });
    expect(calls.load).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });

  it('waits for the matching exit acknowledgement before returning', async () => {
    const onReturn = vi.fn();
    const { post, send } = mount({ onReturn });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    const request = post.mock.calls.at(-1)?.[0];
    expect(request).toMatchObject({ type: 'lsatu:workbook-exit-request', workbook });
    expect(screen.getByRole('status')).toHaveTextContent('Saving your workbook');
    const reply = { ...request, type: 'lsatu:workbook-exit-result', status: 'ready' };
    send({ ...reply, requestId: 'incorrect' });
    send(reply, window);
    expect(onReturn).not.toHaveBeenCalled();
    await act(async () => send(reply));
    expect(onReturn).toHaveBeenCalledOnce();
  });

  it('gives the student a choice when leaving before the account save is confirmed', async () => {
    const onReturn = vi.fn();
    const { post, send } = mount({ onReturn });
    const back = screen.getByRole('button', { name: 'Back' });
    const requestBack = async () => {
      fireEvent.click(back);
      const request = post.mock.calls.at(-1)?.[0];
      await act(async () => send({ ...request, type: 'lsatu:workbook-exit-result', status: 'unsaved' }));
    };
    await requestBack();
    expect(screen.getByRole('alertdialog')).toHaveAccessibleName('Leave the workbook?');
    expect(screen.getByRole('button', { name: 'Stay' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Stay' }));
    expect(onReturn).not.toHaveBeenCalled();
    await requestBack();
    fireEvent.click(screen.getByRole('button', { name: 'Leave workbook' }));
    expect(onReturn).toHaveBeenCalledOnce();
  });

  it('still handles the assignment lifecycle of a non-workbook interactive drill', async () => {
    const { send } = mount({ workbook: null });
    send(ready);
    send(save);
    send({ type: 'lsatu:interactive-guided-complete', score: 1, total: 1 });
    await waitFor(() => expect(calls.markCompleted).toHaveBeenCalledWith('assignment-1'));
    expect(calls.load).not.toHaveBeenCalled();
    expect(calls.save).not.toHaveBeenCalled();
  });
});
