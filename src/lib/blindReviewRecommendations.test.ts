import { describe, expect, it } from 'vitest';
import { recommend } from './blindReviewRecommendations';
import { UNANSWERED } from './sectionAnswer';

const sealed = { sealed: true, target: 40_000, seed: 'history-a', kind: 'LR' } as const;
const question = (qid: string) => ({ qid, initialAnswer: 'A', initialCorrect: true, timeMs: 40_000 });

describe('blind review recommendations', () => {
  it('uses the first matching reason and the exact behavioral thresholds', () => {
    expect(recommend([
      { ...question('blank'), initialAnswer: UNANSWERED, eliminations: ['B', 'C', 'D'], flagged: true },
      { ...question('two-left'), eliminations: ['B', 'C', 'D'], switchCount: 2, flagged: true },
      { ...question('changed'), eliminations: ['B', 'C'], switchCount: 2, flagged: true },
      { ...question('flagged'), switchCount: 1, flagged: true, timeMs: 70_000 },
      { ...question('none'), eliminations: ['B', 'C', 'C'], switchCount: 1, flagged: false },
      { ...question('four-crossed'), eliminations: ['B', 'C', 'D', 'E'] },
    ], sealed)).toEqual([
      { qid: 'blank', reason: 'You left this blank.' },
      { qid: 'two-left', reason: 'You were down to two.' },
      { qid: 'changed', reason: 'You changed your answer 2 times.' },
      { qid: 'flagged', reason: 'You flagged this.' },
    ]);
  });

  it('uses strict timing thresholds and skips missing timing and untimed sections', () => {
    const questions = [61_499, 60_001, 60_000, 59_999, 10_001, 10_000, 9_999, 999, 499, 0].map((timeMs) => ({
      ...question(String(timeMs)), timeMs,
    }));
    expect(recommend(questions, sealed)).toEqual([
      { qid: '61499', reason: 'You spent 1:01 here.' },
      { qid: '60001', reason: 'You spent 1:01 here.' },
      { qid: '9999', reason: 'You answered in 0:10.' },
      { qid: '999', reason: 'You answered in 0:01.' },
      { qid: '499', reason: 'You answered in 0:01.' },
    ]);
    expect(recommend(questions, { ...sealed, target: null })).toEqual([]);
  });

  it('uses the RC median and exempts a passage opener from slow timing only', () => {
    const questions = [
      { ...question('first'), firstInPassage: true, timeMs: 100_000 },
      { ...question('later'), timeMs: 31_000 },
      { ...question('middle'), timeMs: 20_000 },
      { ...question('normal'), timeMs: 10_000 },
      { ...question('first-fast'), firstInPassage: true, timeMs: 4_000 },
    ];
    const rc = { ...sealed, kind: 'RC' } as const;
    expect(recommend(questions, rc)).toEqual([
      { qid: 'later', reason: 'You spent 0:31 here.' },
      { qid: 'first-fast', reason: 'You answered in 0:04.' },
    ]);
    expect(recommend(questions, { ...rc, target: null })).toEqual([]);
  });

  it('never uses correctness on a sealed section', () => {
    const questions = [{ ...question('miss'), initialCorrect: false }, question('correct')];
    for (const seed of ['history-one', 'history-two', 'history-three']) {
      expect(recommend(questions, { ...sealed, seed })).toEqual([]);
    }
  });

  it('hides all recommendations for an unassigned LR section without a saved history ID', () => {
    const questions = [
      { ...question('miss'), initialCorrect: false },
      { ...question('flagged'), flagged: true },
    ];
    expect(recommend(questions, { ...sealed, sealed: false, seed: null })).toEqual([]);
    expect(recommend(questions, { ...sealed, seed: null })).toEqual([
      { qid: 'flagged', reason: 'You flagged this.' },
    ]);
  });

  it('uses the history ID to mix 0–2 correct questions with every miss in an unassigned review', () => {
    const questions = [
      { ...question('miss'), initialCorrect: false },
      ...Array.from({ length: 12 }, (_, index) => question(`correct-${index}`)),
    ];
    const picks = Array.from({ length: 30 }, (_, index) => {
      const options = { ...sealed, sealed: false, seed: `history-${index}` };
      const result = recommend(questions, options);
      expect(recommend(questions, options)).toEqual(result);
      expect(result[0]).toEqual({ qid: 'miss', reason: 'Worth a second look.' });
      expect(result.every(({ reason }) => reason === 'Worth a second look.')).toBe(true);
      return result.slice(1).map(({ qid }) => qid);
    });
    expect(new Set(picks.map((pick) => pick.length))).toEqual(new Set([0, 1, 2]));
    expect(new Set(picks.filter((pick) => pick.length === 2).map((pick) => pick.join(','))).size).toBeGreaterThan(1);
  });
});
