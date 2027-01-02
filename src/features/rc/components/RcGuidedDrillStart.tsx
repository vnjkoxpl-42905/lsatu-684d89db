import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { GuidedDrillLaunchFrame } from '@/components/drill/GuidedDrillLaunchFrame';
import { ArrowLeft } from 'lucide-react';
import '@/components/review/review.css';
import { useAuth } from '@/contexts/AuthContext';
import { markCardRead, markStarted, type GuidedDrillAssignment } from '@/lib/guidedDrills';
import type { RcGuidedDrill } from '@/lib/rcGuidedDrills';
import { completeRcGuidedAssignment, listRcGuidedRuns, openRcGuidedRun } from '../api/rcGuidedRuns';
import type { RcDrillSession } from '../lib/rcTypes';

/**
 * The page before a guided drill that asks Reading Comprehension questions.
 * Start opens the drill's own saved run in the RC player. It has no way to open
 * the Logical Reasoning drill page, so a problem here stops with a message.
 */
export function RcGuidedDrillStart({ drill, assignment, src, returnTo, onReturn }: {
  drill: RcGuidedDrill;
  assignment: Pick<GuidedDrillAssignment, 'id' | 'status'> | null;
  /** The instructions page. */
  src: string;
  /** This page's own address, where leaving the player comes back to. */
  returnTo: string;
  onReturn: () => void;
}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const assignmentId = assignment?.id ?? null;
  const [runs, setRuns] = React.useState<RcDrillSession[] | null>(null);
  const [loadFailed, setLoadFailed] = React.useState(false);
  const [reload, retryLoad] = React.useReducer((n: number) => n + 1, 0);
  const starting = React.useRef(false);
  /** Kept until a start succeeds, so pressing Start again can never make a second run. */
  const newRunId = React.useRef<string | null>(null);

  React.useEffect(() => {
    setRuns(null);
    setLoadFailed(false);
    newRunId.current = null;
    if (!userId) return;
    let cancelled = false;
    listRcGuidedRuns(userId, drill, assignmentId).then((found) => {
      if (cancelled) return;
      setRuns(found);
      const finished = found.find((run) => run.status === 'completed');
      if (finished && assignment?.status !== 'completed') {
        completeRcGuidedAssignment(userId, finished)
          .catch((err) => console.error('[rc:guided-assignment] completion did not save', err));
      }
    }).catch((err) => {
      console.error('[rc:guided-start] runs did not load', err);
      if (!cancelled) setLoadFailed(true);
    });
    return () => { cancelled = true; };
  }, [userId, drill, assignmentId, assignment?.status, reload]);

  const start = async () => {
    if (starting.current || !userId) return;
    starting.current = true;
    try {
      // Opening a finished assignment again must not turn it back into a started one.
      if (assignment && !['started', 'completed'].includes(assignment.status) && !runs?.length) {
        await markCardRead(assignment.id);
        await markStarted(assignment.id);
      }
      newRunId.current ??= crypto.randomUUID();
      const run = await openRcGuidedRun(userId, drill, assignmentId, newRunId.current);
      navigate(`/rc/drill?sessionId=${encodeURIComponent(run.id)}&returnTo=${encodeURIComponent(returnTo)}`);
    } catch (err) {
      console.error('[rc:guided-start] start failed', err);
      toast.error('Your drill did not open. Check your connection, then press Start again.');
    } finally {
      starting.current = false;
    }
  };

  if (loadFailed) {
    return (
      <Page title={drill.title} onReturn={onReturn}>
        <p role="alert">We could not check your saved work for this drill.</p>
        <button type="button" className="review-btn review-cta" onClick={retryLoad}>Try again</button>
      </Page>
    );
  }
  if (!runs) {
    return <div className="min-h-screen bg-background p-8 text-foreground" role="status">Loading your drill…</div>;
  }

  const unfinished = runs.find((run) => run.status === 'in_progress');
  const finished = runs.filter((run) => run.status === 'completed');
  if (finished.length && !unfinished) {
    return (
      <Page title={drill.title} onReturn={onReturn}>
        <p>You finished this drill. Open it to see your answers.</p>
        <ul className="space-y-3">{finished.map((run) => (
          <li key={run.id} className="review-card flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <strong>{new Date(run.completedAt ?? run.startedAt).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}</strong>
            <button type="button" className="review-btn review-btn-quiet" onClick={() => navigate(`/rc/results/${encodeURIComponent(run.id)}?returnTo=${encodeURIComponent(returnTo)}`)}>Results and review</button>
          </li>
        ))}</ul>
        <button type="button" className="review-btn review-cta" onClick={() => void start()}>Do this drill again</button>
      </Page>
    );
  }

  const total = drill.set.length;
  const at = Math.min((unfinished?.config.currentQuestionIndex ?? 0) + 1, total);
  return (
    <div className="relative">
      <GuidedDrillLaunchFrame src={src} title={drill.title} onStart={() => void start()} onReturn={onReturn} />
      {unfinished && (
        // At the bottom, where it covers neither Return nor Start on a phone.
        <div role="status" className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex justify-center px-4 pb-5">
          <span className="rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background shadow-lg">
            Your work is saved. Start opens question {at} of {total}.
          </span>
        </div>
      )}
    </div>
  );
}

function Page({ title, onReturn, children }: { title: string; onReturn: () => void; children: React.ReactNode }) {
  return (
    <div className="review-page review-ground min-h-screen">
      <main className="mx-auto max-w-3xl space-y-5 px-5 py-8">
        <button type="button" onClick={onReturn} className="-ml-2 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold hover:underline">
          <ArrowLeft className="h-4 w-4" aria-hidden />Back
        </button>
        <h1 className="review-serif text-3xl">{title}</h1>
        {children}
      </main>
    </div>
  );
}
