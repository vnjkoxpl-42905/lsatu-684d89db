import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useMessageReactions } from './useMessageReactions';

const db = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn(), listeners: [] as ((payload: unknown) => void)[], error: vi.fn() }));
vi.mock('sonner', () => ({ toast: { error: db.error } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/integrations/supabase/client', () => {
  const channel = { on: (_: string, __: unknown, take: (payload: unknown) => void) => { db.listeners.push(take); return channel; }, subscribe: () => channel };
  return { supabase: { from: () => ({ select: () => ({ eq: db.load }), upsert: db.save }), channel: () => channel, removeChannel: vi.fn() } };
});

const start = () => {
  const client = new QueryClient();
  client.setDefaultOptions({ queries: { retryDelay: 1 } });
  return renderHook(() => useMessageReactions('thread'), { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> }).result;
};
const theirs = { message_id: 'm', user_id: 'joshua', emoji: '👍' };
beforeEach(() => { vi.clearAllMocks(); db.listeners.length = 0; db.load.mockResolvedValue({ data: [theirs], error: null }); db.save.mockResolvedValue({ error: null }); });

describe('useMessageReactions', () => {
  it('shows my reaction at once, beside theirs, and saves it as mine', async () => {
    const hook = start();
    await waitFor(() => expect(hook.current.ready).toBe(true));
    act(() => hook.current.react('m', '❤️'));
    await waitFor(() => expect(hook.current.of('m')).toEqual([{ userId: 'joshua', emoji: '👍' }, { userId: 'me', emoji: '❤️' }]));
    await waitFor(() => expect(db.save).toHaveBeenCalledWith({ message_id: 'm', conversation_id: 'thread', user_id: 'me', emoji: '❤️' }, { onConflict: 'message_id,user_id' }));
  });

  it('takes a reaction back and hears theirs arrive', async () => {
    const hook = start();
    await waitFor(() => expect(hook.current.ready).toBe(true));
    act(() => { hook.current.react('m', '❤️'); hook.current.react('m', null); });
    await waitFor(() => expect(db.save).toHaveBeenCalledTimes(2));
    act(() => db.listeners[1]({ new: { ...theirs, emoji: '😂' } }));
    await waitFor(() => expect(hook.current.of('m')).toEqual([{ userId: 'joshua', emoji: '😂' }]));
  });

  it('says so and goes back to what is stored when a save fails', async () => {
    const hook = start();
    await waitFor(() => expect(hook.current.ready).toBe(true));
    db.save.mockResolvedValue({ error: new Error('offline') });
    act(() => hook.current.react('m', '❤️'));
    await waitFor(() => expect(db.error).toHaveBeenCalledOnce());
    await waitFor(() => expect(hook.current.of('m')).toEqual([{ userId: 'joshua', emoji: '👍' }]));
  });

  it('is not offered when reactions cannot load', async () => {
    db.load.mockResolvedValue({ data: null, error: new Error('no table') });
    const hook = start();
    await waitFor(() => expect(db.load).toHaveBeenCalledTimes(2));
    expect(hook.current.ready).toBe(false);
  });
});
