import { describe, expect, it } from 'vitest';
import { SECTION_EVENT_LIMIT } from './sectionEvents';
import { buildSectionReplay, sectionReplayAt } from './sectionReplay';

const questions = ['q1', 'q2', 'q3'].map((qid, index) => ({ qid, qnum: index + 1 }));

describe('section replay', () => {
  it.each([[null], [undefined], [[]], [{}], [[{ t: 0, k: 'truncated' }]]])('has no playback for %j', (raw) => {
    expect(buildSectionReplay(raw, questions, 0)).toBeNull();
  });

  it('replays visits, picks, flags and eliminations, including revisits and backward scrubbing', () => {
    const replay = buildSectionReplay([
      { t: 1000, k: 'visit', q: 'q1' },
      { t: 2000, k: 'pick', q: 'q1', v: 'B' },
      { t: 2000, k: 'cross', q: 'q1', v: 'C' },
      { t: 2000, k: 'flag', q: 'q1' },
      { t: 3000, k: 'visit', q: 'q2' },
      { t: 5000, k: 'visit', q: 'q1' },
      { t: 5000, k: 'pick', q: 'q1', v: 'A' },
      { t: 6000, k: 'uncross', q: 'q1', v: 'C' },
      { t: 7000, k: 'unflag', q: 'q1' },
    ], questions, 7000)!;

    expect(replay.questionChanges).toEqual([1000, 3000, 5000]);
    expect(sectionReplayAt(replay, 0).currentQid).toBeNull();
    const finish = sectionReplayAt(replay, 20_000);
    expect(finish.currentQid).toBe('q1');
    expect(finish.questions.get('q1')).toEqual({ pick: 'A', crossed: new Set(), flagged: false, timeMs: 4000 });
    expect(finish.questions.get('q2')).toMatchObject({ timeMs: 2000 });
    expect(finish.questions.get('q3')).toMatchObject({ timeMs: 0 });
    expect(sectionReplayAt(replay, 2000).questions.get('q1')).toEqual({
      pick: 'B', crossed: new Set(['C']), flagged: true, timeMs: 1000,
    });
    expect(sectionReplayAt(replay, 6000).questions.get('q1')).toMatchObject({ crossed: new Set(), flagged: true });
  });

  it('ignores unknown kinds, question IDs, invalid actions and backward timestamps while preserving ties', () => {
    const replay = buildSectionReplay([
      null, { t: -1, k: 'visit', q: 'q1' },
      { t: 300, k: 'mystery', q: 'q2' },
      { t: 350, k: 'visit', q: 'other' },
      { t: 100, k: 'visit', q: 'q1' },
      { t: 99, k: 'visit', q: 'q2' },
      { t: 100, k: 'pick', q: 'q1', v: 'C' },
      { t: 100, k: 'pick', q: 'q1', v: 'D' },
      { t: 100, k: 'visit', q: 'q1' },
      { t: 700, k: 'pick', q: 'q1', v: 'F' },
    ], questions, 500)!;
    expect(replay.questionChanges).toEqual([100]);
    expect(replay.endMs).toBe(100);
    expect(replay.endsEarly).toBe(true);
    expect(sectionReplayAt(replay, 1000).questions.get('q1')?.pick).toBe('D');
  });

  it('stops at a truncation marker and ignores subsequent events', () => {
    const prefix = Array.from({ length: SECTION_EVENT_LIMIT - 2 }, () => ({ t: 1, k: 'flag', q: 'q1' }));
    const replay = buildSectionReplay([
      { t: 0, k: 'visit', q: 'q1' }, ...prefix,
      { t: 500, k: 'truncated' }, { t: 500, k: 'visit', q: 'q2' },
    ], questions, 1500)!;
    expect(replay).toMatchObject({ endMs: 500, truncated: true, endsEarly: true });
    expect(sectionReplayAt(replay, 1500).currentQid).toBe('q1');
    expect(sectionReplayAt(replay, 1500).questions.get('q1')?.timeMs).toBe(500);
  });
});
