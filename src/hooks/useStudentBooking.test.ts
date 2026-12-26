import { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prefetchBooking, readBooking } from './useStudentBooking';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke }, auth: { getSession: async () => ({ data: { session: { access_token: 'token' } } }) } } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));

const actions = () => invoke.mock.calls.map(([, options]) => options.body.action);

describe('readBooking', () => {
  beforeEach(() => { invoke.mockReset(); invoke.mockResolvedValue({ data: { pass: null, bookings: [], slots: [] }, error: null }); });

  it('shares one request with a prefetch already on its way', async () => {
    const client = new QueryClient();
    prefetchBooking(client, 'a');
    await readBooking(client, 'info', 'a', false);
    await readBooking(client, 'slots', 'a', false);
    expect(actions().sort()).toEqual(['info', 'slots']);
  });

  it('asks the server again after a booking, even when the last answer is seconds old', async () => {
    const client = new QueryClient();
    await readBooking(client, 'slots', 'a', false);
    invoke.mockResolvedValue({ data: { pass: null, slots: [{ start_at: 'x', end_at: 'y' }] }, error: null });
    await expect(readBooking(client, 'slots', 'a', true)).resolves.toMatchObject({ slots: [{ start_at: 'x' }] });
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it('never shows one student another student\'s times', async () => {
    const client = new QueryClient();
    await readBooking(client, 'slots', 'a', false);
    await readBooking(client, 'slots', 'b', false);
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it('passes the real failure code through', async () => {
    invoke.mockResolvedValue({ data: { error: 'rate_limited' }, error: null });
    await expect(readBooking(new QueryClient(), 'info', 'a', false)).rejects.toThrow('rate_limited');
  });
});
