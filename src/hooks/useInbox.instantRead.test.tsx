import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ user: { id: 'viewer' } as { id: string } | null, lastReadAt: '2026-10-01T00:00:00Z', hold: null as null | Promise<void>, messages: [] as any[] }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: state.user }) }));
vi.mock('@/hooks/useNotifications', () => ({ clearConversationNotifications: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  from: (table: string) => {
    const filters: Record<string, any> = {};
    const chain: any = {
      select: () => chain, eq: () => chain, neq: () => chain, order: () => chain,
      in: (key: string, value: any) => { filters[key] = value; return chain; },
      gt: () => chain, range: (start: number) => { filters.start = start; return chain; },
      then: (resolve: any, reject: any) => {
        let data: any[] = [];
        if (table === 'conversation_participants') data = [{ id: 'p1', conversation_id: 'c1', user_id: 'viewer', last_read_at: state.lastReadAt }];
        if (table === 'conversations') data = [{ id: 'c1', last_message_at: '2026-10-27T12:00:00Z' }];
        if (table === 'messages') data = filters.id ? state.messages.filter((m) => filters.id.includes(m.id)) : filters.start ? [] : state.messages;
        const result = { data, error: null };
        return (state.hold ? state.hold.then(() => result) : Promise.resolve(result)).then(resolve, reject);
      },
    }; return chain;
  },
  rpc: async () => ({ data: [], error: null }),
  channel: () => { const channel: any = { on: () => channel, subscribe: () => channel }; return channel; }, removeChannel: vi.fn(),
} }));
import { useInbox } from './useInbox';
const incoming = (id: string, created_at: string) => ({ id, conversation_id: 'c1', sender_id: 'student', body: id, created_at });
const read = (readThrough: string, userId = 'viewer') =>
  window.dispatchEvent(new CustomEvent('inbox:read', { detail: { userId, conversationId: 'c1', readThrough } }));
beforeEach(() => {
  state.user = { id: 'viewer' }; state.lastReadAt = '2026-10-01T00:00:00Z'; state.hold = null;
  state.messages = [incoming('m1', '2026-10-27T12:00:00Z')];
});
describe('leaving an opened thread', () => {
  it('clears the row the moment the read is saved, without waiting for the reload or showing the skeleton', async () => {
    const { result } = renderHook(() => useInbox());
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.conversations[0].unread).toBe(true);
    let release!: () => void; state.hold = new Promise((r) => { release = r; });
    act(() => read('2026-10-27T12:00:00Z'));
    expect(result.current.conversations[0].unread).toBe(false);
    expect(result.current.unreadCount).toBe(0);
    expect(result.current.loading).toBe(false);
    state.lastReadAt = '2026-10-27T12:00:00Z';
    await act(async () => { release(); await state.hold; });
    await waitFor(() => expect(result.current.conversations[0].unread).toBe(false));
  });
  it('keeps the row unread when a newer message arrived after the one that was read', async () => {
    state.messages = [incoming('m1', '2026-10-27T12:00:00Z'), incoming('m2', '2026-10-27T12:05:00Z')];
    const { result } = renderHook(() => useInbox());
    await waitFor(() => expect(result.current.loaded).toBe(true));
    state.hold = new Promise(() => {});
    act(() => read('2026-10-27T12:00:00Z'));
    expect(result.current.conversations[0].unread).toBe(true);
  });
  it("ignores another account's read event", async () => {
    const { result } = renderHook(() => useInbox());
    await waitFor(() => expect(result.current.loaded).toBe(true));
    state.hold = new Promise(() => {});
    act(() => read('2026-10-27T12:00:00Z', 'someone-else'));
    expect(result.current.conversations[0].unread).toBe(true);
  });
});
