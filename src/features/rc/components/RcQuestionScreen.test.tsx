import * as React from 'react';
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import QuestionScreen from '@/components/drill/question/QuestionScreen';
import QuestionTopBar from '@/components/drill/question/QuestionTopBar';
import { RcTimedReader, type RcTimedReaderProps } from '@/components/timed/RcTimedReader';
import { MemoryRouter } from 'react-router-dom';
import { useRcFind } from '../hooks/useRcFind';
import { initialState, passageGroups, passageHeading } from '../lib/rcSession';
import type { RcPassage } from '../lib/rcTypes';
import { RcExamPane, rcScreenTypeStyles } from './RcExamPane';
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
    item={items[0]} heading={passageHeading(items, items[0])} answer={{ selected: null, timeMs: 0, flagged: false, switchCount: 0, eliminations: [] }} blocked={false}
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
  it('groups the numbers by passage and says where each passage sits', () => {
    expect(passageGroups(items)).toEqual([{ label: 'Passage 1', size: 2 }, { label: 'Passage 2', size: 3 }]);
    expect(passageHeading(items, items[0])).toBe('Passage 1 of 2 · Questions 1 to 2');
    expect(passageHeading(items, items[4])).toBe('Passage 2 of 2 · Questions 3 to 5');
    const alone = initialState([passageOf(9, 1)]).items;
    expect(passageHeading(alone, alone[0])).toBe('Question 1');
  });
});

describe('a Reading Comprehension question on the question screen', () => {
  it('uses the number in the set, and offers cross-out without a hover', () => {
    const onToggleElimination = vi.fn();
    render(onScreen(reader({ item: items[3], heading: passageHeading(items, items[3]), onToggleElimination, answer: { selected: 'B', timeMs: 0, flagged: false, switchCount: 0, eliminations: ['C'] } })));
    expect(screen.getByRole('region', { name: 'Question' })).toHaveTextContent(/^4\s*Stem 8-2\?/);
    expect(screen.getByText('Passage 2 of 2 · Questions 3 to 5')).toBeInTheDocument();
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
