import { describe, expect, it } from 'vitest';
import { workbookDrillAnswers } from './keywordExtractionWorkbook';

describe('workbookDrillAnswers', () => {
  it('reads each practice drill the student wrote in, with numbered points split out', () => {
    const answers = workbookDrillAnswers({
      fields: {
        '2-keys': 'illustration, premise, support',
        '2-means': 'An example of a premise that backs the conclusion.',
        '2-must': 'There is a premise.\n\nIt supports the conclusion.',
        '5-means': 'Started.',
      },
      checked: { 2: true },
    });
    expect(answers.map((a) => a.drill)).toEqual([2, 5]);
    expect(answers[0]).toMatchObject({
      keywords: 'illustration, premise, support',
      mustBeTrue: ['There is a premise.', 'It supports the conclusion.'],
      checked: true,
    });
    expect(answers[1]).toMatchObject({ translation: 'Started.', checked: false, mustBeTrue: [] });
  });

  it('leaves out the worked example and drills with nothing written', () => {
    expect(workbookDrillAnswers({ fields: { '1-means': 'x' }, checked: { 1: true } })).toEqual([]);
    expect(workbookDrillAnswers(null)).toEqual([]);
    expect(workbookDrillAnswers({ fields: 'nope' })).toEqual([]);
  });

  it('counts only written checks and takes choice text from the teacher response', () => {
    const answers = workbookDrillAnswers({
      fields: { '2-keys': 'keywords only', '15-must': 'An optional requirement.' },
      checked: { 2: true, 3: true, 15: true },
    }, { 2: 'Teacher prompt', 15: 'Optional prompt' });
    expect(answers.map(({ drill, choice, checked }) => ({ drill, choice, checked }))).toEqual([
      { drill: 2, choice: 'Teacher prompt', checked: false },
      { drill: 15, choice: 'Optional prompt', checked: true },
    ]);
  });

  it('shows the first checked answer, the later revision and the student mark', () => {
    const [answer] = workbookDrillAnswers({
      fields: { '7-keys': 'denies, assumed', '7-means': 'Rewritten after the key.', '7-must': 'One.\nTwo.' },
      checked: { 7: true },
      verdict: { 7: 'missed' },
      atCheck: { 7: { keys: 'denies, assumed', means: 'My first try.', must: 'One.\nTwo.' } },
    });
    expect(answer).toMatchObject({
      drill: 7,
      translation: 'My first try.',
      mustBeTrue: ['One.', 'Two.'],
      verdict: 'missed',
      revised: { translation: 'Rewritten after the key.' },
    });
  });

  it('reads older records with no snapshot or mark exactly as before', () => {
    const [answer] = workbookDrillAnswers({ fields: { '3-means': 'Old work.' }, checked: { 3: true }, verdict: { 3: 'nonsense' } });
    expect(answer).toMatchObject({ translation: 'Old work.', verdict: null, revised: null, checked: true });
  });

  it('ignores a mark on a drill that is not checked', () => {
    const [answer] = workbookDrillAnswers({ fields: { '4-means': 'Draft.' }, verdict: { 4: 'match' } });
    expect(answer.verdict).toBeNull();
  });
});
