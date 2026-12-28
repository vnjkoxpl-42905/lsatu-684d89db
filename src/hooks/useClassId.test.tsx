import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const account = vi.hoisted(() => ({
  user: { id: 'student-a', email: '' } as { id: string; email: string } | null,
  rows: { 'student-a': 'class-a', 'student-b': 'class-b' } as Record<string, string>,
  fail: false,
  reads: [] as string[],
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: account.user, authReady: true }) }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: (_field: string, id: string) => ({
          maybeSingle: async () => {
            account.reads.push(id);
            if (account.fail) return { data: null, error: { message: 'offline' } };
            return { data: account.rows[id] ? { class_id: account.rows[id] } : null, error: null };
          },
        }),
      }),
    }),
  },
}));
import { forgetClassIds } from '@/lib/classId';
import { useClassId } from './useClassId';

beforeEach(() => {
  forgetClassIds();
  Object.assign(account, { user: { id: 'student-a', email: '' }, rows: { 'student-a': 'class-a', 'student-b': 'class-b' }, fail: false, reads: [] });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

it('asks the account once however many places need it', async () => {
  const both = renderHook(() => [useClassId(), useClassId()]);
  await waitFor(() => expect(both.result.current[1].classId).toBe('class-a'));
  const later = renderHook(() => useClassId());
  expect(later.result.current).toEqual({ classId: 'class-a', loading: false, error: null });
  expect(account.reads).toEqual(['student-a']);
});

it('follows the signed-in student from one account to another and back', async () => {
  const hook = renderHook(() => useClassId());
  await waitFor(() => expect(hook.result.current.classId).toBe('class-a'));
  account.user = { id: 'student-b', email: '' };
  hook.rerender();
  await waitFor(() => expect(hook.result.current.classId).toBe('class-b'));
  account.user = null;
  hook.rerender();
  await waitFor(() => expect(hook.result.current.classId).toBe(''));
  account.user = { id: 'student-a', email: '' };
  hook.rerender();
  await waitFor(() => expect(hook.result.current.classId).toBe('class-a'));
});

it('does not remember a failed read or a missing row', async () => {
  account.fail = true;
  const failed = renderHook(() => useClassId());
  await waitFor(() => expect(failed.result.current).toEqual({ classId: 'student-a', loading: false, error: 'offline' }));
  account.fail = false;
  account.rows = {};
  const missing = renderHook(() => useClassId());
  await waitFor(() => expect(missing.result.current).toEqual({ classId: 'student-a', loading: false, error: null }));
  account.rows = { 'student-a': 'class-a' };
  const found = renderHook(() => useClassId());
  await waitFor(() => expect(found.result.current.classId).toBe('class-a'));
});
