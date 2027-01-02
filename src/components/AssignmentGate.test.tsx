import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { DrillAssignmentGate, assignedQuestionScope } from './AssignmentGate';
import { launchDrill } from '@/lib/drillLaunch';
import { rcGuidedConfig, rcGuidedDrill, rcGuidedPassageIds } from '@/lib/rcGuidedDrills';

const state = vi.hoisted(() => ({
  runStatus: 'in-progress', sessionStatus: 'in_progress', sessionOwner: 'student-1',
  sessionRun: 'run-1', sessionLeg: 0,
  classroom: true, guidedRun: null as unknown,
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'student-1' }, authReady: true }),
}));
vi.mock('@/hooks/useUserPermissions', () => ({
  useUserPermissions: () => ({ loading: false, is_admin: false, has_drill_access: false, has_classroom_access: state.classroom }),
}));
vi.mock('@/components/ProtectedRoute', () => ({
  default: () => <div>Access locked</div>,
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      const filters: Record<string, unknown> = {};
      const query = {
        select: () => query,
        eq: (key: string, value: unknown) => { filters[key] = value; return query; },
        neq: () => query,
        limit: async () => ({ data: [{ id: 'assignment-1' }], error: null }),
        maybeSingle: async () => {
          if (table === 'practice_test_runs') return {
            data: filters.id === 'run-1' && filters.user_id === 'student-1'
              ? { pt: 140, status: state.runStatus, current_leg: 0,
                  legs: [{ kind: 'rc', startedAt: '2026-09-28', passageIds: [51, 52] }] }
              : null,
            error: null,
          };
          if (table === 'rc_drill_sessions' && filters.id !== 'guided-run') return {
            data: filters.id === 'session-1' && filters.user_id === state.sessionOwner &&
              filters.practice_test_run_id === state.sessionRun && filters.practice_test_leg === state.sessionLeg
              ? { user_id: state.sessionOwner, practice_test_run_id: state.sessionRun,
                  practice_test_leg: state.sessionLeg, status: state.sessionStatus, passage_ids: [51, 52] }
              : null,
            error: null,
          };
          if (table === 'rc_drill_sessions' && filters.id === 'guided-run') return {
            data: filters.user_id === state.sessionOwner ? state.guidedRun : null, error: null,
          };
          if (table === 'guided_drill_assignments') return {
            data: filters.id === 'guided-1' && filters.student_id === 'student-1'
              ? { id: 'guided-1', guided_drill_id: 'drill-1', guided_drill: { slug: 'w1-04-framework-sampler' } } : null,
            error: null,
          };
          if (table === 'guided_drills') return { data: { id: 'drill-1', slug: 'w1-04-framework-sampler', bank_filter: {} }, error: null };
          if (table === 'homework_assignments') return {
            data: filters.id === 'homework-1' && filters.student_id === 'student-1'
              ? { question_qids: ['PT140-S2-Q1', 'PT140-S2-Q2'] } : null,
            error: null,
          };
          return { data: null, error: null };
        },
      };
      return query;
    },
  },
}));

function renderRoute(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}>
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/rc/drill" element={<DrillAssignmentGate><div>RC player opened</div></DrillAssignmentGate>} />
        <Route path="/drill" element={<DrillAssignmentGate><div>Assigned drill opened</div></DrillAssignmentGate>} />
      </Routes>
    </MemoryRouter>
  </QueryClientProvider>);
}

describe('assigned-only PrepTest RC route', () => {
  beforeEach(() => {
    state.runStatus = 'in-progress';
    state.sessionStatus = 'in_progress';
    state.sessionOwner = 'student-1';
    state.sessionRun = 'run-1';
    state.sessionLeg = 0;
    state.classroom = true;
  });

  it('resumes only its own active session', async () => {
    renderRoute('/rc/drill?sessionId=session-1&ptRun=run-1&ptLeg=0');
    expect(await screen.findByText('RC player opened')).toBeTruthy();
  });

  it('locks a completed run and a mismatched leg', async () => {
    state.runStatus = 'complete';
    renderRoute('/rc/drill?sessionId=session-1&ptRun=run-1&ptLeg=0');
    expect(await screen.findByText('Access locked')).toBeTruthy();
  });

  it('locks a session owned by another account', async () => {
    state.sessionOwner = 'other-student';
    renderRoute('/rc/drill?sessionId=session-1&ptRun=run-1&ptLeg=0');
    expect(await screen.findByText('Access locked')).toBeTruthy();
  });

  it('locks a mismatched leg', async () => {
    renderRoute('/rc/drill?sessionId=session-1&ptRun=run-1&ptLeg=1');
    expect(await screen.findByText('Access locked')).toBeTruthy();
  });
});

describe('an assigned guided drill that asks RC', () => {
  const drill = rcGuidedDrill('w1-04-framework-sampler')!;
  beforeEach(() => {
    state.classroom = true;
    state.sessionOwner = 'student-1';
    state.guidedRun = { passage_ids: rcGuidedPassageIds(drill), config: rcGuidedConfig(drill, 'guided-1') };
  });
  it.each(['', '&returnTo=%2Fguided%2Fguided-1', '&review=1&q=6479'])('opens the student own run without Drill access%s', async (rest) => {
    renderRoute('/rc/drill?sessionId=guided-run' + rest);
    expect(await screen.findByText('RC player opened')).toBeTruthy();
  });
  it('stays locked for another student run, an ordinary run, and no run at all', async () => {
    state.sessionOwner = 'other-student';
    const first = renderRoute('/rc/drill?sessionId=guided-run');
    expect(await screen.findByText('Access locked')).toBeTruthy();
    first.unmount();
    state.sessionOwner = 'student-1';
    state.guidedRun = { passage_ids: [861], config: { reveal: 'per_passage', timing: { mode: 'unlimited' }, source: 'manual' } };
    const second = renderRoute('/rc/drill?sessionId=guided-run');
    expect(await screen.findByText('Access locked')).toBeTruthy();
    second.unmount();
    renderRoute('/rc/drill?passage=861');
    expect(await screen.findByText('Access locked')).toBeTruthy();
  });
  it('does not let the assignment open Logical Reasoning questions', async () => {
    renderRoute(`/drill?${launchDrill({ kind: 'questions', qids: ['PT140-S2-Q1'], carry: { mode: 'adaptive', sealed: false, isGuidedDrill: true, guidedAssignmentId: 'guided-1' } })}`);
    expect(await screen.findByText('Access locked')).toBeTruthy();
  });
});

describe('Tier 2 assigned drill scope', () => {
  beforeEach(() => { state.classroom = true; });
  it('opens its canonical homework runner without general Drill access', async () => {
    renderRoute(`/drill?${launchDrill({ kind: 'assignment', assignmentId: 'homework-1' })}`);
    expect(await screen.findByText('Assigned drill opened')).toBeTruthy();
  });
  it('does not open a different student assignment or free-standing bank drill', async () => {
    renderRoute(`/drill?${launchDrill({ kind: 'assignment', assignmentId: 'other-homework' })}`);
    expect(await screen.findByText('Access locked')).toBeTruthy();
  });
  it('Tier 3 cannot use an old assignment to bypass Classroom being off', async () => {
    state.classroom = false;
    renderRoute(`/drill?${launchDrill({ kind: 'assignment', assignmentId: 'homework-1' })}`);
    expect(await screen.findByText('Access locked')).toBeTruthy();
  });
  it('an assignment ID cannot authorize unrelated carried question IDs', () => {
    expect(assignedQuestionScope({ kind: 'questions', qids: ['assigned'] }, ['assigned', 'assigned-2'])).toBe(true);
    expect(assignedQuestionScope({ kind: 'questions', qids: ['assigned', 'unassigned'] }, ['assigned'])).toBe(false);
    expect(assignedQuestionScope({ kind: 'questions', qids: [] }, ['assigned'])).toBe(false);
  });
});
