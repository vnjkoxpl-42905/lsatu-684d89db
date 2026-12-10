import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { QuestionManifest } from '@/lib/questionLoader';
import { QuestionPicker } from './QuestionPicker';

const { mockQuestions, mockToast, mockRecordExposures } = vi.hoisted(() => {
  const makeQuestion = (overrides: Record<string, unknown>) => ({
    qid: 'PT101-S1-Q1',
    pt: 101,
    section: 1,
    qnum: 1,
    qtype: 'Strengthen',
    reasoningType: ['Causation'],
    questionFeatures: ['Alternative Cause'],
    difficulty: 1,
    stimulus: 'A compact fixture stimulus.',
    questionStem: 'Which answer most strengthens the argument?',
    answerChoices: { A: 'A', B: 'B', C: 'C', D: 'D', E: 'E' },
    correctAnswer: 'A',
    ...overrides,
  });

  return {
    mockQuestions: [
      makeQuestion({ qid: 'PT101-S1-Q1' }),
      makeQuestion({ qid: 'PT101-S1-Q2', qnum: 2, difficulty: 2 }),
      makeQuestion({
        qid: 'PT101-S2-Q3',
        section: 2,
        qnum: 3,
        difficulty: 3,
        questionFeatures: ['Sampling'],
      }),
      makeQuestion({
        qid: 'PT101-S2-Q4',
        section: 2,
        qnum: 4,
        difficulty: 4,
        questionFeatures: ['Sampling'],
      }),
      makeQuestion({ qid: 'PT101-S1-Q5', qnum: 5, difficulty: 5 }),
      makeQuestion({
        qid: 'PT102-S2-Q6',
        pt: 102,
        section: 2,
        qnum: 6,
        qtype: 'Weaken',
        stimulus: 'A rare botanical argument.',
        difficulty: 3,
        reasoningType: ['Conditional Reasoning'],
        questionFeatures: ['Conditional Diagramming'],
      }),
      makeQuestion({
        qid: 'PT102-S1-Q7',
        pt: 102,
        qnum: 7,
        qtype: 'Weaken',
        difficulty: 4,
        reasoningType: ['Comparative Reasoning'],
        questionFeatures: ['Comparison'],
      }),
    ],
    mockToast: vi.fn(),
    mockRecordExposures: vi.fn(() => Promise.resolve()),
  };
});

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: null, authReady: true }),
}));

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: mockToast }),
}));

vi.mock('@/hooks/useSavedSets', () => ({
  useSavedSets: () => ({
    save: { mutate: vi.fn(), isPending: false },
  }),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {},
}));

vi.mock('@/lib/questionExposure', () => ({
  recordExposures: mockRecordExposures,
}));

vi.mock('@/lib/questionLoader', () => ({
  CANONICAL_QTYPES: {
    allTypes: ['Strengthen', 'Weaken'],
    groups: [{ name: 'Core', types: ['Strengthen', 'Weaken'] }],
  },
  questionBank: {
    getAllQuestions: () => mockQuestions,
    getQuestion: (qid: string) => mockQuestions.find((question) => question.qid === qid),
    shuffleQuestions: (questions: unknown[]) => [...questions],
  },
  shuffleArray: (values: unknown[]) => [...values],
}));

const manifest: QuestionManifest = {
  totalQuestions: 7,
  byPT: { PT101: 5, PT102: 2 },
  byQType: { Strengthen: 5, Weaken: 2 },
  byFeature: {
    'Alternative Cause': 3,
    Sampling: 2,
    'Conditional Diagramming': 1,
    Comparison: 1,
  },
  byReasoningType: {
    Causation: 5,
    'Conditional Reasoning': 1,
    'Comparative Reasoning': 1,
  },
  bySection: { 1: 4, 2: 3 },
  byDifficulty: { 1: 1, 2: 1, 3: 2, 4: 2, 5: 1 },
  sections: [
    { pt: 101, section: 1, count: 3, filename: 'PT101-S1.json' },
    { pt: 101, section: 2, count: 2, filename: 'PT101-S2.json' },
    { pt: 102, section: 1, count: 1, filename: 'PT102-S1.json' },
    { pt: 102, section: 2, count: 1, filename: 'PT102-S2.json' },
  ],
};

function choose(mode: 'Pick for me' | "I'll choose") {
  fireEvent.click(screen.getByRole('radio', { name: mode }));
}

/** `manual` opens the question list with every setting visible. */
function setup(manual = true) {
  const onStartDrill = vi.fn();
  const onCancel = vi.fn();
  const view = render(
    <QuestionPicker manifest={manifest} onStartDrill={onStartDrill} onCancel={onCancel} />,
  );
  if (manual) choose("I'll choose");
  fireEvent.click(screen.getByRole('button', { name: 'More options' }));
  return { ...view, onStartDrill, onCancel };
}

function trigger(name: RegExp) {
  const fields = screen.getAllByRole('button', { name }).filter((button) => button.classList.contains('lr-field-control'));
  expect(fields).toHaveLength(1);
  return fields[0];
}

function togglePopoverOption(triggerName: RegExp, checkboxId: string) {
  fireEvent.click(trigger(triggerName));
  const checkbox = document.getElementById(checkboxId);
  expect(checkbox).not.toBeNull();
  fireEvent.click(checkbox!);
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
}

function pasteReferences(text: string) {
  const input = screen.getByRole('searchbox', { name: 'Find questions by text or PrepTest reference' });
  fireEvent.change(input, { target: { value: text } });
  fireEvent.keyDown(input, { key: 'Enter' });
}

function previewSet() {
  fireEvent.click(screen.getAllByRole('button', { name: 'Preview drill' })[0]);
}

describe('QuestionPicker LR drill setup', () => {
  beforeEach(() => {
    mockToast.mockClear();
    mockRecordExposures.mockClear();
  });

  it('returns to practice options from the header', () => {
    const { onCancel } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Back to practice' }));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('starts as a short form that picks for the student, with no question list', () => {
    const onStartDrill = vi.fn();
    render(<QuestionPicker manifest={manifest} onStartDrill={onStartDrill} onCancel={vi.fn()} />);
    expect(screen.getByRole('radio', { name: 'Pick for me' })).toBeChecked();
    expect(trigger(/^Question type/)).toHaveTextContent('Any');
    expect(trigger(/^Difficulty/)).toHaveTextContent('Any');
    expect(screen.getByRole('combobox', { name: 'Number of questions' })).toBeInTheDocument();
    // Options stay closed until asked for: no wall of types on the page.
    expect(screen.queryByText('Weaken')).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'More options' }));
    expect(trigger(/^Reasoning/)).toBeInTheDocument();
    expect(trigger(/^Question features/)).toBeInTheDocument();
    expect(trigger(/^PrepTest/)).toBeInTheDocument();
    expect(onStartDrill).not.toHaveBeenCalled();
    expect(mockRecordExposures).not.toHaveBeenCalled();
  });

  it('swaps the question count for a list when the student chooses', () => {
    setup();
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Number of questions' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start drill' })).toBeDisabled();
    expect(screen.getByText('Add questions from the list.')).toBeInTheDocument();
    choose('Pick for me');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Preview drill' })).toBeEnabled();
  });

  it('says when closed options are still narrowing the drill', () => {
    setup(false);
    togglePopoverOption(/^PrepTest/, 'pt-101');
    fireEvent.click(screen.getByRole('button', { name: 'More options' }));
    expect(screen.getByRole('button', { name: 'More options (1 set)' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('combines PrepTest, section, reasoning, feature, and level filters', () => {
    setup();
    togglePopoverOption(/^PrepTest/, 'pt-101');
    togglePopoverOption(/^Section/, 'section-1');
    togglePopoverOption(/^Reasoning/, 'rt-Causation');
    togglePopoverOption(/^Question features/, 'feat-Alternative Cause');
    togglePopoverOption(/^Difficulty/, 'difficulty-easy');
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(3);
  });

  it('names the chosen question types on the closed field and clears them', () => {
    setup();
    fireEvent.click(trigger(/^Question type/));
    const panel = screen.getByRole('dialog', { name: 'Question type' });
    fireEvent.click(within(panel).getByRole('checkbox', { name: 'Weaken' }));
    expect(trigger(/^Question type/)).toHaveTextContent('Weaken');
    expect(within(panel).getByRole('checkbox', { name: 'Strengthen' })).not.toBeChecked();
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(3);
    fireEvent.click(within(panel).getByRole('button', { name: 'Clear' }));
    expect(trigger(/^Question type/)).toHaveTextContent('Any');
    fireEvent.click(within(panel).getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(8);
  });

  it('treats Easy, Medium and Hard as grouped difficulty choices', () => {
    setup();
    togglePopoverOption(/^Difficulty/, 'difficulty-hard');
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Preview PT 101 section 2 question 4' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Preview PT 101 section 1 question 5' })).toBeInTheDocument();
    togglePopoverOption(/^Difficulty/, 'difficulty-hard');
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(8);
  });

  it('retains a selected option when its contextual count becomes zero', () => {
    setup();
    togglePopoverOption(/^Reasoning/, 'rt-Comparative Reasoning');
    pasteReferences('Q1');
    expect(screen.getByText('No questions match your choices')).toBeInTheDocument();
    fireEvent.click(trigger(/^Reasoning/));
    expect(document.getElementById('rt-Comparative Reasoning')).toBeChecked();
    expect(document.querySelector('label[for="rt-Comparative Reasoning"]')).toHaveTextContent('Comparison');
  });

  it('clears one facet or all filters without removing exact picks', () => {
    setup();
    pasteReferences('PT101.S1.Q1');
    togglePopoverOption(/^PrepTest/, 'pt-101');
    fireEvent.click(trigger(/^Reasoning/));
    fireEvent.click(document.getElementById('rt-Causation')!);
    const header = document.getElementById('rt-Causation')!.closest<HTMLElement>('[role=dialog]')!;
    fireEvent.click(within(header).getByRole('button', { name: 'Clear' }));
    expect(trigger(/^PrepTest/)).toHaveAccessibleName(/101/);
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.getByRole('button', { name: 'Remove PT101 section 1 question 1' })).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(8);
  });

  it('finds a question by its dotted address', () => {
    setup();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find questions by text or PrepTest reference' }), {
      target: { value: 'PT102.S2.Q6' },
    });
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(2);
  });

  it('adds a question from the list without starting a drill', () => {
    const { onStartDrill } = setup();
    togglePopoverOption(/^PrepTest/, 'pt-101');
    togglePopoverOption(/^Section/, 'section-2');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select PT101 section 2 question 3' }));
    expect(screen.getByRole('button', { name: 'Remove PT101 section 2 question 3' })).toBeInTheDocument();
    expect(screen.getByText('1 question')).toBeInTheDocument();
    expect(onStartDrill).not.toHaveBeenCalled();
  });

  it('uses the same field for text search and multiple exact questions', () => {
    setup();
    const search = screen.getByRole('searchbox', { name: 'Find questions by text or PrepTest reference' });
    fireEvent.change(search, { target: { value: 'botanical' } });
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Add questions' })).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: 'PT101.S1.Q1, PT101.S1.Q2' } });
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Add questions' }));
    expect(screen.getByRole('button', { name: 'Remove PT101 section 1 question 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove PT101 section 1 question 2' })).toBeInTheDocument();
    expect(search).toHaveValue('');
  });

  it('previews and launches the exact set shown', () => {
    const { onStartDrill } = setup(false);
    previewSet();
    fireEvent.click(screen.getByRole('button', { name: 'Start drill' }));
    expect(onStartDrill).toHaveBeenCalledWith(expect.objectContaining({
      count: 5,
      selectedQids: [
        'PT101-S1-Q1',
        'PT101-S1-Q2',
        'PT101-S2-Q3',
        'PT101-S2-Q4',
        'PT101-S1-Q5',
      ],
    }));
  });

  it('launches only the chosen questions, whatever the list is narrowed to', () => {
    const { onStartDrill } = setup();
    pasteReferences('PT102.S2.Q6, PT101.S1.Q2');
    togglePopoverOption(/^Section/, 'section-1');
    fireEvent.click(screen.getByRole('button', { name: 'Start drill' }));
    const config = onStartDrill.mock.calls[0][0];
    expect(config.selectedQids).toEqual(['PT102-S2-Q6', 'PT101-S1-Q2']);
    expect(config.count).toBe(2);
    expect(config.sections).toBeUndefined();
  });

  it('keeps chosen questions out of a drill picked for the student, and keeps them for later', () => {
    const { onStartDrill } = setup();
    pasteReferences('PT102.S2.Q6');
    choose('Pick for me');
    previewSet();
    fireEvent.click(screen.getByRole('button', { name: 'Start drill' }));
    expect(onStartDrill.mock.calls[0][0].selectedQids).not.toContain('PT102-S2-Q6');
    choose("I'll choose");
    expect(screen.getByRole('button', { name: 'Remove PT102 section 2 question 6' })).toBeInTheDocument();
  });

  it('shows every launched question before starting', async () => {
    const { onStartDrill } = setup();
    pasteReferences('PT102.S2.Q6, PT101.S2.Q4');
    const viewQuestions = screen.getByRole('button', { name: 'View questions' });
    fireEvent.click(viewQuestions);
    const dialog = screen.getByRole('dialog', { name: 'Your drill' });
    expect(dialog.querySelectorAll('details')).toHaveLength(2);
    expect(within(dialog).getByText(/PT 101 · Section 2 · Question 4/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByText(/PT 102 · Section 2 · Question 6/));
    expect(within(dialog).getByText('A rare botanical argument.')).toBeInTheDocument();
    expect(within(dialog).queryByText(/correct answer:/i)).not.toBeInTheDocument();
    expect(onStartDrill).not.toHaveBeenCalled();
    expect(mockRecordExposures).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Back to setup' }));
    await waitFor(() => expect(viewQuestions).toHaveFocus());
    fireEvent.click(viewQuestions);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Start drill' }));
    expect(onStartDrill.mock.calls[0][0].selectedQids).toHaveLength(2);
  });

  it('moves focus to the questions once a drill is previewed', () => {
    setup(false);
    previewSet();
    expect(screen.getByRole('button', { name: 'View questions' })).toHaveFocus();
  });

  it('blocks preview when filters cannot fill the remaining places', () => {
    setup(false);
    togglePopoverOption(/^PrepTest/, 'pt-102');
    expect(screen.getByText('Choose fewer questions, or broaden your choices.')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Preview drill' })[0]).toBeDisabled();
  });

  it('applies a pasted range and rejects invalid references atomically', () => {
    setup();
    expect(screen.queryByText('Advanced: add several by reference')).not.toBeInTheDocument();
    pasteReferences('PT101 S1 Q1,2');
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(3);
    pasteReferences('PT101.S1.Q1, PT101.S9.Q99');
    expect(screen.getByRole('alert')).toHaveTextContent('Nothing was added');
    expect(screen.queryByRole('button', { name: /Remove PT/ })).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).not.toHaveTextContent('PT101.S9.Q99');
  });

  it('adds the same question once', () => {
    const { onStartDrill } = setup();
    pasteReferences('PT101.S1.Q2');
    pasteReferences('PT101.S1.Q2, PT101.S1.Q1');
    fireEvent.click(screen.getByRole('button', { name: 'Start drill' }));
    expect(onStartDrill.mock.calls[0][0].selectedQids).toEqual(['PT101-S1-Q2', 'PT101-S1-Q1']);
  });

  it('clears a preview visibly when the settings change, then launches only the new preview', () => {
    const { onStartDrill } = setup(false);
    previewSet();
    expect(screen.getByRole('button', { name: 'Start drill' })).toBeInTheDocument();
    togglePopoverOption(/^PrepTest/, 'pt-101');
    expect(screen.queryByRole('button', { name: 'Start drill' })).not.toBeInTheDocument();
    expect(screen.getByText(/Your choices changed/)).toBeInTheDocument();
    previewSet();
    expect(screen.queryByText(/Your choices changed/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start drill' }));
    expect(onStartDrill.mock.calls[0][0].pts).toEqual([101]);
  });

  it('keeps the chosen drill when only the search changes', () => {
    setup();
    pasteReferences('PT101.S1.Q1');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find questions by text or PrepTest reference' }), {
      target: { value: 'botanical' },
    });
    expect(screen.getByRole('button', { name: 'Start drill' })).toBeEnabled();
  });

  it('hands a previewed drill over for editing and moves focus to search', () => {
    const { onStartDrill } = setup(false);
    previewSet();
    fireEvent.click(screen.getByRole('button', { name: 'Edit questions' }));
    expect(screen.getByRole('radio', { name: "I'll choose" })).toBeChecked();
    expect(screen.getByRole('searchbox', { name: 'Find questions by text or PrepTest reference' })).toHaveFocus();
    expect(screen.getAllByRole('button', { name: /Remove PT/ })).toHaveLength(5);
    expect(onStartDrill).not.toHaveBeenCalled();
    expect(mockRecordExposures).not.toHaveBeenCalled();
  });

  it('launches once when Start is pressed twice in one batch', () => {
    const { onStartDrill } = setup(false);
    previewSet();
    const start = screen.getByRole('button', { name: 'Start drill' });
    act(() => {
      start.click();
      start.click();
    });
    expect(onStartDrill).toHaveBeenCalledTimes(1);
    expect(mockRecordExposures).not.toHaveBeenCalled(); // no signed-in user in this harness
  });

  it('keeps the builder free of bank totals, technical jargon and timing copy', () => {
    const { container } = setup(false);
    expect(container).not.toHaveTextContent(/matching|available|filter|clock|time limit|recorded|from filters|added by you/i);
    expect(screen.getByRole('combobox', { name: 'Number of questions' })).toBeInTheDocument();
    previewSet();
    expect(screen.getByRole('button', { name: 'Start drill' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'View questions' })).toBeInTheDocument();
  });
});
