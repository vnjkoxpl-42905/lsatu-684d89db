import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { SectionDiagnosisBlock } from './SectionDiagnosisBlock';
import { SectionReportView } from './SectionReportView';
import type { SectionReportData } from './sectionReportModel';
import type { SectionAnalysis } from '@/lib/sectionAnalysis';
import type { SectionQuestionStat } from '@/lib/sectionHistorySave';

// B6: the report a student reads. Stored reports keep the words they were
// saved with, so the screen cleans those too: the walkthrough sitting was
// saved with rule codes, em dashes and internal caveats.

/** Shaped like the walkthrough sitting's saved analysis. */
const legacy = {
  headline: 'This was a timing section, not a knowledge section. What went wrong was decisions under the clock.',
  categories: [{ category: 'process', qnums: [2], percentOfMisses: 4, prescription: 'Rebuild the process for these question types.' }],
  biggestInsights: [{ category: 'process', insight: 'Q2, with no pattern behind them yet.' }],
  findings: [
    {
      rule: 'R1',
      category: 'test-taking',
      headline: 'You did not run out of ability at the end of this section. You ran out of clock.',
      detail: '22 questions went unanswered (Q4, Q5, Q6, Q7, Q8, Q9, Q10, Q11, Q12, Q13, Q14, Q15, Q16, Q17, Q18, Q19, Q20, Q21, Q22, Q23, Q24 and Q25), none of which you ever reached, and 9:00 of overspend upstream is where that time went — Q1 and Q2 each ran past the 1:24 they were owed.',
      prescription: 'Work the earlier questions at the pace you worked the last ones.',
      qnums: [1, 2, ...Array.from({ length: 22 }, (_, i) => i + 4)],
      weight: 100,
    },
    {
      rule: 'R2',
      category: 'test-taking',
      headline: 'The extra time in the first half did not buy accuracy.',
      detail: 'First half: 9:00 for 1/2. Second half: 1:00 for 0/1.',
      prescription: 'Take the pace of the faster stretch as your working pace.',
      qnums: [1, 2, 3],
      weight: 70,
    },
  ],
  breakdowns: [],
  perQuestion: [],
  totals: { answered: 3, correct: 2, missed: 23, unanswered: 22, recoveredInBlindReview: 0, medianTimeMs: 60_000, paceMsPerQuestion: 84_000 },
  notRun: [
    'R10 (knowledge gap versus timing gap) — no blind review was sat, and without one there is no way to tell.',
    'R4 (a second pass that changed nothing) and the difference between a question you skipped and one you never reached — this sitting predates visit tracking.',
    'R9 (EXCEPT-stem misreads) — the question bank does not yet flag which stems are EXCEPT / LEAST / NOT.',
  ],
} as unknown as SectionAnalysis;

describe('SectionDiagnosisBlock (B6)', () => {
  it('shows a stored report with no rule code, em dash or internal caveat', () => {
    const { container } = render(<SectionDiagnosisBlock analysis={legacy} />);
    const text = container.textContent ?? '';
    expect(text).not.toMatch(/\bR\d+\b/);
    expect(text).not.toMatch(/—|–/);
    expect(text).not.toMatch(/predates visit tracking|does not yet flag/);
    // The one caveat a student can use stays, in plain words.
    expect(text).toMatch(/No blind review was sat/);
  });

  it('does not print a question list the finding already gave', () => {
    const { container } = render(<SectionDiagnosisBlock analysis={legacy} />);
    expect((container.textContent ?? '').match(/Q25/g)).toHaveLength(1);
  });

  it('names the questions, as a range, when the finding did not', () => {
    render(<SectionDiagnosisBlock analysis={legacy} />);
    expect(screen.getByText('Questions Q1 to Q3')).toBeTruthy();
  });

  it('says "it" for a single question', () => {
    render(<SectionDiagnosisBlock analysis={legacy} />);
    expect(screen.getByText('Q2, with no pattern behind it yet.')).toBeTruthy();
  });

  it('writes a stored list out as a range, once (the walkthrough category card)', () => {
    const qnums = Array.from({ length: 22 }, (_, i) => i + 4);
    const stored = {
      ...legacy,
      findings: [],
      categories: [{ category: 'test-taking', qnums, percentOfMisses: 96, prescription: '' }],
      biggestInsights: [{
        category: 'test-taking',
        insight: `Q${qnums.slice(0, -1).join(', Q')} and Q25, with no pattern behind them yet.`,
      }],
    } as unknown as SectionAnalysis;
    const { container } = render(<SectionDiagnosisBlock analysis={stored} />);
    const text = container.textContent ?? '';

    expect(screen.getByText('Q4 to Q25, with no pattern behind them yet.')).toBeTruthy();
    expect(text).not.toMatch(/Q5, Q6/);
    // The card does not print the same range again on its own line.
    expect(text.match(/Q4 to Q25/g)).toHaveLength(1);
  });
});

const stat = (over: Partial<SectionQuestionStat> & { qnum: number }): SectionQuestionStat => ({
  qid: `PT152-S2-Q${over.qnum}`,
  qtype: 'Flaw',
  difficulty: 3,
  initialAnswer: 'B',
  correctAnswer: 'B',
  initialCorrect: true,
  timeMs: 90_000,
  flagged: false,
  switchCount: 0,
  ...over,
});

function data(stats: SectionQuestionStat[]): SectionReportData {
  return {
    historyId: 'hist-1', pt: 152, section: 2, stats,
    initialScore: 1, initialTotal: stats.length, initialPercent: 50,
    brScore: 1, brPercent: 50, brDelta: 0, brUsed: true,
    totalTimeMs: 150_000, avgTimeMs: 50_000, unansweredCount: 1,
    predictedScore: null, showPredictionStatus: false,
    analysis: null, analysisSource: null, sectionClock: null, hasDetail: true,
  };
}

describe('SectionReportView rows (B6)', () => {
  const view = (stats: SectionQuestionStat[]) =>
    render(<MemoryRouter><SectionReportView data={data(stats)} onBack={vi.fn()} /></MemoryRouter>);

  it('reads "Blank" where a blank question\'s answer goes', () => {
    view([stat({ qnum: 1 }), stat({ qnum: 2, initialAnswer: '—', initialCorrect: false, timeMs: 0 })]);
    const row = screen.getByRole('button', { name: /^Q2/ });
    expect(within(row).getByText('Blank')).toBeTruthy();
  });

  it('averages time over answered questions only', () => {
    view([
      stat({ qnum: 1, timeMs: 90_000 }),
      stat({ qnum: 2, timeMs: 30_000 }),
      stat({ qnum: 3, initialAnswer: '—', initialCorrect: false, timeMs: 0 }),
    ]);
    expect(screen.getByText('Avg per answer')).toBeTruthy();
    // (90 + 30) / 2 = 1:00, not (90 + 30) / 3 = 0:40.
    expect(screen.getByText('1:00')).toBeTruthy();
    expect(screen.queryByText('Avg per Q')).toBeNull();
  });

  it('leaves out times that were never saved', () => {
    const { container } = render(<MemoryRouter><SectionReportView onBack={vi.fn()}
      data={{ ...data([]), totalTimeMs: 0, initialTotal: 25, unansweredCount: 25, hasDetail: false }} /></MemoryRouter>);
    expect(screen.queryByText('Avg per answer')).toBeNull();
    expect(screen.queryByText('Total time')).toBeNull();
    expect(container.textContent).not.toContain('0:00');
  });

  it('keeps the total when only the question times are missing', () => {
    render(<MemoryRouter><SectionReportView onBack={vi.fn()}
      data={{ ...data([]), totalTimeMs: 120_000, initialTotal: 25, hasDetail: false }} /></MemoryRouter>);
    expect(screen.getByText('Total time')).toBeTruthy();
    expect(screen.getByText('2:00')).toBeTruthy();
    expect(screen.queryByText('Avg per answer')).toBeNull();
  });

  it('labels answer changes in words', () => {
    view([stat({ qnum: 1, switchCount: 2 }), stat({ qnum: 2, switchCount: 1 })]);
    expect(screen.getByText('Changed 2 times')).toBeTruthy();
    expect(screen.getByText('Changed once')).toBeTruthy();
    expect(screen.queryByText('2×')).toBeNull();
  });

  it('shows the student\'s blind review rationale on its row', () => {
    view([stat({ qnum: 1, brAnswer: 'C', brCorrect: false, brChanged: true, brRationale: 'The premise never says the plan worked.' })]);
    expect(screen.getByText(/The premise never says the plan worked\./)).toBeTruthy();
  });
});
