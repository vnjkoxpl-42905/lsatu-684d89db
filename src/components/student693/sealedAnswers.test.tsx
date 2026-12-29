import type { ReactNode } from 'react';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The redesigned screens that show LR results, each rendered with its real
 * loaders over one fake database. The account sat two timed LR sections: an
 * assigned one still waiting for blind review, and one section of a practice
 * test that is not finished. No screen may show either until it is released,
 * and each must show it afterwards, so a screen that never loads cannot pass.
 */
type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]> }));
const ME = vi.hoisted(() => '11111111-1111-4111-8111-111111111111');
const bankQuestion = vi.hoisted(() => (qid: string) => {
  const [, pt, section, qnum] = /^PT(\d+)-S(\d+)-Q(\d+)$/.exec(qid) ?? [];
  return pt ? { qid, pt: Number(pt), section: Number(section), qnum: Number(qnum), qtype: 'Flaw', difficulty: 3, correctAnswer: 'D', reasoningType: [], questionFeatures: [], stimulus: '', questionStem: '', answerChoices: {} } : null;
});

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: async () => ({ data: null, error: null }),
    auth: { getUser: async () => ({ data: { user: { id: ME } }, error: null }) },
    from: (table: string) => {
      const tests: Array<(row: Row) => boolean> = [];
      let bounds: [number, number] = [0, 9999];
      const rows = () => (db.tables[table] ?? []).filter((row) => tests.every((test) => test(row))).slice(bounds[0], bounds[1] + 1);
      const chain: Record<string, unknown> = {};
      const pass = () => chain;
      Object.assign(chain, {
        select: pass, or: pass, order: pass, contains: pass, limit: pass, gte: pass, lte: pass,
        not: (col: string, op: string, value: unknown) => { if (op === 'is' && value === null) tests.push((row) => row[col] != null); return chain; },
        is: (col: string, value: unknown) => { tests.push((row) => (row[col] ?? null) === value); return chain; },
        neq: (col: string, value: unknown) => { tests.push((row) => row[col] !== value); return chain; },
        eq: (col: string, value: unknown) => { tests.push((row) => row[col] === value); return chain; },
        in: (col: string, values: unknown[]) => { tests.push((row) => values.includes(row[col])); return chain; },
        range: (from: number, to: number) => { bounds = [from, to]; return chain; },
        maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
        then: (done: (value: unknown) => unknown) => Promise.resolve({ data: rows(), error: null, count: rows().length }).then(done),
      });
      return chain;
    },
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: ME }, authReady: true }) }));
vi.mock('@/hooks/useUserPermissions', () => ({ useUserPermissions: () => ({ loading: false, resolved: true, resolvedFor: ME, is_admin: false, has_analytics_access: true }) }));
vi.mock('@/hooks/useClassId', () => ({ useClassId: () => ({ classId: ME, loading: false, error: null }) }));
vi.mock('@/hooks/useLastActivity', () => ({ useLastActivity: () => ({ data: null }) }));
vi.mock('@/lib/studentScopedWork', () => ({ assertActiveStudentScope: async () => undefined }));
vi.mock('@/contexts/QuestionBankContext', () => ({ useQuestionBank: () => ({ isLoading: false }) }));
vi.mock('@/lib/questionLoader', async (original) => ({
  ...(await original<typeof import('@/lib/questionLoader')>()),
  questionBank: {
    isReady: () => true,
    getAllQuestions: () => [150, 155].flatMap((pt) => Array.from({ length: 12 }, (_, i) => bankQuestion(`PT${pt}-S1-Q${i + 1}`))),
    getQuestion: bankQuestion,
  },
}));
vi.mock('@/components/analytics/ImportedMetricsPanel', () => ({ default: () => null }));
vi.mock('./Meridian', () => ({ Meridian: () => null }));
vi.mock('@/pages/teacher/students/AnalyticsInsights', () => ({ default: () => null }));

import PracticeInsightStage from '@/components/mainhub/PracticeInsightStage';
import AnalyticsStage from '@/components/mainhub/AnalyticsStage';
import { usePracticeRating } from '@/hooks/usePracticeRating';
import { scoreSmartAnswer } from '@/components/drill/SmartDrillProgress';
import { HomeRatingCard } from '@/components/classroom/home/HomeRatingCard';
import { SectionReport } from '@/components/section-report/SectionReport';
import { useTagStats } from '@/hooks/useTagStats';
import { StudentAnalyticsView } from '@/pages/teacher/students/DossierAnalytics';
import { CustomDrill } from './CustomDrill';
import { StudentDesign, TeacherDesign } from './StudentDesign';

const AT = '2026-12-20T10:00:00Z';
const COUNT = 12;
const qid = (pt: number, index: number) => `PT${pt}-S1-Q${index + 1}`;

/** One finished LR section as the database saves it: answers, detail and journal rows at once. */
function sitSection(id: string, pt: number, extra: Row) {
  for (let i = 0; i < COUNT; i++) {
    db.tables.attempts.push({
      id: `${id}-${i}`, user_id: ME, class_id: ME, qid: qid(pt, i), pt, section: 1, qnum: i + 1, qtype: 'Flaw', level: 3, mode: 'full-section',
      selected_answer: 'B', correct: i % 2 === 0, time_ms: 60_000, timestamp_iso: AT, br_answer: null, br_outcome: null, timed_pt_run_id: null,
    });
  }
  db.tables.section_history.push({
    id, user_id: ME, class_id: ME, pt, section: 1, mode: 'full-section', completed_at: AT, created_at: AT, practice_test_run_id: null, practice_test_leg: null,
    release_requires_br: false, client_sitting_id: null, assignment_id: null, initial_score: 6, initial_total: COUNT, initial_percent: 50,
    total_time_ms: 720_000, avg_time_ms: 60_000, unanswered_count: 0, analysis_json: null, by_qtype_json: {}, by_difficulty_json: {},
    questions_json: Array.from({ length: COUNT }, (_, i) => ({
      qid: qid(pt, i), qnum: i + 1, qtype: 'Flaw', difficulty: 3, initialAnswer: 'B', initialCorrect: i % 2 === 0, correctAnswer: i % 2 === 0 ? 'B' : 'D', timeMs: 60_000, flagged: false,
    })), ...extra,
  });
}

type Seal = { name: string; seal: () => void; release: () => void };
const SEALS: Seal[] = [
  {
    name: 'a section waiting for blind review',
    seal: () => sitSection('assigned', 150, { release_requires_br: true, assignment_id: 'homework' }),
    release: () => { db.tables.section_review_records.push({ history_id: 'assigned', br_completed_at: AT, br_results: [], br_score: 6, br_total: COUNT, br_percent: 50, br_delta: 0, br_analysis_json: null, predicted_score: null }); },
  },
  {
    name: 'a section of an unfinished practice test',
    seal: () => {
      sitSection('leg', 155, { practice_test_run_id: 'run', practice_test_leg: 0 });
      db.tables.practice_test_runs.push({ id: 'run', user_id: ME, pt: 155, status: 'in-progress', completed_at: null, raw_correct: null, raw_total: null, scaled_score: null,
        legs: [{ kind: 'lr', section: 1, startedAt: '2026-12-20T09:20:00Z', completedAt: AT }] });
    },
    release: () => { Object.assign(db.tables.practice_test_runs[0], { status: 'complete', completed_at: AT }); },
  },
];

const wrap = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <StudentDesign.Provider value><MemoryRouter>{children}</MemoryRouter></StudentDesign.Provider>
  </QueryClientProvider>
);
const show = (screenUnderTest: ReactNode) => render(<>{screenUnderTest}</>, { wrapper: wrap });
const drill = (area: 'LR' | 'RC') => (
  <CustomDrill area={area} count={5} changeCount={() => {}} levels={[]} changeLevels={() => {}} description="All types"
    onFilters={() => {}} onPick={() => {}} onPreview={() => {}} disabled={false} />
);

beforeEach(() => {
  for (const area of ['LR', 'RC']) localStorage.removeItem(`lsatu.smart-score.v2.${area}.${ME}`);
  db.tables = { attempts: [], section_history: [], section_review_records: [], practice_test_runs: [], rc_attempts: [], rc_drill_sessions: [], bootcamp_kv: [], profiles: [], daily_stats: [] };
});

describe.each(SEALS)('redesigned screens and $name', ({ seal, release }) => {
  beforeEach(seal);

  it('Practice insights shows no accuracy, priority or volume from it, then shows them once released', async () => {
    const insights = <PracticeInsightStage onOpenAnalytics={() => {}} onOpenLauncher={() => {}} canOpenAnalytics canOpenJournal />;
    const view = show(insights);
    expect(await screen.findByText('No streak yet')).toBeInTheDocument();
    expect(screen.queryByText('Accuracy trend')).not.toBeInTheDocument();
    expect(screen.queryByText('Top priority')).not.toBeInTheDocument();
    expect(screen.queryByText('50%')).not.toBeInTheDocument();
    view.unmount();
    release();
    show(insights);
    expect(await screen.findByText('50%')).toBeInTheDocument();
  });

  it('Practice analytics stays empty, then fills once released', async () => {
    const view = show(<AnalyticsStage tab="overview" onTabChange={() => {}} />);
    await waitFor(() => expect(screen.queryByText('Loading analytics')).not.toBeInTheDocument());
    expect(screen.queryByText('Could not load your analytics.')).not.toBeInTheDocument();
    expect(screen.queryByText('50%')).not.toBeInTheDocument();
    view.unmount();
    release();
    show(<AnalyticsStage tab="overview" onTabChange={() => {}} />);
    expect((await screen.findAllByText('50%')).length).toBeGreaterThan(0);
  });

  it('keeps the underlying LR and overall ratings sealed until release', async () => {
    const sealed = renderHook(() => usePracticeRating(), { wrapper: wrap });
    await waitFor(() => expect(sealed.result.current.profile?.overall.count).toBe(0));
    expect(sealed.result.current.profile?.LR.count).toBe(0);
    expect(sealed.result.current.error).toBeFalsy();
    sealed.unmount();
    release();
    const open = renderHook(() => usePracticeRating(), { wrapper: wrap });
    await waitFor(() => expect(open.result.current.profile?.overall.count).toBe(COUNT));
    expect(open.result.current.profile?.LR.count).toBe(COUNT);
    expect(open.result.current.profile?.RC.count).toBe(0);
  });

  it('keeps Home and both Practice Orbs on the Smart Drill score before and after section release', async () => {
    const orbs = <><HomeRatingCard overall onOpen={() => {}} />{drill('LR')}{drill('RC')}</>;
    const view = show(orbs);
    // Home shows both sections. Each builder shows its own.
    expect(screen.getAllByRole('img', { name: 'LR Smart score: 50 out of 100' })).toHaveLength(2);
    act(() => scoreSmartAnswer(ME, 'LR', 'lr:smart-control', true));
    await waitFor(() => expect(screen.getAllByRole('img', { name: 'LR Smart score: 60 out of 100' })).toHaveLength(2));
    expect(screen.getAllByRole('img', { name: 'RC Smart score: 50 out of 100' })).toHaveLength(2);
    view.unmount();
    release();
    show(orbs);
    expect(screen.getAllByRole('img', { name: 'LR Smart score: 60 out of 100' })).toHaveLength(2);
    expect(screen.queryByText(/Pending|more questions|Reasoning rating/)).toBeNull();
  });

  it('the tag numbers beside a reviewed drill leave it out, then include it once released', async () => {
    const sealed = renderHook(() => useTagStats(true), { wrapper: wrap });
    // The type is listed as soon as the read lands, with nothing counted.
    await waitFor(() => expect(sealed.result.current.get('Flaw')).toBeDefined());
    expect(sealed.result.current.get('Flaw')).toMatchObject({ attempted: 0, accuracy: null });
    sealed.unmount();
    release();
    const open = renderHook(() => useTagStats(true), { wrapper: wrap });
    await waitFor(() => expect(open.result.current.get('Flaw')).toMatchObject({ attempted: COUNT, correct: COUNT / 2 }));
  });

  it('the teacher and student Analytics page lists none of its questions, then lists them once released', async () => {
    const page = <TeacherDesign.Provider value><StudentAnalyticsView studentId={ME} studentName="Alex" runHref={(id) => id} /></TeacherDesign.Provider>;
    const openQuestions = async () => fireEvent.click(await screen.findByRole('button', { name: 'Questions & explanations' }));
    const view = show(page);
    await openQuestions();
    expect(screen.getByRole('button', { name: 'Questions & explanations' })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByText(/^PT15[05]\.S1\.Q\d+$/)).not.toBeInTheDocument();
    view.unmount();
    release();
    show(page);
    await openQuestions();
    expect((await screen.findAllByText(/^PT15[05]\.S1\.Q\d+$/)).length).toBeGreaterThan(0);
  });

  it('the section report shows no score or answers, then opens once released', async () => {
    const report = <SectionReport historyId={db.tables.section_history[0].id as string} onBack={() => {}} />;
    const view = show(report);
    expect(await screen.findByRole('heading', { name: 'Section complete' })).toBeInTheDocument();
    expect(screen.queryByText(/50%|6\s*(\/|of)\s*12/)).not.toBeInTheDocument();
    expect(screen.queryByText('Question review')).not.toBeInTheDocument();
    view.unmount();
    release();
    show(report);
    expect(await screen.findByText('Question review')).toBeInTheDocument();
  });
});
