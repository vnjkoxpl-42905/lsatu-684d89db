import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const api = vi.hoisted(() => ({ get: vi.fn(), record: vi.fn() }));
vi.mock('../lib/rcLearning', async () => ({ ...await vi.importActual('../lib/rcLearning'), getRcLearningEvents: (...args: unknown[]) => api.get(...args), recordRcLearningEvent: (...args: unknown[]) => api.record(...args) }));
import { useRcTraining } from './useRcTraining';
import type { RcLearningEvent } from '../lib/rcLearning';

const backupKey = 'lsatu:rc-learning-pending:v1:owner:session';
const options = { actorId: 'owner', sessionId: 'session', passageId: 7, questionId: 10, enabled: true, review: false };
const note = (over: Partial<RcLearningEvent> = {}): RcLearningEvent => ({ id: crypto.randomUUID(), actorId: 'owner', sessionId: 'session', passageId: 7, questionId: 10, kind: 'prediction', value: 'It should explain the conflict.', createdAt: '2026-10-17T12:00:00Z', ...over });
beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); api.get.mockResolvedValue([]); api.record.mockImplementation(async event => event); });

describe('notes from before the boxes left the question page', () => {
  it('reads nothing and writes nothing while the student is working', async () => {
    const hook = renderHook(() => useRcTraining(options)); await act(async () => {});
    expect(api.get).not.toHaveBeenCalled(); expect(api.record).not.toHaveBeenCalled(); expect(hook.result.current.pending).toBeNull();
  });
  it('reads saved notes in review, each with its own question', async () => {
    api.get.mockResolvedValue([note(), note({ questionId: 11, value: 'The other question.' })]);
    const hook = renderHook(({ questionId }) => useRcTraining({ ...options, review: true, questionId }), { initialProps: { questionId: 10 } });
    await waitFor(() => expect(hook.result.current.latest('prediction')?.value).toBe('It should explain the conflict.'));
    hook.rerender({ questionId: 11 }); expect(hook.result.current.latest('prediction')?.value).toBe('The other question.');
    expect(api.get).toHaveBeenCalledTimes(1);
  });
  it('says when notes did not load and reads them again on request', async () => {
    api.get.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([note()]);
    const hook = renderHook(() => useRcTraining({ ...options, review: true }));
    await waitFor(() => expect(hook.result.current.error).toContain('did not load'));
    act(() => hook.result.current.reload());
    await waitFor(() => expect(hook.result.current.latest('prediction')).toBeDefined()); expect(hook.result.current.error).toBeNull();
  });
  it('keeps an unsaved note on the device through a failed save, then saves that same note once', async () => {
    const event = note(); localStorage.setItem(backupKey, JSON.stringify(event));
    const hook = renderHook(() => useRcTraining(options));
    await waitFor(() => expect(hook.result.current.pending?.id).toBe(event.id)); expect(api.record).not.toHaveBeenCalled();
    api.record.mockRejectedValueOnce(new Error('offline')); await act(async () => hook.result.current.retry());
    expect(hook.result.current.error).toContain('still not saved'); expect(JSON.parse(localStorage.getItem(backupKey)!).id).toBe(event.id);
    await act(async () => hook.result.current.retry());
    expect(api.record.mock.calls.map(([sent]) => sent.id)).toEqual([event.id, event.id]);
    expect(hook.result.current.pending).toBeNull(); expect(localStorage.getItem(backupKey)).toBeNull();
  });
  it("never picks up another account's unsaved note", async () => {
    localStorage.setItem(backupKey, JSON.stringify(note({ actorId: 'other' })));
    const hook = renderHook(() => useRcTraining(options)); await act(async () => {});
    expect(hook.result.current.pending).toBeNull(); expect(localStorage.getItem(backupKey)).not.toBeNull();
  });
  it('ignores an old account acknowledgement after an account switch', async () => {
    localStorage.setItem(backupKey, JSON.stringify(note()));
    let acknowledge!: (event: RcLearningEvent) => void; api.record.mockImplementationOnce(() => new Promise(resolve => { acknowledge = resolve; }));
    const hook = renderHook(({ actorId }) => useRcTraining({ ...options, actorId }), { initialProps: { actorId: 'owner' } });
    await waitFor(() => expect(hook.result.current.pending).not.toBeNull());
    act(() => { void hook.result.current.retry(); }); const request = api.record.mock.calls[0][0];
    hook.rerender({ actorId: 'other' }); await act(async () => acknowledge(request));
    expect(hook.result.current.latest('prediction')).toBeUndefined(); expect(hook.result.current.pending).toBeNull();
  });
  it('does nothing where the drill has no training', async () => {
    renderHook(() => useRcTraining({ ...options, enabled: false, review: true })); await act(async () => {});
    expect(api.get).not.toHaveBeenCalled(); expect(api.record).not.toHaveBeenCalled();
  });
});
