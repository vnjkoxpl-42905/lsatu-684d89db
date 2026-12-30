import * as React from 'react';
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import QuestionScreen from '@/components/drill/question/QuestionScreen';
import QuestionTopBar from '@/components/drill/question/QuestionTopBar';
import { RcTimedReader, type RcTimedReaderProps } from '@/components/timed/RcTimedReader';
import { MemoryRouter } from 'react-router-dom';
import { useRcFind } from '../hooks/useRcFind';
import { initialState, passageGroups } from '../lib/rcSession';
import type { RcPassage } from '../lib/rcTypes';
import { RcExamPane, rcScreenTypeStyles } from './RcExamPane';
import { RcEvidenceProvider } from './RcEvidenceText';
import { RcPassagePane } from './RcPassagePane';
import { RcQuestionPane } from './RcQuestionPane';

const passageOf = (passageId: number, questions: number) => ({
  passageId, preptest: 140, section: 1, setNumber: passageId, title: `Passage title ${passageId}`, topic: null, format: null, frameworks: [], difficulty: null,
  text: 'First paragraph about risk.\n\nSecond paragraph about trust.', summaries: {},
  questions: Array.from({ length: questions }, (_, index) => ({
    questionId: passageId * 100 + index, position: index + 1, questionType: 'Main Point', questionTypeFamily: 'Big Picture', difficulty: null,
    prompt: `Stem ${passageId}-${index + 1}?`, correctAnswer: 'A', hasWrittenExplanation: false, explanationBlocks: [], totalResponses: null, features: [],
    choices: ['A', 'B', 'C', 'D', 'E'].map((letter) => ({ letter, text: `Text ${letter}`, tag: null, percent: null, responseCount: null, correct: letter === 'A', explanation: null })),
  })),
}) as unknown as RcPassage;
const { items } = initialState([passageOf(7, 2), passageOf(8, 3)]);
const noop = () => undefined;
const Router = ({ children }: { children: React.ReactNode }) => <MemoryRouter>{children}</MemoryRouter>;

const reader = (over: Partial<RcTimedReaderProps> = {}) => (
  <RcTimedReader
    item={items[0]} answer={{ selected: null, timeMs: 0, flagged: false, switchCount: 0, eliminations: [] }} blocked={false}
    fontScale={1} find="" marker="none" color="yellow" onColorChange={noop} passageOnly={false} marks={[]} onMarksChange={noop} scrollTop={0} onScrollTop={noop}
    onSelect={noop} onToggleElimination={noop} onToggleFlag={noop} {...over}
  />
);
const onScreen = (children: React.ReactNode) => <QuestionScreen top={null}>{children}</QuestionScreen>;
const row = (letter: string) => screen.getByRole('button', { name: `Choice ${letter}` }).closest('li')!;

function narrow() {
  vi.stubGlobal('ResizeObserver', class {
    constructor(private callback: (entries: unknown[]) => void) {}
    observe() { this.callback([{ contentRect: { width: 390 } }]); }
    disconnect() {}
  });
}
afterEach(() => { vi.unstubAllGlobals(); });

describe('which passage a question belongs to', () => {
  it('groups the numbers by passage', () => {
    expect(passageGroups(items)).toEqual([{ label: 'Passage 1', size: 2 }, { label: 'Passage 2', size: 3 }]);
  });
});

describe('a Reading Comprehension question on the question screen', () => {
  it('uses the number in the set, and offers cross-out without a hover', () => {
    const onToggleElimination = vi.fn();
    render(onScreen(reader({ item: items[3], onToggleElimination, answer: { selected: 'B', timeMs: 0, flagged: false, switchCount: 0, eliminations: ['C'] } })));
    expect(screen.getByRole('region', { name: 'Question' })).toHaveTextContent(/^4\s*Stem 8-2\?/);
    // The numbers along the bottom already say this, so the passage starts with its title.
    expect(screen.queryByText(/Questions 3 to 5/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cross out choice A' }));
    expect(onToggleElimination).toHaveBeenCalledWith('A');
    fireEvent.click(screen.getByRole('button', { name: 'Restore choice C' }));
    expect(onToggleElimination).toHaveBeenLastCalledWith('C');
    expect(row('B')).toHaveAttribute('data-state', 'picked');
    expect(within(row('B')).queryByRole('button', { name: /cross out|restore/i })).not.toBeInTheDocument();
  });

  it('starts each question at its top', () => {
    const view = render(onScreen(reader()));
    const column = screen.getByRole('region', { name: 'Question' });
    column.scrollTop = 200;
    view.rerender(onScreen(reader({ item: items[1] })));
    expect(column.scrollTop).toBe(0);
  });

  it('says the verdict in words, and brings the result into view when it arrives', () => {
    const pane = (revealed: boolean) => onScreen(
      <RcQuestionPane item={items[0]} selected="B" eliminations={['C']} flagged={false} revealed={revealed} reattemptMode={false} reattemptPick={null} onSelect={noop} onToggleElimination={noop}
        onToggleFlag={noop} onSkipToAnswer={noop} type={rcScreenTypeStyles(1, 0)} highlights={[]} color="yellow" onColorChange={noop} highlightMode="none" onAddHighlight={noop} onRemoveHighlight={noop} onRemoveRange={noop} />,
    );
    const view = render(pane(false), { wrapper: Router });
    const column = screen.getByRole('region', { name: 'Question' });
    expect(row('A')).toHaveAttribute('data-state', 'idle');
    column.scrollTop = 300;
    view.rerender(pane(true));
    expect(column.scrollTop).toBe(0);
    expect(within(row('A')).getByText('Correct')).toBeInTheDocument();
    expect(row('B')).toHaveTextContent('Your answer, incorrect');
    expect(row('C')).toHaveAttribute('data-state', 'out');
    expect(screen.queryByRole('button', { name: /cross out|restore/i })).not.toBeInTheDocument();
  });

  it('keeps the older look off the question screen, where review pages use it', () => {
    render(reader());
    expect(document.querySelector('.q-row')).toBeNull();
    expect(screen.getByRole('button', { name: 'Choice A' })).toBeInTheDocument();
  });
});

describe('one side at a time on a phone', () => {
  const pane = (passageId: number, questionId: number, find = '') => onScreen(
    <RcExamPane responsive schemeClassName="" passageOnly={false} step={{ passageId, questionId }} passageFocusKey={find} passage={<p>The passage</p>} question={<p>The question</p>} />,
  );
  it('stays on the question while its passage is worked, and turns to the text for a new passage or a match', () => {
    narrow();
    const view = render(pane(7, 700));
    expect(screen.getByText('The passage')).toBeInTheDocument();
    view.rerender(pane(7, 701));
    expect(screen.getByText('The question')).toBeInTheDocument();
    expect(screen.queryByText('The passage')).not.toBeInTheDocument();
    view.rerender(pane(8, 800));
    expect(screen.getByText('The passage')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Question' }));
    // The clock redraws the page several times a second. That must not turn it back.
    view.rerender(pane(8, 800));
    expect(screen.getByText('The question')).toBeInTheDocument();
    view.rerender(pane(8, 800, 'risk:0'));
    expect(screen.getByText('The passage')).toBeInTheDocument();
  });
});

describe('find in the passage', () => {
  it('counts matches, steps both ways and wraps, and starts over for a new word or passage', () => {
    const { result, rerender } = renderHook(({ query, passageId }) => useRcFind(query, passageId), { initialProps: { query: 'r', passageId: 7 } });
    expect(result.current.matches).toBeUndefined();
    rerender({ query: 'risk', passageId: 7 });
    act(() => result.current.onFindCount(3));
    expect(result.current.matches).toMatchObject({ count: 3, index: 0 });
    act(() => result.current.matches!.onStep(-1));
    expect(result.current.findIndex).toBe(2);
    act(() => result.current.matches!.onStep(1));
    expect(result.current.findIndex).toBe(0);
    act(() => result.current.matches!.onStep(1));
    rerender({ query: 'risk', passageId: 8 });
    expect(result.current.findIndex).toBe(0);
  });

  it('steps with Enter and Shift+Enter, and says when there is nothing to step to', () => {
    const onStep = vi.fn();
    const bar = (count: number) => <QuestionTopBar crumbs={[{ label: 'PrepTest 140' }]} mode="none" setMode={noop} search="risk" setSearch={noop} fontScale={1} setFontScale={noop} matches={{ count, index: 0, onStep }} />;
    const view = render(bar(2));
    expect(screen.getByRole('status')).toHaveTextContent('1 of 2');
    const field = screen.getByLabelText('Find text in passage');
    fireEvent.keyDown(field, { key: 'Enter' });
    fireEvent.keyDown(field, { key: 'Enter', shiftKey: true });
    expect(onStep.mock.calls).toEqual([[1], [-1]]);
    view.rerender(bar(0));
    expect(screen.getByRole('status')).toHaveTextContent('No matches');
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onStep).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button', { name: 'Next match' })).toBeDisabled();
  });
});

describe('a finished question', () => {
  const item = {
    ...items[0],
    question: {
      ...items[0].question,
      explanationBlocks: [{ heading: 'Anticipate', body: 'Look at the 2nd paragraph.' }],
      choices: items[0].question.choices.map((choice) => ({
        ...choice, percent: 40, tag: choice.correct ? 'Correct' : 'Too Strong',
        explanation: choice.letter === 'E' ? null : choice.correct ? 'It says *Second paragraph about trust*, not *something about doubt here*.' : 'No support.',
      })),
    },
  };
  const review = (over: Partial<React.ComponentProps<typeof RcQuestionPane>> = {}) => (
    <RcQuestionPane item={item} selected="B" eliminations={[]} flagged={false} revealed reattemptMode={false} reattemptPick={null} onSelect={noop} onToggleElimination={noop}
      onToggleFlag={noop} onSkipToAnswer={noop} type={rcScreenTypeStyles(1, 0)} highlights={[]} color="yellow" onColorChange={noop} highlightMode="none" onAddHighlight={noop} onRemoveHighlight={noop} onRemoveRange={noop} {...over} />
  );

  it('gives the result in one line, keeps the walkthrough shut, and says who chose what in plain words', () => {
    render(onScreen(review()), { wrapper: Router });
    expect(screen.getByText('The answer is A.')).toBeInTheDocument();
    expect(screen.queryByText('Anticipate')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Walkthrough' }));
    expect(screen.getByRole('heading', { name: 'Anticipate' })).toBeInTheDocument();
    expect(within(row('B')).getByText('40% of students')).toBeInTheDocument();
    expect(within(row('A')).getAllByText('Correct')).toHaveLength(1);
    expect(screen.getByText('No written explanation for E yet.')).toBeInTheDocument();
    expect(within(row('E')).queryByRole('button', { name: /explanation/ })).not.toBeInTheDocument();
  });

  it('opens the right answer and the pick, and leaves the rest to the student', () => {
    render(onScreen(review()), { wrapper: Router });
    expect(['A', 'B', 'C'].map((letter) => within(row(letter)).getByRole('button', { name: /explanation for/ }).getAttribute('aria-expanded'))).toEqual(['true', 'true', 'false']);
  });

  it('says a blank question was left blank, and offers every result at once', () => {
    const onShowAll = vi.fn();
    const view = render(onScreen(review({ selected: null, reattemptMode: true, revealed: true, onShowAll })), { wrapper: Router });
    expect(screen.queryByText(/The answer is/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Cross out/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show all answers' }));
    expect(onShowAll).toHaveBeenCalledOnce();
    view.rerender(onScreen(review({ selected: null })));
    expect(screen.getByText('Left blank')).toBeInTheDocument();
  });

  it('links only what is in the passage', () => {
    const onShow = vi.fn();
    render(onScreen(<RcEvidenceProvider passage={item.passage} onShow={onShow}>{review()}</RcEvidenceProvider>), { wrapper: Router });
    expect(screen.queryByRole('button', { name: /something about doubt/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Second paragraph about trust/ }));
    expect(onShow).toHaveBeenLastCalledWith({ kind: 'quote', text: 'Second paragraph about trust' });
    fireEvent.click(screen.getByRole('button', { name: 'Walkthrough' }));
    fireEvent.click(screen.getByRole('button', { name: /2nd paragraph/ }));
    expect(onShow).toHaveBeenLastCalledWith({ kind: 'paragraph', number: 2 });
  });

  it('marks the line asked for without touching the student\'s highlight or the text', () => {
    const passage = (evidence: React.ComponentProps<typeof RcPassagePane>['evidence']) => onScreen(
      <RcPassagePane passage={item.passage} highlights={highlights} color="yellow" onColorChange={noop} onAddHighlight={noop} onRemoveHighlight={noop} onRemoveRange={noop} highlightMode="none"
        findQuery="" findIndex={0} onFindCount={noop} scrollTop={0} onScroll={noop} textStyle={{}} evidence={evidence} />,
    );
    const highlights = [{ target: 'passage', start: 6, end: 15, color: 'yellow' }] as React.ComponentProps<typeof RcPassagePane>['highlights'];
    const marks = (attr: string) => Array.from(document.querySelectorAll(`mark[${attr}]`), (mark) => mark.textContent).join('');
    const view = render(passage(null));
    const words = document.querySelector('.rc-passage-text')!.textContent;
    view.rerender(passage({ id: 1, target: { kind: 'paragraph', number: 1 } }));
    expect(marks('data-rc-evidence')).toBe('First paragraph about risk.');
    view.rerender(passage({ id: 2, target: { kind: 'quote', text: 'paragraph about trust' } }));
    expect(marks('data-rc-evidence')).toBe('paragraph about trust');
    view.rerender(passage(null));
    expect(marks('data-rc-evidence')).toBe('');
    expect(marks('data-rc-highlight')).toBe('paragraph');
    expect(document.querySelector('.rc-passage-text')!.textContent).toBe(words);
  });

  it('on a phone, keeps the question in sight under the passage and comes back to the same line', () => {
    narrow();
    render(onScreen(
      <RcExamPane responsive schemeClassName="" passageOnly={false} step={{ passageId: 7, questionId: 700 }} asking={{ number: 1, stem: '*Stem* 7-1?' }} passage={<p>The passage</p>} question={review()} />,
    ), { wrapper: Router });
    fireEvent.click(screen.getByRole('button', { name: '1 Stem 7-1?' }));
    const column = screen.getByRole('region', { name: 'Question' });
    fireEvent.click(within(row('C')).getByRole('button', { name: 'Show explanation for C' }));
    column.scrollTop = 240;
    fireEvent.scroll(column);
    fireEvent.click(screen.getByRole('button', { name: 'Passage' }));
    fireEvent.click(screen.getByRole('button', { name: 'Question' }));
    expect(screen.getByRole('region', { name: 'Question' }).scrollTop).toBe(240);
    expect(within(row('C')).getByRole('button', { name: 'Hide explanation for C' })).toBeInTheDocument();
  });
});
