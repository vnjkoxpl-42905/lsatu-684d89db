import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ mode: 'full-section' as string | null, invoke: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => {
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: async () => ({ data: { mode: state.mode }, error: null }),
  };
  return { supabase: { from: () => query, functions: { invoke: state.invoke } } };
});

import { emailSectionReport } from './sectionHistorySave';

beforeEach(() => {
  state.invoke.mockReset().mockResolvedValue({ data: { ok: true }, error: null });
});

describe('section report email and Training Sittings', () => {
  it('is requested for a scored section', async () => {
    state.mode = 'full-section';
    await emailSectionReport('h1');
    expect(state.invoke).toHaveBeenCalledWith('send-section-report', { body: { sectionHistoryId: 'h1' } });
  });

  it('is never requested for a Training Sitting, from any caller', async () => {
    state.mode = 'training';
    await emailSectionReport('h2');
    expect(state.invoke).not.toHaveBeenCalled();
  });
});
