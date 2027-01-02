import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ assignment: vi.fn(), drill: vi.fn(), start: vi.fn(), bankLoading: true }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/lib/guidedDrills', async (original) => ({ ...await original<object>(), getAssignment: m.assignment, getGuidedDrillBySlug: m.drill }));
vi.mock('@/contexts/QuestionBankContext', () => ({ useQuestionBank: () => ({ isLoading: m.bankLoading }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'student' } }) }));
vi.mock('@/hooks/useStudentWorkState', () => ({ useLoadedStudentWorkAcknowledgment: () => undefined }));
vi.mock('@/lib/guidedDrillSession', async (original) => ({ ...await original<object>(), loadGuidedDrillSession: async () => null, loadCompletedGuidedDrillSession: async () => null }));
vi.mock('@/lib/drillRunLedger', () => ({ listStandaloneDrillRuns: async () => [] }));
vi.mock('@/features/rc/components/RcGuidedDrillStart', () => ({
  RcGuidedDrillStart: (props: { src: string; returnTo: string; assignment: { id: string } | null }) => {
    m.start(props);
    return <p>RC start {props.src} {props.returnTo} {props.assignment?.id ?? 'no assignment'}</p>;
  },
}));
import GuidedDrillStart from './GuidedDrillStart';

const SLUG = 'w1-04-framework-sampler';
const row = { id: 'drill-1', slug: SLUG, title: 'Framework Sampler', bank_filter: {}, is_published: false };
const open = (path: string) => render(<MemoryRouter initialEntries={[path]}><Routes>
  <Route path="/guided/:assignmentId" element={<GuidedDrillStart />} />
  <Route path="/guided-drills/:slug" element={<GuidedDrillStart />} />
  <Route path="/drill" element={<p>Logical Reasoning drill</p>} />
</Routes></MemoryRouter>);

beforeEach(() => { vi.clearAllMocks(); });

describe('the guided drill page for an RC drill', () => {
  it('opens the RC start page for an assignment without waiting for the LR bank', async () => {
    m.assignment.mockResolvedValue({ id: 'ga-1', student_id: 'student', status: 'assigned', guided_drill: row });
    open('/guided/ga-1');
    expect(await screen.findByText(/RC start \/guided-drill-html\/04_framework_sampler_drill\.html \/guided\/ga-1.* ga-1$/)).toBeInTheDocument();
  });

  it('opens for a teacher who can read the unpublished row', async () => {
    m.drill.mockResolvedValue(row);
    open(`/guided-drills/${SLUG}`);
    expect(await screen.findByText(/no assignment$/)).toBeInTheDocument();
  });

  it('stays closed for a student while the row is unpublished, with no bundled copy to fall back to', async () => {
    m.drill.mockResolvedValue(null);
    open(`/guided-drills/${SLUG}`);
    expect(await screen.findByText('Guided drill not found.')).toBeInTheDocument();
    m.assignment.mockResolvedValue({ id: 'ga-1', student_id: 'student', status: 'assigned', guided_drill: null });
    open('/guided/ga-1');
    await waitFor(() => expect(screen.getAllByText('Guided drill not found.')).toHaveLength(2));
    expect(m.start).not.toHaveBeenCalled();
    expect(screen.queryByText('Logical Reasoning drill')).toBeNull();
  });
});
