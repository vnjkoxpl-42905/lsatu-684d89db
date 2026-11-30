import { beforeEach, describe, expect, it, vi } from 'vitest';
const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));
import { isAssignedRcSealed, saveAssignedRcReview } from './rcAssignedReview';
import { reviewPayload } from '../pages/RcAssignedBlindReview';

describe('assigned RC blind review API', () => {
  beforeEach(() => rpc.mockReset());

  it('seals only an assigned sitting whose review is not finished', () => {
    expect(isAssignedRcSealed({ assigned: false, review: null })).toBe(false);
    expect(isAssignedRcSealed({ assigned: true, review: null })).toBe(true);
    expect(isAssignedRcSealed({ assigned: true, review: { sittingId: 's', answers: [], completedAt: null } })).toBe(true);
    expect(isAssignedRcSealed({ assigned: true, review: { sittingId: 's', answers: [], completedAt: '2026-11-29T00:00:00Z' } })).toBe(false);
  });

  it('sends exactly the fields the server accepts, with whole non-negative times', async () => {
    rpc.mockResolvedValue({ data: { status: 'saved', review: { sitting_id: 's', answers: [{ questionId: 1, letter: 'B' }], completed_at: null } }, error: null });
    await saveAssignedRcReview('s', [{ questionId: 1, letter: 'B', timeMs: 1234.6 }, { questionId: 2, letter: 'C' }], false);
    expect(rpc).toHaveBeenCalledWith('save_timed_rc_review_v1', {
      p_sitting_id: 's', p_answers: [{ questionId: 1, letter: 'B', timeMs: 1235 }, { questionId: 2, letter: 'C' }], p_complete: false,
    });
  });

  it('refuses to report a save or finish the server did not confirm', async () => {
    rpc.mockResolvedValue({ data: { status: 'saved', review: { sitting_id: 's', answers: [], completed_at: null } }, error: null });
    await expect(saveAssignedRcReview('s', [], true)).rejects.toThrow('could not be finished');
    rpc.mockResolvedValue({ data: { review: { sitting_id: 'other', answers: [], completed_at: null } }, error: null });
    await expect(saveAssignedRcReview('s', [], false)).rejects.toThrow('could not be verified');
    rpc.mockResolvedValue({ data: null, error: { message: 'bad answers' } });
    await expect(saveAssignedRcReview('s', [], false)).rejects.toThrow('save');
  });

  it('builds the payload in section order and leaves unanswered questions out', () => {
    const items = [10, 20, 30].map(questionId => ({ question: { questionId } })) as never;
    const answer = (selected: 'A' | 'E' | null, timeMs: number) => ({ selected, timeMs, flagged: false, switchCount: 0, eliminations: [] });
    expect(reviewPayload(items, { 30: answer('E', 5), 10: answer('A', 7), 20: answer(null, 3) }))
      .toEqual([{ questionId: 10, letter: 'A', timeMs: 7 }, { questionId: 30, letter: 'E', timeMs: 5 }]);
  });
});
