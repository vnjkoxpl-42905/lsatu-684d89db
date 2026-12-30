import { describe, expect, it } from 'vitest';
import { CANONICAL_QTYPES } from '@/lib/questionLoader';
import * as content from './entryContent';

describe('public entry page content', () => {
  it('lists exactly the question types the app uses', () => {
    const app = CANONICAL_QTYPES.groups.flatMap((g) => g.types);
    expect(content.QUESTION_TYPES.map((t) => t.name).sort()).toEqual([...app].sort());
    // The heading says 18 in words the visitor reads.
    expect(content.QUESTION_TYPES).toHaveLength(18);
  });

  it('has no em dashes', () => {
    expect(JSON.stringify(content)).not.toMatch(/\u2014/);
  });
});
