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
});
