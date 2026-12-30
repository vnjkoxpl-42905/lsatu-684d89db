import { describe, expect, it } from 'vitest';
import { readWorkMessage } from './workMessage';

describe('readWorkMessage', () => {
  it('reads a section into the test and section a student knows', () => {
    expect(readWorkMessage('New assignment: PT156.S2 (LR)\n\nPrepTest 156, Section 2 — Logical Reasoning. Standard time.\n\nView in your Classroom: /practice/exams?view=section')).toMatchObject({
      kind: 'Section', title: 'PrepTest 156, Section 2', sentTitle: 'PT156.S2 (LR)', details: 'Logical Reasoning. Standard time.', route: '/practice/exams?view=section', action: 'Open section',
    });
  });
  it('names the subject when a section was sent without a description', () => {
    expect(readWorkMessage('New assignment: PT148.S3 (RC)\n\nView in your Classroom: /x')?.details).toBe('Reading Comprehension');
  });
  it.each([
    ['New homework: Set 2\n\nSix questions.\n\nStart it in your Classroom: /homework/7', { kind: 'Homework', title: 'Set 2', details: 'Six questions.', action: 'Start homework' }],
    ['New note: The negation test\n\nView it in your Classroom: /classroom/9', { kind: 'Note', title: 'The negation test', details: '', action: 'Read it' }],
    ['New guided drill: Main point\n\nComplete it in your Classroom: /guided/3', { kind: 'Drill', title: 'Main point' }],
    ['New assignment: Reading log\n\nView in your Classroom: /classroom/ta/4', { kind: 'Assignment', title: 'Reading log', action: 'Open assignment' }],
    ['Session recap, December 12\n\nWhat we covered.\n\nView in your Classroom: /my-work/notes', { kind: 'Note', title: 'Session recap, December 12', details: 'What we covered.' }],
  ])('reads %j', (body, expected) => expect(readWorkMessage(body)).toMatchObject(expected));

  it('keeps every paragraph of a longer description', () => {
    expect(readWorkMessage('New homework: A\n\nOne.\n\nTwo.\n\nStart it in your Classroom: /a')?.details).toBe('One.\n\nTwo.');
  });
  it.each([
    'Can you look at /practice/drills before Friday?',
    'New plan: we meet at 5.',
    'View in your Classroom: /a',
    'It is in your Classroom: go there first.',
    '',
  ])('leaves a typed message alone: %j', (body) => expect(readWorkMessage(body)).toBeNull());
});
