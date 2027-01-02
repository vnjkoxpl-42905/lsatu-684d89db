import * as React from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { safeRcReturnTo } from '../lib/rcReturnTo';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { RcTimedReader } from '@/components/timed/RcTimedReader';
import { readTimedSectionRcMarks } from '@/components/timed/rcTimedReaderStorage';
import type { TimedChildAnswer } from '@/lib/timedChildController';
import type { TimedLetter } from '@/lib/timedWorkClient';
import type { HighlightMode } from '@/lib/highlightUtils';
import { getSession, getSessionReviewActivity } from '../api/rcProgress';
import { NO_MORE_RECOMMENDATIONS, recommend, type BlindReviewRecommendation } from '@/lib/blindReviewRecommendations';
import { cn } from '@/lib/utils';
import {
  loadAssignedRcSeal,
  saveAssignedRcReview,
  saveSelfChosenRcReview,
  RcReviewConflictError,
  type AssignedRcReviewAnswer,
} from '../api/rcAssignedReview';
import { loadPassages } from '../lib/rcBank';
import { assertRcQuestionLimit, buildItems, rcQuestionLimit, type RcSessionItem } from '../lib/rcSession';
import { buildReviewWorkspace, readReviewWorkspace } from '../lib/rcReviewWorkspace';
import type { RcHighlight, RcHighlightColor } from '../lib/rcTypes';

type ReviewAnswer = TimedChildAnswer;
const isAnswerLetter = (value: string | null): value is TimedLetter => !!value && /^[A-E]$/.test(value);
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
  // Remounting re-reads the review, which is how a stale tab catches up.
  const [load, setLoad] = React.useState(0);
  return user?.id ? <RcBlindReviewReader key={user.id + ':' + sessionId + ':' + load} owner={user.id} sessionId={sessionId}
    onReload={() => setLoad(value => value + 1)} /> : null;
}

function RcBlindReviewReader({ owner, sessionId, onReload }: { owner: string; sessionId: string; onReload: () => void }) {
  const [searchParams] = useSearchParams();
  const returnTo = safeRcReturnTo(searchParams.get('returnTo'));
  const reportUrl = `/rc/results/${encodeURIComponent(sessionId)}${returnTo ? '?returnTo=' + encodeURIComponent(returnTo) : ''}`;
  const [selfChosen, setSelfChosen] = React.useState(false);
  const navigate = useNavigate();
  const [items, setItems] = React.useState<RcSessionItem[]>([]);
  const [sittingId, setSittingId] = React.useState<string | null>(null);
  const [answers, setAnswers] = React.useState<Record<number, ReviewAnswer>>({});
  const answersRef = React.useRef(answers);
  const [index, setIndex] = React.useState(0);
  const [recommendations, setRecommendations] = React.useState<BlindReviewRecommendation[]>([]);
  const [skipToRecommended, setSkipToRecommended] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  /** Set when another tab or window wrote this review; editing stops here. */
  const [conflict, setConflict] = React.useState<RcReviewConflictError | null>(null);
  const revision = React.useRef(0);
  const writer = React.useRef(crypto.randomUUID());
  const [confirming, setConfirming] = React.useState(false);
  const [finishing, setFinishing] = React.useState(false);
  const [marks, setMarks] = React.useState<Record<number, RcHighlight[]>>({});
  /** Latest marks and question index, read when a save is queued. */
  const marksRef = React.useRef(marks);
  const positionRef = React.useRef(0);
  const [scrollTops, setScrollTops] = React.useState<Record<number, number>>({});
  const [marker, setMarker] = React.useState<HighlightMode>('none');
  const [color, setColor] = React.useState<RcHighlightColor>('yellow');
  const questionStart = React.useRef(performance.now());
  const saveChain = React.useRef<Promise<void>>(Promise.resolve());

  React.useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;
    (async () => {
      try {
        const session = await getSession(sessionId, owner);
        if (!session || session.userId !== owner) throw new Error('That section could not be found for this account.');
        const sitting = session.config.timedSectionSittingId;
        if (!sitting || session.status !== 'completed') throw new Error('Blind review opens once the section is finished.');
        const seal = await loadAssignedRcSeal(sitting);
        if (!seal.assigned && !seal.selfChosen) throw new Error('Blind review is unavailable for this section.');
        if (cancelled) return;
        if (seal.review?.completedAt || seal.skipped) { navigate(reportUrl, { replace: true }); return; }
        const [passages, activity] = await Promise.all([
          loadPassages(session.passageIds),
          getSessionReviewActivity(sessionId, owner).catch((error): [] => {
            if (seal.selfChosen) throw new Error('Your timed answers could not be loaded. Reopen this section to try again.');
            console.error('[rcBlindReview] activity unavailable', error);
            return [];
          }),
        ]);
        assertRcQuestionLimit(passages, session.config);
        const built = buildItems(passages, rcQuestionLimit(session.config));
        const restored: Record<number, ReviewAnswer> = {};
        if (seal.selfChosen) {
          const timedIds = new Set(activity.map(row => row.question_id));
          if (!built.length || built.length !== timedIds.size || built.some(item => !timedIds.has(item.question.questionId))) {
            throw new Error('Your timed answers could not be verified. Reopen this section to try again.');
          }
          for (const row of activity) {
            if (row.selected !== null && !isAnswerLetter(row.selected)) throw new Error('Your timed answers could not be verified. Reopen this section to try again.');
            restored[row.question_id] = { ...blank(), selected: isAnswerLetter(row.selected) ? row.selected : null, flagged: row.flagged, eliminations: (row.eliminations ?? []).filter(isAnswerLetter) };
          }
        }
        for (const saved of seal.review?.answers ?? []) restored[saved.questionId] = {
          ...blank(), ...restored[saved.questionId], selected: saved.letter, timeMs: saved.timeMs ?? 0,
        };
        // A saved draft's flags and cross-outs replace the timed ones it started from.
        const workspace = seal.selfChosen ? readReviewWorkspace(seal.review?.workspace, built) : null;
        if (workspace) for (const { question } of built) {
          const answer = restored[question.questionId] ?? blank();
          const aid = workspace.aids.get(question.questionId);
          restored[question.questionId] = { ...answer, flagged: aid?.flagged ?? false,
            eliminations: (aid?.eliminations ?? []).filter(letter => letter !== answer.selected) };
        }
        if (cancelled) return;
        const activityById = new Map(activity.map((row) => [row.question_id, row] as const));
        const questions = built.flatMap((item, position) => {
          const row = activityById.get(item.question.questionId);
          return row ? [{
            qid: String(item.question.questionId),
            initialAnswer: row.selected ?? '',
            timeMs: row.time_ms,
            flagged: row.flagged,
            eliminations: row.eliminations,
            firstInPassage: built[position - 1]?.passage.passageId !== item.passage.passageId,
          }] : [];
        });
        const recommended = recommend(questions, {
          sealed: true,
          target: session.config.timing.mode === 'per_passage_budget' ? session.config.timing.secondsPerPassage * 1000 : null,
          seed: null,
          kind: 'RC',
        });
        setSelfChosen(!!seal.selfChosen);
        revision.current = seal.revision ?? 0;
        setRecommendations(recommended);
        const start = workspace?.position ?? Math.max(0, built.findIndex((item) => String(item.question.questionId) === recommended[0]?.qid));
        positionRef.current = start; setIndex(start);
        // A first open starts from the marks made under time on this device; a saved draft's marks replace them.
        marksRef.current = workspace?.marks ?? readTimedSectionRcMarks(owner, sitting, passages); setMarks(marksRef.current);
        setSkipToRecommended(true);
        answersRef.current = restored;
        setAnswers(restored); setItems(built); setSittingId(sitting);
        questionStart.current = performance.now();
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Something went wrong.');
      }
    })();
    return () => { cancelled = true; };
  }, [sessionId, owner, navigate, reportUrl]);

  const item = items[index];
  const current = item ? answersRef.current[item.question.questionId] ?? blank() : blank();

  const update = (change: (answer: ReviewAnswer) => ReviewAnswer) => {
    if (!item || finishing || conflict) return;
    const qid = item.question.questionId;
    const next = { ...answersRef.current, [qid]: change(answersRef.current[qid] ?? blank()) };
    answersRef.current = next; setAnswers(next);
  };

  const save = async (id: string, complete: boolean) => {
    const payload = reviewPayload(items, answersRef.current);
    if (!selfChosen) return saveAssignedRcReview(id, payload, complete);
    const workspace = complete ? {} : buildReviewWorkspace(items, answersRef.current, marksRef.current, positionRef.current);
    const review = await saveSelfChosenRcReview(id, payload, complete ? 'complete' : 'save', revision.current, writer.current, workspace);
    revision.current = review?.revision ?? revision.current;
    return review;
  };

  /** Adds the time spent on the current question, then queues a save of the latest answers. */
  const accrueAndSave = () => {
    if (item) {
      const elapsed = Math.max(0, performance.now() - questionStart.current);
      update(answer => ({ ...answer, timeMs: answer.timeMs + elapsed }));
    }
    questionStart.current = performance.now();
    if (!sittingId || conflict) return;
    saveChain.current = saveChain.current.then(async () => {
      try { await save(sittingId, false); setSaveError(null); }
      catch (err) {
        if (err instanceof RcReviewConflictError) { setConflict(err); setSaveError(null); return; }
        setSaveError(err instanceof Error ? err.message : "Your blind review didn't save. Try again.");
      }
    });
  };

  const go = (next: number) => {
    if (next < 0 || next >= items.length || next === index) return;
    positionRef.current = next; accrueAndSave(); setIndex(next);
  };

  const finish = async (later = false) => {
    if (!sittingId || finishing || conflict) return;
    accrueAndSave();
    setFinishing(true); setSaveError(null);
    try {
      await saveChain.current;
      await save(sittingId, !later);
      navigate(reportUrl, { replace: true });
    } catch (err) {
      if (err instanceof RcReviewConflictError) { setConflict(err); setConfirming(false); setFinishing(false); return; }
      // The finish may have committed with its response lost. If it is
      // finished, open the report.
      if (selfChosen) {
        const seal = await loadAssignedRcSeal(sittingId).catch(() => null);
        if (seal && (seal.skipped || seal.review?.completedAt)) { navigate(reportUrl, { replace: true }); return; }
      }
      setSaveError(err instanceof Error ? err.message : "Your blind review didn't save. Try again.");
      setFinishing(false);
    }
  };

  if (error) return <main className="mx-auto max-w-2xl space-y-4 p-8 text-center">
    <h1 className="text-xl font-semibold">Blind review</h1>
    <p role="alert">{error}</p>
    <Button variant="outline" onClick={() => navigate(-1)}>Go back</Button>
  </main>;
  if (!item) return <main className="p-8 text-center text-muted-foreground">Loading your section…</main>;

  const answered = items.filter(value => answersRef.current[value.question.questionId]?.selected).length;
  const passageId = item.passage.passageId;
  const reasons = new Map(recommendations.map(({ qid, reason }) => [qid, reason]));
  const next = skipToRecommended && reasons.size
    ? items.findIndex((value, position) => position > index && reasons.has(String(value.question.questionId)))
    : index + 1;
  const noMoreRecommended = next < 0 && index < items.length - 1;

  return <div className="light flex min-h-screen flex-col bg-white text-slate-900">
    <header className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
      <strong>Blind review</strong>
      <span className="text-sm text-muted-foreground">{selfChosen ? 'Your timed choices are selected. Revisit any question and change any answer before you finish.' : 'Untimed. Answer the questions again. Any you leave alone keep their timed answer. Your score opens when you finish.'}</span>
      {selfChosen && <Button variant="outline" size="sm" disabled={finishing} onClick={() => void finish(true)}>Save and leave review</Button>}
      <label className="ml-auto text-sm">Marker{' '}
        <select aria-label="Marker" value={marker} onChange={event => setMarker(event.target.value as HighlightMode)}>
          <option value="none">Select</option><option value="yellow">Yellow</option><option value="pink">Pink</option>
          <option value="orange">Orange</option><option value="underline">Underline</option><option value="erase">Erase</option>
        </select>
      </label>
    </header>
    <RcTimedReader item={item} answer={current} reviewReason={reasons.get(String(item.question.questionId))} blocked={finishing || !!conflict} fontScale={1} find="" marker={marker} color={color} onColorChange={setColor}
      passageOnly={false} marks={marks[passageId] ?? []} onMarksChange={next => {
        if (conflict) return;
        marksRef.current = { ...marksRef.current, [passageId]: next }; setMarks(marksRef.current);
        if (selfChosen) accrueAndSave();
      }}
      scrollTop={scrollTops[passageId] ?? 0} onScrollTop={top => setScrollTops(previous => ({ ...previous, [passageId]: top }))}
      onSelect={(letter: TimedLetter) => {
        update(answer => ({ ...answer, selected: letter, switchCount: answer.selected && answer.selected !== letter ? answer.switchCount + 1 : answer.switchCount }));
        if (selfChosen) accrueAndSave();
      }}
      onToggleElimination={(letter: TimedLetter) => {
        update(answer => ({ ...answer, eliminations: answer.eliminations.includes(letter) ? answer.eliminations.filter(value => value !== letter) : [...answer.eliminations, letter] }));
        if (selfChosen) accrueAndSave();
      }}
      onToggleFlag={() => {
        update(answer => ({ ...answer, flagged: !answer.flagged }));
        if (selfChosen) accrueAndSave();
      }} />
    {conflict && <div role="alert" className="flex flex-wrap items-center gap-3 border-t bg-amber-50 px-4 py-2 text-sm">
      <span>{conflict.message}</span>
      {conflict.kind === 'finished'
        ? <Button size="sm" onClick={() => navigate(reportUrl, { replace: true })}>Open results</Button>
        : <Button size="sm" onClick={onReload}>Reload review</Button>}
    </div>}
    {saveError && <div role="alert" className="flex flex-wrap items-center gap-3 border-t bg-amber-50 px-4 py-2 text-sm">
      <span>{saveError}</span>
      {!finishing && <Button size="sm" variant="outline" onClick={() => accrueAndSave()}>Try saving again</Button>}
    </div>}
    {confirming && <div role="dialog" aria-label="Finish blind review" className="flex flex-wrap items-center gap-3 border-t px-4 py-3">
      <p>{selfChosen ? 'Finish blind review and see your results? Your timed answers count for questions you left unchanged.' : `${answered} of ${items.length} answered.${answered < items.length ? ' The rest keep their timed answer.' : ''} Finish blind review?`}</p>
      <Button disabled={finishing} onClick={() => void finish()}>{finishing ? 'Saving…' : 'Finish'}</Button>
      <Button variant="outline" disabled={finishing} onClick={() => setConfirming(false)}>Keep reviewing</Button>
    </div>}
    <footer className="flex flex-wrap gap-2 border-t p-3">
      {reasons.size > 0 && <div className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm text-slate-700">
        <p>{reasons.size} {reasons.size === 1 ? 'question' : 'questions'} worth a second look.</p>
        <label className="inline-flex min-h-8 cursor-pointer items-center gap-2">
          <input type="checkbox" checked={skipToRecommended} onChange={event => setSkipToRecommended(event.target.checked)} className="size-4 accent-[#8a6f3e]" />
          Skip to recommended
        </label>
        {noMoreRecommended && <p role="status" className="basis-full text-pretty text-right text-xs">{NO_MORE_RECOMMENDATIONS}</p>}
      </div>}
      <Button variant="outline" disabled={index === 0 || finishing} onClick={() => go(index - 1)}>Previous</Button>
      <nav aria-label="Review questions" className="flex flex-1 flex-wrap gap-1">
        {items.map((value, position) => {
          const recommended = reasons.has(String(value.question.questionId));
          return <button key={value.question.questionId} type="button" disabled={finishing}
          aria-current={position === index ? 'step' : undefined} onClick={() => go(position)}
          aria-label={recommended ? `Question ${value.number}, recommended` : undefined}
          className={cn('rounded border px-2 py-1 aria-[current=step]:border-slate-900', recommended && 'border-[#8a6f3e] ring-1 ring-inset ring-[#8a6f3e]')}>
          {value.number}{answers[value.question.questionId]?.selected ? ' •' : ''}
        </button>;
        })}
      </nav>
      <Button variant="outline" disabled={next < 0 || next >= items.length || finishing} onClick={() => go(next)}>Next</Button>
      <Button disabled={finishing} onClick={() => setConfirming(true)}>Finish blind review</Button>
    </footer>
  </div>;
}
