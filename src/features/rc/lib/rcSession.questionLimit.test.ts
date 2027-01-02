import { describe, expect, it } from 'vitest';
import { missedRcConfig } from '@/lib/timedSectionAdoption';
import { assertRcQuestionLimit, buildItems, initialState, pagerEntries, rcQuestionLimit } from './rcSession';
import type { RcDrillConfig, RcPassage } from './rcTypes';

const passage = (passageId: number, questionIds: number[]) => ({
  passageId, preptest: 118, section: 2, setNumber: 1,
  questions: questionIds.map((questionId, i) => ({ questionId, position: i + 1, correctAnswer: 'A' })),
}) as unknown as RcPassage;
const passages = [passage(1, [11, 12, 13]), passage(2, [21, 22])];
const ids = (limit?: number[]) => buildItems(passages, limit).map((i) => i.question.questionId);
const config: RcDrillConfig = { reveal: 'per_question', timing: { mode: 'unlimited' }, source: 'assignment' };

describe('an RC session limited to chosen questions', () => {
  it('asks only the chosen questions, numbered from 1 across the session', () => {
    const items = buildItems(passages, [22, 12]);
    expect(items.map((i) => [i.question.questionId, i.number, i.passageIndex])).toEqual([[12, 1, 0], [22, 2, 1]]);
    expect(pagerEntries(initialState(passages, [12, 22])).filter((e) => e.kind === 'question').map((e) => e.questionId)).toEqual([12, 22]);
  });

  it('keeps every question when a saved session has no limit', () => {
    expect(rcQuestionLimit(config)).toBeUndefined();
    expect(ids(rcQuestionLimit(config))).toEqual([11, 12, 13, 21, 22]);
    expect(initialState(passages)).toEqual(initialState(passages, rcQuestionLimit(config)));
    expect(() => assertRcQuestionLimit(passages, config)).not.toThrow();
  });

  it.each([[null], ['12'], [[]], [[12, '22']], [[12, 12, 22]], [{ 0: 12 }]])('never widens a damaged limit into the whole passage: %j', (saved) => {
    const damaged = { ...config, questionIds: saved as unknown as number[] };
    expect(ids(rcQuestionLimit(damaged))).toEqual([]);
    expect(() => assertRcQuestionLimit(passages, damaged)).toThrow('could not be verified');
  });

  it('refuses a limit that names a question these passages do not have, or skips a passage', () => {
    expect(() => assertRcQuestionLimit(passages, { questionIds: [12, 99] })).toThrow();
    expect(() => assertRcQuestionLimit(passages, { questionIds: [11, 12] })).toThrow();
    expect(() => assertRcQuestionLimit(passages, { questionIds: [12, 22] })).not.toThrow();
  });

  it('drops the limit and the assignment when a student retries missed passages', () => {
    expect(missedRcConfig({ ...config, questionIds: [12], guidedDrill: { slug: 's', assignmentId: 'a' } }))
      .toEqual({ ...config, source: 'manual' });
  });
});
