import { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Link, Navigate, Route, Routes, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { QuestionBankProvider } from '@/contexts/QuestionBankContext';
import { useTheme } from '@/contexts/ThemeContext';
import { ThemeToggle } from '@/components/ThemeToggle';
import AcademyMainhub from '@/pages/AcademyMainhub';
import { StudentDestination } from '@/pages/StudentDestination';
import { authUrlWithReturnTo } from '@/lib/authRedirect';
import type { LastActivityRow } from '@/lib/lastActivity';
import { computeStudentAnalytics } from '@/lib/mainhubAnalytics';
import { studentAssignmentsQueryKey, studentTAAssignmentsQueryKey } from '@/hooks/useStudentAssignments';
import '@/components/classroom/classroom.css';

const practicePath = '/practice/drills';

function createSampleClient() {
  // This client exists only inside the anonymous dev preview. The signed-in
  // route uses the app's real client, permissions, and navigation.
  const client = new QueryClient();
  client.setQueryData(['user-permissions', undefined], {
    has_drill_access: true,
    has_analytics_access: true,
    has_journal_access: true,
  });
  const qids = ['PT101-S1-Q1', 'PT101-S1-Q2', 'PT101-S1-Q3'];
  const timestamp = new Date().toISOString();
  client.setQueryData<LastActivityRow>(['user_last_activity', null], {
    user_id: 'sample', activity_type: 'drill', activity_id: 'sample-drill',
    updated_at: timestamp,
    state_snapshot: {
      kind: 'drill', mode: 'type-drill', qids, current_index: 1, current_qid: qids[1],
      label: 'Custom drill, PT 101, question 2',
    },
  });
  client.setQueryData(['student-analytics', ''], {
    analytics: computeStudentAnalytics(qids.map((qid, index) => ({
      qid, qtype: 'Strengthen', level: 2, correct: index === 0,
      mode: 'type-drill', time_ms: null, timestamp_iso: timestamp,
    })), () => undefined),
    streak: null,
  });
  client.setQueryData(studentAssignmentsQueryKey(undefined), []);
  client.setQueryData(studentTAAssignmentsQueryKey(undefined), []);
  return client;
}

function GuestPreview({ target }: { target: string }) {
  const [client] = useState(createSampleClient);
  const { theme } = useTheme();
  useEffect(() => {
    const root = document.documentElement;
    const wasDark = root.classList.contains('dark');
    root.classList.toggle('dark', theme === 'dark');
    return () => { root.classList.toggle('dark', wasDark); };
  }, [theme]);
  const signIn = authUrlWithReturnTo(target);
  return (
    <QueryClientProvider client={client}>
      <QuestionBankProvider>
        <div className="classroom-root classroom-root-drill">
          <div className="classroom-mobile-bar">
            <Link to={signIn}>Sign in</Link>
            <span className="classroom-mobile-bar-label">Practice preview</span>
            <ThemeToggle />
          </div>
          <aside className="classroom-sidebar" aria-label="Preview navigation">
            <div className="classroom-sidebar-card">
              <div className="classroom-brand-row">
                <div className="classroom-brand"><i>LS</i><span>LSAT U</span></div>
                <ThemeToggle />
              </div>
              <nav className="classroom-nav-group" aria-label="Practice preview">
                <b>Sample student</b>
                <Link className="classroom-nav classroom-nav-active" to="?section=lr&view=create">Practice</Link>
                <Link className="classroom-nav" to={signIn}>Sign in to your account</Link>
              </nav>
            </div>
          </aside>
          <main className="classroom-stage">
            <div className="classroom-column">
              <Routes>
                <Route element={<StudentDestination destination="practice" />}>
                  <Route index element={<AcademyMainhub drillReturnTo={practicePath} />} />
                </Route>
              </Routes>
            </div>
          </main>
        </div>
      </QuestionBankProvider>
    </QueryClientProvider>
  );
}

export default function DrillSetupPreview() {
  const [params] = useSearchParams();
  const { user } = useAuth();
  const canonical = new URLSearchParams(params);
  if (!canonical.toString()) canonical.set('stage', 'type-drill');
  if (!canonical.has('section')) canonical.set('section', 'lr');
  if (canonical.get('view') === 'home') canonical.set('view', 'create');
  const search = '?' + canonical.toString();
  const target = practicePath + search;
  if (user) return <Navigate to={target} replace />;
  if (canonical.toString() !== params.toString()) return <Navigate to={{ search }} replace />;
  return <GuestPreview target={target} />;
}
