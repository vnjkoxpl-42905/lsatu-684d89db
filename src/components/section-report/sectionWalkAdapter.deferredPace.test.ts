import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDeferredBrSession, storedPaceMsPerQuestion } from './sectionWalkAdapter';
import { saveSectionBlindReview } from '@/lib/sectionReviewRecord';
import type { SectionHistoryRow } from '@/lib/sectionHistory';
import type { SectionQuestionStat } from '@/lib/sectionHistorySave';
import type { SectionAnalysis } from '@/lib/sectionAnalysis';
import type { BlindReviewResult } from '@/types/drill';

// B1: a blind review started from the report must keep the section's clock.
// The stored close-out analysis knows the pace; the deferred session used to
// hardcode an unlimited timer, so the recomputed analysis said "sat untimed".

const rpcCalls = vi.hoisted(() => [] as Array<{ fn: string; args: Record<string, unknown> }>);

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
      rpcCalls.push({ fn, args });
      return { data: { status: 'saved', br_score: 0, br_total: 0, br_results: [] }, error: null };
    }),
  },
}));

const UNTIMED_LINE = 'this section was sat untimed';

function questions(count: number): SectionQuestionStat[] {
  return Array.from({ length: count }, (_, i) => ({
    qid: `q${i + 1}`,
    qnum: i + 1,
    qtype: 'Flaw',
    difficulty: 3,
    initialAnswer: 'A',
    correctAnswer: i % 3 === 0 ? 'B' : 'A',
    initialCorrect: i % 3 !== 0,
    timeMs: 80_000,
    flagged: false,
    switchCount: 0,
  }));
}

function row(count: number, paceMsPerQuestion: number | null): SectionHistoryRow {
  return {
    id: 'hist-1',
    pt: 152,
    section: 2,
    completedAt: '2026-11-29T15:00:00Z',
    questions: questions(count),
    analysis: { totals: { paceMsPerQuestion } } as unknown as SectionAnalysis,
  } as unknown as SectionHistoryRow;
}

function touchFirst(): BlindReviewResult[] {
  return [
    {
      qid: 'q1',
      preAnswer: 'A',
      preCorrect: false,
      brAnswer: 'B',
      brRationale: '',
      brTimeMs: 30_000,
      brTouched: true,
      brChanged: true,
      correct: true,
    },
  ];
}

async function reviewFromReport(r: SectionHistoryRow): Promise<SectionAnalysis> {
  const session = buildDeferredBrSession({
    pt: r.pt,
    section: r.section,
    questionQids: r.questions.map((q) => q.qid),
    row: r,
  });
  // Exactly what SectionReportPage.submitBlindReview sends.
  await saveSectionBlindReview('hist-1', touchFirst(), {
    savedQuestions: r.questions,
    session,
    paceMsPerQuestion: storedPaceMsPerQuestion(r),
  });
  return rpcCalls[rpcCalls.length - 1].args.p_analysis as SectionAnalysis;
}

describe('blind review started from the report keeps the section clock (B1)', () => {
  beforeEach(() => {
    rpcCalls.length = 0;
  });

  it('a 35-minute section of 25 questions is judged at 84 seconds a question', async () => {
    const analysis = await reviewFromReport(row(25, (35 * 60_000) / 25));
    expect(analysis.totals.paceMsPerQuestion).toBe(84_000);
    expect(analysis.notRun.join(' ')).not.toContain(UNTIMED_LINE);
  });

  it('an accommodated budget scales the pace', async () => {
    // Time and a half: 52.5 minutes on 25 questions.
    const analysis = await reviewFromReport(row(25, (52.5 * 60_000) / 25));
    expect(analysis.totals.paceMsPerQuestion).toBe(126_000);
    expect(analysis.notRun.join(' ')).not.toContain(UNTIMED_LINE);
  });

  it('a truly untimed section still says untimed', async () => {
    const analysis = await reviewFromReport(row(25, null));
    expect(analysis.totals.paceMsPerQuestion).toBeNull();
    expect(analysis.notRun.join(' ')).toContain(UNTIMED_LINE);
  });

  it('the deferred session carries the clock, so the session alone gives the right pace', async () => {
    const r = row(25, 84_000);
    const session = buildDeferredBrSession({
      pt: r.pt,
      section: r.section,
      questionQids: r.questions.map((q) => q.qid),
      row: r,
    });
    expect(session.fullSectionConfig?.timer).toMatchObject({ mode: 'custom', customMinutes: 35 });

    await saveSectionBlindReview('hist-1', touchFirst(), { savedQuestions: r.questions, session });
    const analysis = rpcCalls[0].args.p_analysis as SectionAnalysis;
    expect(analysis.totals.paceMsPerQuestion).toBe(84_000);
  });

  it('a sealed section with no row stays unlimited and exposes no first answers', () => {
    const session = buildDeferredBrSession({ pt: 152, section: 2, questionQids: ['q1', 'q2'] });
    expect(session.fullSectionConfig?.timer).toMatchObject({ mode: 'unlimited' });
    expect(session.attempts.size).toBe(0);
  });

  it('a row with no stored analysis reads as untimed rather than guessing', () => {
    const r = { ...row(25, null), analysis: null } as SectionHistoryRow;
    expect(storedPaceMsPerQuestion(r)).toBeNull();
  });
});
