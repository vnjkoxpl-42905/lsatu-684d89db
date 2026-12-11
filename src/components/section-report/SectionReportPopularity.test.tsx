import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SectionReport, type SectionReportProps } from './SectionReport';
import { sectionHistoryToReportData } from './sectionReportModel';
import type { OwnedSectionReportResult, SectionHistoryRow } from '@/lib/sectionHistory';

const { from, select, inFilter, abortSignal } = vi.hoisted(() => ({
  from: vi.fn(),
  select: vi.fn(),
  inFilter: vi.fn(),
  abortSignal: vi.fn(),
}));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'student' } }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from } }));

const q1 = 'PT152-S2-Q1';
const q2 = 'PT152-S2-Q2';
const question = (qid: string, qnum: number) => ({
  qid, qnum, qtype: 'Flaw', difficulty: 3, initialAnswer: 'A',
  correctAnswer: 'A', initialCorrect: true, timeMs: 50_000, switchCount: 0, flagged: false,
});
const row: SectionHistoryRow = {
  id: 'section-1',
  mode: 'full-section',
  practiceTestRunId: null,
  pt: 152,
  section: 2,
  completedAt: '2026-11-29T13:00:00Z',
  questions: [question(q1, 1), question(q2, 2)],
  initialScore: 2,
  initialTotal: 2,
  initialPercent: 100,
  brScore: null,
  brPercent: null,
  brDelta: null,
  brUsed: false,
  totalTimeMs: 100_000,
  avgTimeMs: 50_000,
  unansweredCount: 0,
  byQtype: {},
  byDifficulty: {},
  analysis: null,
};

function percentages(qid: string, values: (number | null)[]) {
  return {
    qid,
    lr_answer_choices: values.map((student_percent, i) => ({ letter: 'ABCDE'[i], student_percent })),
  };
}

function renderReport(props: Omit<SectionReportProps, 'onBack'>) {
  const client = new QueryClient();
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <SectionReport {...props} onBack={() => {}} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function showReport(result: OwnedSectionReportResult = { state: 'released', row }) {
  return renderReport({ historyId: row.id, initialResult: result });
}

/** The shares sit behind each row's arrow. */
async function openDetails() {
  (await screen.findAllByRole('button', { name: /^More about question/ })).forEach((button) => fireEvent.click(button));
}

describe('section report answer popularity', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    from.mockReturnValue({ select });
    select.mockReturnValue({ in: inFilter });
    inFilter.mockReturnValue({ abortSignal });
  });

  it.each([97, 100, 103])('shows all five bars when percentages sum to %i', async (sum) => {
    abortSignal.mockResolvedValue({
      data: [percentages(q1, [0, 5, 15, 20, sum - 40])], error: null,
    });
    showReport();
    await openDetails();
    const bars = await screen.findByRole('group', { name: 'Test takers' });
    expect(within(bars).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'A 0%', 'B 5%', 'C 15%', 'D 20%', `E ${sum - 40}%`,
    ]);
    expect(bars.querySelectorAll('[style*="width"]')).toHaveLength(5);
  });

  it.each([
    { name: 'missing data', invalid: [] },
    { name: 'a missing choice', invalid: [percentages(q1, [60, 20, 10, 10])] },
    { name: 'a null percentage', invalid: [percentages(q1, [60, 20, 10, 10, null])] },
    { name: 'a total below 97', invalid: [percentages(q1, [60, 20, 10, 5, 1])] },
    { name: 'a total above 103', invalid: [percentages(q1, [60, 20, 10, 9, 5])] },
    { name: 'an invalid percentage', invalid: [percentages(q1, [101, -1, 0, 0, 0])] },
  ])('omits the group for $name', async ({ invalid }) => {
    abortSignal.mockResolvedValue({
      data: [...invalid, percentages(q2, [31, 23, 20, 16, 10])], error: null,
    });
    showReport();
    await openDetails();
    await screen.findByText('31%');
    expect(screen.getAllByRole('group', { name: 'Test takers' })).toHaveLength(1);
  });

  it('requests both questions in one query and keeps their bars independent', async () => {
    abortSignal.mockResolvedValue({
      data: [percentages(q1, [45, 25, 15, 10, 5]), percentages(q2, [30, 20, 15, 10, 25])],
      error: null,
    });
    showReport();
    await openDetails();
    await screen.findByText('30%');
    const groups = screen.getAllByRole('group', { name: 'Test takers' });
    expect(groups).toHaveLength(2);
    expect(within(groups[0]).getByText('45%')).toBeInTheDocument();
    expect(within(groups[1]).getByText('30%')).toBeInTheDocument();
    expect(from).toHaveBeenCalledExactlyOnceWith('lr_questions');
    expect(select).toHaveBeenCalledExactlyOnceWith('qid, lr_answer_choices(letter, student_percent)');
    expect(inFilter).toHaveBeenCalledExactlyOnceWith('qid', [q1, q2]);
  });

  it('neither renders nor requests popularity when blind review has not released the section', () => {
    showReport({
      state: 'sealed', reason: 'blind-review', id: row.id, pt: row.pt,
      section: row.section, completedAt: row.completedAt, questionQids: [q1, q2],
    });
    expect(screen.getByRole('heading', { name: 'Section complete' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Test takers' })).not.toBeInTheDocument();
    expect(from).not.toHaveBeenCalled();
  });

  it('keeps popularity off the in-memory report until its caller verifies release', () => {
    renderReport({ fallbackData: sectionHistoryToReportData(row) });
    expect(screen.getByRole('button', { name: /Q1 Flaw/ })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Test takers' })).not.toBeInTheDocument();
    expect(from).not.toHaveBeenCalled();
  });

  it('uses the same batch on an in-memory report cleared for release', async () => {
    abortSignal.mockResolvedValue({
      data: [percentages(q1, [45, 25, 15, 10, 5])], error: null,
    });
    renderReport({ fallbackData: sectionHistoryToReportData(row), fallbackPopularityReleased: true });
    await openDetails();
    expect(await screen.findByRole('group', { name: 'Test takers' })).toBeInTheDocument();
    expect(inFilter).toHaveBeenCalledExactlyOnceWith('qid', [q1, q2]);
  });

  it('leaves RC rows empty and makes no LR request for an RC roster', () => {
    showReport({
      state: 'released',
      row: { ...row, questions: [{ ...question('pt152-s1-p1-q1', 1), qtype: 'Main Point' }] },
    });
    expect(screen.getByRole('button', { name: /Q1 Main Point/ })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Test takers' })).not.toBeInTheDocument();
    expect(from).not.toHaveBeenCalled();
  });
});
