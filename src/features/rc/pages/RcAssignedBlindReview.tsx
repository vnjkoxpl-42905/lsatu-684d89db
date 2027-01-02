import * as React from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { safeRcReturnTo } from '../lib/rcReturnTo';
import { useAuth } from '@/contexts/AuthContext';
import QuestionFoot from '@/components/drill/question/QuestionFoot';
import QuestionScreen from '@/components/drill/question/QuestionScreen';
import QuestionTopBar, { TIMED_FONT_SCALES } from '@/components/drill/question/QuestionTopBar';
import { RcTimedReader } from '@/components/timed/RcTimedReader';
import { readTimedSectionRcMarks } from '@/components/timed/rcTimedReaderStorage';
import type { TimedChildAnswer } from '@/lib/timedChildController';
import type { TimedLetter } from '@/lib/timedWorkClient';
import type { HighlightMode } from '@/lib/highlightUtils';
import { getSession, getSessionReviewActivity } from '../api/rcProgress';
import { NO_MORE_RECOMMENDATIONS, recommend, type BlindReviewRecommendation } from '@/lib/blindReviewRecommendations';
import {
  loadAssignedRcSeal,
  saveAssignedRcReview,
  saveSelfChosenRcReview,
  RcReviewConflictError,
  type AssignedRcReviewAnswer,
} from '../api/rcAssignedReview';
import { useRcFind } from '../hooks/useRcFind';
import { loadPassages } from '../lib/rcBank';
import { RC_DIRECTIONS_TIMED } from '../lib/rcDirections';
import { assertRcQuestionLimit, buildItems, passageGroups, rcQuestionLimit, type RcSessionItem } from '../lib/rcSession';
import { buildReviewWorkspace, readReviewWorkspace } from '../lib/rcReviewWorkspace';
import type { RcHighlight, RcHighlightColor } from '../lib/rcTypes';

type ReviewAnswer = TimedChildAnswer;
const isAnswerLetter = (value: string | null): value is TimedLetter => !!value && /^[A-E]$/.test(value);
const WAITING_BAR = <header className="q-top"><h1 className="q-title">Blind review</h1></header>;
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
  // Reading aids for this visit. Nothing here is saved with the review.
  const [find, setFind] = React.useState('');
  const rcFind = useRcFind(find, item?.passage.passageId);
  const [fontScale, setFontScale] = React.useState(1);
  const [passageOnly, setPassageOnly] = React.useState(false);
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

  if (error) return <QuestionScreen subject="rc" top={WAITING_BAR}>
    <div className="q-wait">
      <p role="alert">{error}</p>
      <button type="button" className="q-pill" onClick={() => navigate(-1)}>Go back</button>
    </div>
  </QuestionScreen>;
  if (!item) return <QuestionScreen subject="rc" top={WAITING_BAR}>
    <div className="q-wait"><p role="status">Loading your section…</p></div>
  </QuestionScreen>;

  const answered = items.filter(value => answersRef.current[value.question.questionId]?.selected).length;
  const passageId = item.passage.passageId;
  const reasons = new Map(recommendations.map(({ qid, reason }) => [qid, reason]));
  const next = skipToRecommended && reasons.size
    ? items.findIndex((value, position) => position > index && reasons.has(String(value.question.questionId)))
    : index + 1;
  const noMoreRecommended = next < 0 && index < items.length - 1;

  return <QuestionScreen subject="rc"
    top={<QuestionTopBar
      crumbs={[{ label: `Blind review · Question ${item.number} of ${items.length}` }]}
      mode={marker} setMode={setMarker} search={find} setSearch={setFind} matches={rcFind.matches}
      fontScale={fontScale} setFontScale={setFontScale} fontScaleOptions={TIMED_FONT_SCALES} directions={RC_DIRECTIONS_TIMED}
      passageOnly={{ on: passageOnly, onToggle: () => setPassageOnly(value => !value) }}
      finish={{ label: 'Finish blind review', onClick: () => setConfirming(true), disabled: finishing }} />}
    foot={<QuestionFoot
      end={selfChosen ? { label: 'Save and leave review', onClick: () => void finish(true), disabled: finishing } : undefined}
      numbers={{
        questionQueue: items.map(value => String(value.question.questionId)), currentIndex: index, jumpEnabled: !finishing, onJumpTo: go,
        passages: passageGroups(items), recommendedQids: new Set(reasons.keys()),
        answeredQids: new Set(items.filter(value => answers[value.question.questionId]?.selected).map(value => String(value.question.questionId))),
        flaggedQids: new Set(items.filter(value => answers[value.question.questionId]?.flagged).map(value => String(value.question.questionId))),
      }}
      actions={[
        { label: 'Previous', disabled: index === 0 || finishing, onClick: () => go(index - 1) },
        { label: 'Next', main: true, disabled: next < 0 || next >= items.length || finishing, onClick: () => go(next) },
      ]} />}>
    {conflict && <div role="alert" className="q-notice">
      <p>{conflict.message}</p>
      {conflict.kind === 'finished'
        ? <button type="button" className="q-pill" data-main="true" onClick={() => navigate(reportUrl, { replace: true })}>Open results</button>
        : <button type="button" className="q-pill" data-main="true" onClick={onReload}>Reload review</button>}
    </div>}
    {saveError && <div role="alert" className="q-notice">
      <p>{saveError}</p>
      {!finishing && <button type="button" className="q-pill" onClick={() => accrueAndSave()}>Try saving again</button>}
    </div>}
    {confirming && <div role="dialog" aria-label="Finish blind review" className="q-notice">
      <p>{selfChosen ? 'Finish blind review and see your results? Your timed answers count for questions you left unchanged.' : `${answered} of ${items.length} answered.${answered < items.length ? ' The rest keep their timed answer.' : ''} Finish blind review?`}</p>
      <button type="button" className="q-pill" disabled={finishing} onClick={() => setConfirming(false)}>Keep reviewing</button>
      <button type="button" className="q-pill" data-main="true" disabled={finishing} onClick={() => void finish()}>{finishing ? 'Saving…' : 'Finish'}</button>
    </div>}
    <div className="q-notice">
      <small>{selfChosen ? 'Your timed choices are selected. Revisit any question and change any answer before you finish.' : 'Untimed. Answer the questions again. Any you leave alone keep their timed answer. Your score opens when you finish.'}</small>
      {reasons.size > 0 && <>
        <p>{reasons.size} {reasons.size === 1 ? 'question' : 'questions'} worth a second look.</p>
        <label>
          <input type="checkbox" checked={skipToRecommended} onChange={event => setSkipToRecommended(event.target.checked)} />
          Skip to recommended
        </label>
        {noMoreRecommended && <p role="status">{NO_MORE_RECOMMENDATIONS}</p>}
      </>}
    </div>
    <RcTimedReader item={item} answer={current} reviewReason={reasons.get(String(item.question.questionId))} blocked={finishing || !!conflict} fontScale={fontScale}
      find={find} findIndex={rcFind.findIndex} onFindCount={rcFind.onFindCount} findFocusKey={rcFind.focusKey} marker={marker} color={color} onColorChange={setColor}
      passageOnly={passageOnly} marks={marks[passageId] ?? []} onMarksChange={next => {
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
  </QuestionScreen>;
}
