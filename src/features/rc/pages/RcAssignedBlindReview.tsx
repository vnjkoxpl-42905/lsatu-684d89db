import * as React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { RcTimedReader } from '@/components/timed/RcTimedReader';
import type { TimedChildAnswer } from '@/lib/timedChildController';
import type { TimedLetter } from '@/lib/timedWorkClient';
import type { HighlightMode } from '@/lib/highlightUtils';
import { getSession } from '../api/rcProgress';
import {
  loadAssignedRcSeal,
  saveAssignedRcReview,
  type AssignedRcReviewAnswer,
} from '../api/rcAssignedReview';
import { loadPassages } from '../lib/rcBank';
import { buildItems, type RcSessionItem } from '../lib/rcSession';
import type { RcHighlight, RcHighlightColor } from '../lib/rcTypes';

/**
 * Blind review for an assigned RC section (plan B7).
 *
 * The section is sealed until this is finished, so nothing here shows
 * correctness: the reader is the same one the timed section uses, with
 * `revealed` fixed false. The student answers each question again, untimed.
 * Progress saves in the background, one save at a time, each sending the
 * latest answers, so a click is never lost to a save in flight. Finishing
 * saves the review as complete and opens the results.
 */

type ReviewAnswer = TimedChildAnswer;
const blank = (): ReviewAnswer => ({ selected: null, timeMs: 0, flagged: false, switchCount: 0, eliminations: [] });

export function reviewPayload(items: RcSessionItem[], answers: Record<number, ReviewAnswer>): AssignedRcReviewAnswer[] {
  return items.flatMap(item => {
    const answer = answers[item.question.questionId];
    return answer?.selected ? [{ questionId: item.question.questionId, letter: answer.selected, timeMs: answer.timeMs }] : [];
  });
}

export default function RcAssignedBlindReview() {
  const { sessionId = '' } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = React.useState<RcSessionItem[]>([]);
  const [sittingId, setSittingId] = React.useState<string | null>(null);
  const [answers, setAnswers] = React.useState<Record<number, ReviewAnswer>>({});
  const answersRef = React.useRef(answers);
  const [index, setIndex] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [confirming, setConfirming] = React.useState(false);
  const [finishing, setFinishing] = React.useState(false);
  const [marks, setMarks] = React.useState<Record<number, RcHighlight[]>>({});
  const [scrollTops, setScrollTops] = React.useState<Record<number, number>>({});
  const [marker, setMarker] = React.useState<HighlightMode>('none');
  const [color, setColor] = React.useState<RcHighlightColor>('yellow');
  const questionStart = React.useRef(performance.now());
  const saveChain = React.useRef<Promise<void>>(Promise.resolve());

  React.useEffect(() => {
    if (!user?.id || !sessionId) return;
    let cancelled = false;
    (async () => {
      try {
        const session = await getSession(sessionId, user.id);
        if (!session || session.userId !== user.id) throw new Error('That section could not be found for this account.');
        const sitting = session.config.timedSectionSittingId;
        if (!sitting || session.status !== 'completed') throw new Error('Blind review opens once the assigned section is finished.');
        const seal = await loadAssignedRcSeal(sitting);
        if (!seal.assigned) throw new Error('Blind review here is for assigned sections.');
        if (seal.review?.completedAt) { navigate(`/rc/results/${encodeURIComponent(sessionId)}`, { replace: true }); return; }
        const built = buildItems(await loadPassages(session.passageIds));
        const restored: Record<number, ReviewAnswer> = {};
        for (const saved of seal.review?.answers ?? []) restored[saved.questionId] = { ...blank(), selected: saved.letter, timeMs: saved.timeMs ?? 0 };
        if (cancelled) return;
        answersRef.current = restored;
        setAnswers(restored); setItems(built); setSittingId(sitting);
        questionStart.current = performance.now();
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Something went wrong.');
      }
    })();
    return () => { cancelled = true; };
  }, [sessionId, user?.id, navigate]);

  const item = items[index];
  const current = item ? answersRef.current[item.question.questionId] ?? blank() : blank();

  const update = (change: (answer: ReviewAnswer) => ReviewAnswer) => {
    if (!item || finishing) return;
    const qid = item.question.questionId;
    const next = { ...answersRef.current, [qid]: change(answersRef.current[qid] ?? blank()) };
    answersRef.current = next; setAnswers(next);
  };

  /** Adds the time spent on the current question, then queues a save of the latest answers. */
  const accrueAndSave = () => {
    if (item) {
      const elapsed = Math.max(0, performance.now() - questionStart.current);
      update(answer => ({ ...answer, timeMs: answer.timeMs + elapsed }));
    }
    questionStart.current = performance.now();
    if (!sittingId) return;
    saveChain.current = saveChain.current.then(async () => {
      try { await saveAssignedRcReview(sittingId, reviewPayload(items, answersRef.current), false); setSaveError(null); }
      catch (err) { setSaveError(err instanceof Error ? err.message : "Your blind review didn't save. Try again."); }
    });
  };

  const go = (next: number) => { if (next < 0 || next >= items.length || next === index) return; accrueAndSave(); setIndex(next); };

  const finish = async () => {
    if (!sittingId || finishing) return;
    accrueAndSave();
    setFinishing(true); setSaveError(null);
    try {
      await saveChain.current;
      await saveAssignedRcReview(sittingId, reviewPayload(items, answersRef.current), true);
      navigate(`/rc/results/${encodeURIComponent(sessionId)}`, { replace: true });
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Your blind review didn't save. Try again.");
      setFinishing(false);
    }
  };

  if (error) return <main className="mx-auto max-w-2xl space-y-4 p-8 text-center">
    <h1 className="text-xl font-semibold">Blind review</h1>
    <p role="alert">{error}</p>
    <Button variant="outline" onClick={() => navigate('/classroom')}>Back to Classroom</Button>
  </main>;
  if (!item) return <main className="p-8 text-center text-muted-foreground">Loading your section…</main>;

  const answered = items.filter(value => answersRef.current[value.question.questionId]?.selected).length;
  const passageId = item.passage.passageId;

  return <div className="light flex min-h-screen flex-col bg-white text-slate-900">
    <header className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
      <strong>Blind review</strong>
      <span className="text-sm text-muted-foreground">Untimed. Answer each question again. Your score opens when you finish.</span>
      <label className="ml-auto text-sm">Marker{' '}
        <select aria-label="Marker" value={marker} onChange={event => setMarker(event.target.value as HighlightMode)}>
          <option value="none">Select</option><option value="yellow">Yellow</option><option value="pink">Pink</option>
          <option value="orange">Orange</option><option value="underline">Underline</option><option value="erase">Erase</option>
        </select>
      </label>
    </header>
    <RcTimedReader item={item} answer={current} blocked={finishing} fontScale={1} find="" marker={marker} color={color} onColorChange={setColor}
      passageOnly={false} marks={marks[passageId] ?? []} onMarksChange={next => setMarks(previous => ({ ...previous, [passageId]: next }))}
      scrollTop={scrollTops[passageId] ?? 0} onScrollTop={top => setScrollTops(previous => ({ ...previous, [passageId]: top }))}
      onSelect={(letter: TimedLetter) => update(answer => ({ ...answer, selected: letter, switchCount: answer.selected && answer.selected !== letter ? answer.switchCount + 1 : answer.switchCount }))}
      onToggleElimination={(letter: TimedLetter) => update(answer => ({ ...answer, eliminations: answer.eliminations.includes(letter) ? answer.eliminations.filter(value => value !== letter) : [...answer.eliminations, letter] }))}
      onToggleFlag={() => update(answer => ({ ...answer, flagged: !answer.flagged }))} />
    {saveError && <div role="alert" className="flex flex-wrap items-center gap-3 border-t bg-amber-50 px-4 py-2 text-sm">
      <span>{saveError}</span>
      {!finishing && <Button size="sm" variant="outline" onClick={() => accrueAndSave()}>Try saving again</Button>}
    </div>}
    {confirming && <div role="dialog" aria-label="Finish blind review" className="flex flex-wrap items-center gap-3 border-t px-4 py-3">
      <p>{answered} of {items.length} answered. Finish blind review?</p>
      <Button disabled={finishing} onClick={() => void finish()}>{finishing ? 'Saving…' : 'Finish'}</Button>
      <Button variant="outline" disabled={finishing} onClick={() => setConfirming(false)}>Keep reviewing</Button>
    </div>}
    <footer className="flex flex-wrap gap-2 border-t p-3">
      <Button variant="outline" disabled={index === 0 || finishing} onClick={() => go(index - 1)}>Previous</Button>
      <nav aria-label="Review questions" className="flex flex-1 flex-wrap gap-1">
        {items.map((value, position) => <button key={value.question.questionId} type="button" disabled={finishing}
          aria-current={position === index ? 'step' : undefined} onClick={() => go(position)}
          className="rounded border px-2 py-1 aria-[current=step]:border-slate-900">
          {value.number}{answers[value.question.questionId]?.selected ? ' •' : ''}
        </button>)}
      </nav>
      <Button variant="outline" disabled={index === items.length - 1 || finishing} onClick={() => go(index + 1)}>Next</Button>
      <Button disabled={finishing} onClick={() => setConfirming(true)}>Finish blind review</Button>
    </footer>
  </div>;
}
