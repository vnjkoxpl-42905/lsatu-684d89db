import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({
  user: null as { id: string } | null,
  hold: null as null | Promise<void>,
  fail: false,
  threads: {} as Record<string, string[]>,
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: state.user }) }));
vi.mock('@/hooks/useNotifications', () => ({ clearConversationNotifications: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  from: (table: string) => {
    const chain: Record<string, unknown> = {
      select: () => chain, eq: () => chain, neq: () => chain, order: () => chain, in: () => chain, gt: () => chain, range: () => chain,
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => {
        const viewer = state.user!.id;
        const ids = state.threads[viewer] ?? [];
        const data = table === 'conversation_participants' ? ids.map((id) => ({ id: `p-${id}`, conversation_id: id, user_id: viewer, last_read_at: null }))
          : table === 'conversations' ? ids.map((id) => ({ id, last_message_at: '2026-12-29T12:00:00Z' })) : [];
        const result = state.fail ? { data: null, error: { message: 'down' } } : { data, error: null };
        return (state.hold ? state.hold.then(() => result) : Promise.resolve(result)).then(resolve, reject);
      },
    };
    return chain;
  },
  rpc: async () => ({ data: [], error: null }),
  channel: () => { const channel: Record<string, unknown> = { on: () => channel, subscribe: () => channel }; return channel; }, removeChannel: vi.fn(),
} }));
import { useInbox } from './useInbox';

const ids = (inbox: { conversations: { id: string }[] }) => inbox.conversations.map((c) => c.id);
const held = () => { let release!: () => void; state.hold = new Promise((r) => { release = r; }); return release; };

beforeEach(() => {
  // A signed-out inbox drops whatever the previous test left behind.
  state.user = null; state.hold = null; state.fail = false;
  renderHook(() => useInbox()).unmount();
  state.user = { id: 'maya' };
  state.threads = { maya: ['maya-thread'], omar: ['omar-thread'] };
});

describe('opening messages after the page has loaded them', () => {
  it('shows the loaded list at once, then takes on what the fresh read returns', async () => {
    const page = renderHook(() => useInbox());
    await waitFor(() => expect(page.result.current.loaded).toBe(true));
    const release = held();
    state.threads.maya = ['maya-thread', 'newer-thread'];
    const popup = renderHook(() => useInbox({ showLast: true }));
    expect(ids(popup.result.current)).toEqual(['maya-thread']);
    expect(popup.result.current.loaded).toBe(false);
    await act(async () => { release(); await state.hold; });
    await waitFor(() => expect(popup.result.current.loaded).toBe(true));
    expect(ids(popup.result.current)).toEqual(['maya-thread', 'newer-thread']);
  });

  it('picks up a list that finishes while the popup is still waiting', async () => {
    const release = held();
    const page = renderHook(() => useInbox());
    await act(async () => {});
    held();
    const popup = renderHook(() => useInbox({ showLast: true }));
    await act(async () => {});
    expect(ids(popup.result.current)).toEqual([]);
    expect(popup.result.current.loading).toBe(true);
    // Only the page's reads go through. The popup's own first read stays held.
    await act(async () => { state.hold = null; release(); });
    await waitFor(() => expect(page.result.current.loaded).toBe(true));
    expect(popup.result.current.loaded).toBe(false);
    expect(ids(popup.result.current)).toEqual(['maya-thread']);
  });

  it('never shows one person the list loaded for another', async () => {
    const page = renderHook(() => useInbox());
    await waitFor(() => expect(page.result.current.loaded).toBe(true));
    page.unmount();
    held();
    state.user = { id: 'omar' };
    const popup = renderHook(() => useInbox({ showLast: true }));
    expect(ids(popup.result.current)).toEqual([]);
    expect(popup.result.current.loading).toBe(true);
  });

  it('forgets the list on sign-out', async () => {
    const page = renderHook(() => useInbox());
    await waitFor(() => expect(page.result.current.loaded).toBe(true));
    state.user = null;
    page.rerender();
    state.user = { id: 'maya' };
    held();
    expect(ids(renderHook(() => useInbox({ showLast: true })).result.current)).toEqual([]);
  });

  it('keeps the thread on screen when the fresh read fails', async () => {
    const page = renderHook(() => useInbox());
    await waitFor(() => expect(page.result.current.loaded).toBe(true));
    state.fail = true;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const popup = renderHook(() => useInbox({ showLast: true }));
    await waitFor(() => expect(popup.result.current.error).toBeTruthy());
    expect(ids(popup.result.current)).toEqual(['maya-thread']);
  });

  it('leaves every other inbox waiting for its own read', async () => {
    const page = renderHook(() => useInbox());
    await waitFor(() => expect(page.result.current.loaded).toBe(true));
    held();
    const other = renderHook(() => useInbox());
    expect(ids(other.result.current)).toEqual([]);
    expect(other.result.current.loading).toBe(true);
  });
});
