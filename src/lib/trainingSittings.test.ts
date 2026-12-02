import { describe, expect, it } from 'vitest';
import { PracticeSession } from '@/bootcamps/main-conclusion/persistence/records';
import {
  isTrainingMode, isTrainingSitting, readTrainingRetake, sentenceEnds, toTrainingOptions, trainingLinkValue,
  trainingRetakeSetupPath,
} from './trainingSittings';

const slices = (text: string) => {
  const ends = sentenceEnds(text);
  return ends.map((end, i) => text.slice(i === 0 ? 0 : ends[i - 1], end).trim());
};

describe('sentenceEnds', () => {
  it('splits a stimulus at each full stop, question mark and exclamation', () => {
    expect(slices('The council voted. Was it wise? Nobody knows! The end.')).toEqual([
      'The council voted.', 'Was it wise?', 'Nobody knows!', 'The end.',
    ]);
  });

  it('keeps a closing quote with its sentence', () => {
    expect(slices('She said, "We will win." Then she left.')).toEqual(['She said, "We will win."', 'Then she left.']);
  });

  it('does not split at titles, initials, common abbreviations or decimals', () => {
    expect(slices('Dr. Ruiz met J. Smith in the U.S. last year. Rates rose 3.5 percent, e.g. in May.')).toEqual([
      'Dr. Ruiz met J. Smith in the U.S. last year.', 'Rates rose 3.5 percent, e.g. in May.',
    ]);
  });

  it('always ends at the end of the text, even without final punctuation', () => {
    const text = 'First sentence. Then a fragment';
    expect(sentenceEnds(text).at(-1)).toBe(text.length);
    expect(slices(text)).toEqual(['First sentence.', 'Then a fragment']);
  });

  it('returns one sentence for a single sentence', () => {
    expect(sentenceEnds('Only one.')).toEqual([9]);
  });
});

describe('training options', () => {
  it('make a Training Sitting only when at least one aid is on', () => {
    expect(isTrainingSitting({ anticipation: false, lineByLine: false })).toBe(false);
    expect(isTrainingSitting({ anticipation: true, lineByLine: false })).toBe(true);
    expect(isTrainingSitting({ anticipation: false, lineByLine: true })).toBe(true);
    expect(isTrainingSitting(undefined)).toBe(false);
  });

  it('keep only the two known flags from stored data', () => {
    expect(toTrainingOptions({ anticipation: true, extra: 'x' })).toEqual({ anticipation: true, lineByLine: false });
    expect(toTrainingOptions({ anticipation: 'yes' })).toBeUndefined();
    expect(toTrainingOptions(null)).toBeUndefined();
    expect(toTrainingOptions([true])).toBeUndefined();
  });

  it('write the link value the launch reads back', () => {
    expect(trainingLinkValue({ anticipation: true, lineByLine: true })).toBe('predict,lines');
    expect(trainingLinkValue({ anticipation: false, lineByLine: true })).toBe('lines');
    expect(trainingLinkValue({ anticipation: false, lineByLine: false })).toBe('');
    expect(trainingLinkValue(undefined)).toBe('');
  });

  it('recognise only the saved training mode', () => {
    expect(isTrainingMode('training')).toBe(true);
    expect(isTrainingMode('full-section')).toBe(false);
    expect(isTrainingMode(null)).toBe(false);
  });
});

describe('the resume row', () => {
  const base = {
    id: '00000000-0000-4000-8000-000000000001',
    user_id: '00000000-0000-4000-8000-000000000002',
    pool_slug: 'drill::section::pt105-s2',
    completion_id: 'drill::section::pt105-s2',
    data_version: 2,
    question_queue: ['q1'],
    started_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-01T00:00:00.000Z',
  };

  it('keeps a Training Sitting training across a reload', () => {
    const parsed = PracticeSession.parse({ ...base, training: { anticipation: false, lineByLine: true } });
    expect(parsed.training).toEqual({ anticipation: false, lineByLine: true });
  });

  it('reads an older row, or a row with junk, as an ordinary section', () => {
    expect(PracticeSession.parse(base).training).toBeUndefined();
    expect(PracticeSession.parse({ ...base, training: { anticipation: false, lineByLine: false } }).training).toBeUndefined();
    expect(PracticeSession.parse({ ...base, training: 'on' }).training).toBeUndefined();
  });
});

describe('training retake setup path', () => {
  it('opens the LR section setup on the same section, and reads it back', () => {
    const path = trainingRetakeSetupPath(140, 1);
    expect(path).toBe('/practice/exams?view=section&retakePt=140&retakeSection=1');
    expect(readTrainingRetake(new URL(path, 'https://x.test').searchParams)).toEqual({ pt: 140, section: 1 });
  });

  it('ignores a retake outside the section view or with a malformed section', () => {
    const read = (query: string) => readTrainingRetake(new URLSearchParams(query));
    expect(read('view=test&retakePt=140&retakeSection=1')).toBeNull();
    expect(read('view=section&retakePt=140')).toBeNull();
    expect(read('view=section&retakePt=0&retakeSection=1')).toBeNull();
    expect(read('view=section&retakePt=1.5&retakeSection=1')).toBeNull();
    expect(read('view=section&retakePt=abc&retakeSection=1')).toBeNull();
  });
});
