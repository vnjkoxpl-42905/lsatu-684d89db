import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
type Row = Record<string, unknown>;
const state = vi.hoisted(() => ({
  user: null as { id: string } | null,
  hold: null as null | Promise<void>,
  failThread: false,
  messages: [] as Record<string, unknown>[],
  /** Requests in the order they went out, and how many were waiting at once. */
  sent: [] as string[], waiting: 0, together: 0, writes: 0,
}));
const answer = async (name: string, data: () => unknown) => {
  state.sent.push(name);
  state.waiting += 1; state.together = Math.max(state.together, state.waiting);
  await (state.hold ?? new Promise((r) => setImmediate(r)));
  state.waiting -= 1;
  return data();
};
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: state.user }) }));
vi.mock('@/hooks/useNotifications', () => ({ clearConversationNotifications: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  auth: { getUser: async () => ({ data: { user: state.user }, error: null }) },
  from: (table: string) => {
    let columns = '';
    const chain: Record<string, unknown> = {
      select: (value: string) => { columns = value; return chain; },
      update: () => { state.writes += 1; return chain; },
      eq: () => chain, neq: () => chain, or: () => chain, order: () => chain, in: () => chain, gt: () => chain, range: () => chain,
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => {
        const whole = table === 'messages' && columns === '*';
        return answer(whole ? 'thread' : table, () => {
          if (whole && state.failThread) return { data: null, error: { message: 'down' } };
          const parts = [state.user?.id, 'joshua'].map((id) => ({ id: `p-${id}`, conversation_id: 'c1', user_id: id, last_read_at: '2026-12-30T00:00:00Z' }));
          const data: Row[] = table === 'conversation_participants' ? (columns.startsWith('id') ? parts : parts.slice(0, 1))
            : table === 'conversations' ? [{ id: 'c1' }] : whole ? [...state.messages] : [];
          return { data, error: null };
        }).then(resolve, reject);
      },
    };
    return chain;
  },
  rpc: (name: string) => answer(name, () => ({ error: null, data: name === 'get_conversation_participant_names' ? [{ user_id: 'joshua', display_name: 'Joshua', is_admin: true, last_seen_at: null }]
    : name === 'get_latest_messages' ? state.messages.slice(-1) : [] })),
  channel: () => { const channel: Record<string, unknown> = { on: () => channel, subscribe: () => channel }; return channel; }, removeChannel: vi.fn(),
} }));
import { useConversationMessages, useInbox, useThreadReady } from './useInbox';

const message = (id: string, created_at: string) => ({ id, conversation_id: 'c1', sender_id: 'joshua', body: id, created_at });
const ids = (thread: { messages: { id: string }[] }) => thread.messages.map((m) => m.id);
/** Lets every request that is not held finish. React renders only when `act` ends, so each round lets a render send the next request. */
const settle = async () => {
  for (let round = 0; round < 4; round++) await act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); });
};
const held = () => { let release!: () => void; state.hold = new Promise((r) => { release = r; }); return release; };

beforeEach(async () => {
  // Signing out drops whatever the previous test left behind.
  state.user = null; state.hold = null; state.failThread = false;
  renderHook(() => useInbox()).unmount();
  Object.assign(state, { user: { id: 'maya' }, sent: [], waiting: 0, together: 0, writes: 0, messages: [message('hello', '2026-12-29T10:00:00Z')] });
});

describe('a thread made ready before it is opened', () => {
  it('opens with the messages already there and marks nothing read until then', async () => {
    renderHook(() => useThreadReady('maya'));
    await settle();
    expect(state.writes).toBe(0);
    held();
    const thread = renderHook(() => useConversationMessages('c1', false, true));
    expect(ids(thread.result.current)).toEqual(['hello']);
    expect(thread.result.current.loading).toBe(false);
  });

  it('takes on a message that arrived since, once the fresh read lands', async () => {
    renderHook(() => useThreadReady('maya'));
    await settle();
    state.messages.push(message('newer', '2026-12-29T11:00:00Z'));
    const thread = renderHook(() => useConversationMessages('c1', false, true));
    expect(ids(thread.result.current)).toEqual(['hello']);
    await waitFor(() => expect(ids(thread.result.current)).toEqual(['hello', 'newer']));
  });

  it('gets the thread ready again when the list shows a newer message', async () => {
    renderHook(() => useThreadReady('maya'));
    await settle();
    state.messages.push(message('newer', '2026-12-29T11:00:00Z'));
    renderHook(() => useInbox());
    await settle();
    held();
    expect(ids(renderHook(() => useConversationMessages('c1', false, true)).result.current)).toEqual(['hello', 'newer']);
  });

  it('is never shown to another account, and is gone after signing out', async () => {
    const early = renderHook(() => useThreadReady('maya'));
    await settle();
    early.unmount();
    const release = held();
    state.user = { id: 'omar' };
    const other = renderHook(() => useConversationMessages('c1', false, true));
    expect(ids(other.result.current)).toEqual([]);
    expect(other.result.current.loading).toBe(true);
    other.unmount(); release();
    state.user = null;
    renderHook(() => useInbox()).unmount();
    state.user = { id: 'maya' };
    held();
    expect(ids(renderHook(() => useConversationMessages('c1', false, true)).result.current)).toEqual([]);
  });

  it('leaves the ordinary load in charge when getting ready failed', async () => {
    state.failThread = true;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    renderHook(() => useThreadReady('maya'));
    await settle();
    state.failThread = false;
    const thread = renderHook(() => useConversationMessages('c1', false, true));
    expect(thread.result.current.loading).toBe(true);
    await waitFor(() => expect(ids(thread.result.current)).toEqual(['hello']));
  });

  it('does not change a teacher reader, who still waits for the real read', async () => {
    renderHook(() => useThreadReady('maya'));
    await settle();
    held();
    const teacher = renderHook(() => useConversationMessages('c1', false));
    expect(ids(teacher.result.current)).toEqual([]);
    expect(teacher.result.current.loading).toBe(true);
  });

  it('reads the thread alongside the list, and only once', async () => {
    renderHook(() => useThreadReady('maya'));
    await settle();
    expect(state.sent.filter((name) => name === 'thread')).toHaveLength(1);
    expect(state.sent.indexOf('thread')).toBeLessThan(state.sent.indexOf('get_conversation_participant_names'));
  });

  it('asks for nothing when messages are off', async () => {
    renderHook(() => useThreadReady(null));
    await settle();
    expect(state.sent).toEqual([]);
  });
});

it('sends the inbox reads that do not depend on each other together', async () => {
  const inbox = renderHook(() => useInbox());
  await waitFor(() => expect(inbox.result.current.loaded).toBe(true));
  expect(state.sent).toHaveLength(7);
  expect(state.together).toBe(5);
});
