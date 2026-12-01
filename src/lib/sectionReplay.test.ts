import { describe, expect, it } from 'vitest';
import { SECTION_EVENT_LIMIT } from './sectionEvents';
import { buildSectionReplay, sectionReplayAt } from './sectionReplay';

const questions = ['q1', 'q2', 'q3'].map((qid, index) => ({ qid, qnum: index + 1 }));

describe('section replay', () => {
  it.each([[null], [undefined], [[]], [{}], [[{ t: 0, k: 'truncated' }]]])('has no playback for %j', (raw) => {
    expect(buildSectionReplay(raw, questions)).toBeNull();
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
    ], questions)!;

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
    ], questions)!;
    expect(replay.questionChanges).toEqual([100]);
    expect(replay.endMs).toBe(100);
    expect(sectionReplayAt(replay, 1000).questions.get('q1')?.pick).toBe('D');
  });

  it('stops at a truncation marker and ignores subsequent events', () => {
    const prefix = Array.from({ length: SECTION_EVENT_LIMIT - 2 }, () => ({ t: 1, k: 'flag', q: 'q1' }));
    const replay = buildSectionReplay([
      { t: 0, k: 'visit', q: 'q1' }, ...prefix,
      { t: 500, k: 'truncated' }, { t: 500, k: 'visit', q: 'q2' },
    ], questions)!;
    expect(replay).toMatchObject({ endMs: 500, truncated: true });
    expect(sectionReplayAt(replay, 1500).currentQid).toBe('q1');
    expect(sectionReplayAt(replay, 1500).questions.get('q1')?.timeMs).toBe(500);
  });

  // Shape of live row c1a5b264 (2026-12-01): a sitting resumed three times on Q1, then three quick picks.
  // The section clock ran through the gaps while total_time_ms saved only 18,929 ms of active time.
  it('times a resumed sitting on the section clock and does not call it incomplete', () => {
    const qids = ['PT140-S1-Q1', 'PT140-S1-Q2', 'PT140-S1-Q3'];
    const replay = buildSectionReplay([
      { k: 'visit', q: qids[0], t: 3 },
      { k: 'visit', q: qids[0], t: 100_036 },
      { k: 'visit', q: qids[0], t: 792_094 },
      { k: 'visit', q: qids[0], t: 1_732_495 },
      { k: 'pick', q: qids[0], t: 1_750_934, v: 'B' },
      { k: 'visit', q: qids[1], t: 1_752_177 },
      { k: 'pick', q: qids[1], t: 1_752_506, v: 'C' },
      { k: 'visit', q: qids[2], t: 1_753_519 },
      { k: 'pick', q: qids[2], t: 1_753_683, v: 'A' },
    ], qids.map((qid, index) => ({ qid, qnum: index + 1 })))!;

    expect(replay).toMatchObject({ endMs: 1_753_683, truncated: false });
    expect(replay).not.toHaveProperty('endsEarly');
    expect(replay.questionChanges).toEqual([3, 1_752_177, 1_753_519]);
    const end = sectionReplayAt(replay, replay.endMs);
    expect(end.questions.get(qids[0])).toMatchObject({ pick: 'B', timeMs: 1_752_174 });
    expect(end.questions.get(qids[1])).toMatchObject({ pick: 'C', timeMs: 1_342 });
    expect(end.questions.get(qids[2])).toMatchObject({ pick: 'A', timeMs: 164 });
  });
});
