import * as React from 'react';
import { Link } from 'react-router-dom';
import { Check, Flag, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { AssignedRcReview } from '../api/rcAssignedReview';
import type { RcSessionItem } from '../lib/rcSession';
import { isHistoricalRcGrade } from '../lib/rcHistoricalGrading';
import { RC_SECONDS_PER_QUESTION_BUDGET, type RcAttempt, type RcDrillSession, type RcPassage } from '../lib/rcTypes';

interface Props {
  session: RcDrillSession;
  passages: RcPassage[];
  items: RcSessionItem[];
  attempts: ReadonlyMap<number, RcAttempt>;
  review: AssignedRcReview | null;
  returnTo: string;
}

type Level = 'easy' | 'medium' | 'hard';
/** 'all', 'missed', 'changed', 'flagged', `type:<question type>` or `level:<easy|medium|hard>`. */
type Filter = string;

const LEVELS: { key: Level; label: string; range: string }[] = [
  { key: 'easy', label: 'Easier', range: 'levels 1 to 2' },
  { key: 'medium', label: 'Medium', range: 'levels 3 to 4' },
  { key: 'hard', label: 'Harder', range: 'level 5' },
];
const BUDGET_MS = RC_SECONDS_PER_QUESTION_BUDGET * 1000;

/** m:ss of recorded time. */
function duration(ms: number) {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function levelOf(difficulty: number | null | undefined): Level {
  const d = difficulty ?? 0;
  return d <= 2 ? 'easy' : d <= 4 ? 'medium' : 'hard';
}

const typeOf = (item: RcSessionItem) => item.question.questionType || 'Unclassified';

/** One answer letter with a visible and spoken right/missed mark. */
function Answer({ letter, right }: { letter: string | null; right: boolean }) {
  return <span className="inline-flex items-center gap-1 font-medium tabular-nums">
    {letter ?? 'Blank'}
    {right
      ? <Check className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
      : <X className="h-3.5 w-3.5 text-destructive/80" aria-hidden />}
    <span className="sr-only">{right ? ', right' : ', missed'}</span>
  </span>;
}

export function RcSelfChosenReport({ session, passages, items, attempts, review, returnTo }: Props) {
  const [filter, setFilter] = React.useState<Filter>('all');
  const reviewed = new Map(review?.answers.map(answer => [answer.questionId, answer.letter]));
  const timedSection = session.config.timing?.mode === 'per_passage_budget' || !!session.config.timedSectionSittingId;

  const rows = items.map(item => {
    const attempt = attempts.get(item.question.questionId);
    const timed = attempt?.selected ?? null;
    const revised = reviewed.get(item.question.questionId) ?? null;
    return {
      item, attempt, timed, revised,
      timedRight: attempt?.isCorrect === true,
      reviewedRight: revised !== null && revised === item.question.correctAnswer,
      changed: !!review && timed !== revised,
      flagged: attempt?.flagged === true,
      level: levelOf(item.question.difficulty),
      type: typeOf(item),
    };
  });
  type Row = typeof rows[number];

  const matches = (row: Row) => filter === 'all'
    || (filter === 'missed' && !row.timedRight)
    || (filter === 'changed' && row.changed)
    || (filter === 'flagged' && row.flagged)
    || filter === `type:${row.type}`
    || filter === `level:${row.level}`;
  const visible = rows.filter(matches);

  const timedCorrect = rows.filter(row => row.timedRight).length;
  const reviewedCorrect = rows.filter(row => row.reviewedRight).length;
  const changed = rows.filter(row => row.changed).length;
  const unanswered = rows.filter(row => row.timed === null).length;
  const elapsed = session.config.clockElapsedSeconds;
  const sectionMs = Number.isFinite(elapsed) ? (elapsed as number) * 1000 : null;
  const historical = rows.some(({ item, attempt }) =>
    attempt && isHistoricalRcGrade(item.question.questionId, item.question.correctAnswer, attempt.selected, attempt.isCorrect));

  // Question types, weakest first, then by size: the old report's focus areas.
  const byType = [...rows.reduce((map, row) => {
    const entry = map.get(row.type) ?? { right: 0, total: 0 };
    entry.total += 1; if (row.timedRight) entry.right += 1;
    return map.set(row.type, entry);
  }, new Map<string, { right: number; total: number }>())]
    .map(([type, entry]) => ({ type, ...entry }))
    .sort((a, b) => a.right / a.total - b.right / b.total || b.total - a.total || a.type.localeCompare(b.type));
  const byLevel = LEVELS.map(level => {
    const own = rows.filter(row => row.level === level.key);
    return { ...level, right: own.filter(row => row.timedRight).length, total: own.length };
  }).filter(level => level.total > 0);

  const filterLabel = filter === 'missed' ? 'missed under time' : filter === 'changed' ? 'changed in review'
    : filter === 'flagged' ? 'flagged' : filter.startsWith('type:') ? filter.slice(5)
    : filter.startsWith('level:') ? LEVELS.find(level => `level:${level.key}` === filter)?.label.toLowerCase() ?? '' : '';
  const chip = (value: Filter, label: React.ReactNode, key = value) =>
    <Button key={key} type="button" size="sm" variant={filter === value ? 'default' : 'outline'} aria-pressed={filter === value}
      onClick={() => setFilter(filter === value && value !== 'all' ? 'all' : value)}>{label}</Button>;

  return (
    <main className="min-h-screen bg-[#fefdfc] text-foreground">
      <div className="mx-auto max-w-4xl space-y-7 px-4 py-6 sm:px-8 sm:py-10">
        <header className="space-y-3">
          <Link to={returnTo} className="text-sm font-medium text-primary hover:underline">Back to Practice</Link>
          <h1 className="text-3xl font-semibold tracking-tight">RC section results</h1>
          {passages[0] && <p className="text-muted-foreground">PrepTest {passages[0].preptest} · Section {passages[0].section}</p>}
          <dl className="grid grid-cols-2 gap-x-8 gap-y-3 rounded-lg border bg-white p-4 sm:flex sm:flex-wrap sm:gap-x-10">
            <div><dt className="text-sm text-muted-foreground">Timed score</dt><dd className="text-2xl font-semibold tabular-nums">{timedCorrect} / {items.length}</dd></div>
            {review && <div><dt className="text-sm text-muted-foreground">Blind review score</dt><dd className="text-2xl font-semibold tabular-nums">{reviewedCorrect} / {items.length}</dd></div>}
            {review && <div><dt className="text-sm text-muted-foreground">Answers changed</dt><dd className="text-2xl font-semibold tabular-nums">{changed}</dd></div>}
            {sectionMs !== null && <div><dt className="text-sm text-muted-foreground">Section time</dt><dd className="text-2xl font-semibold tabular-nums">{duration(sectionMs)}</dd></div>}
            <div><dt className="text-sm text-muted-foreground">Unanswered</dt><dd className="text-2xl font-semibold tabular-nums">{unanswered}</dd></div>
          </dl>
          {historical && <p className="text-sm text-muted-foreground">Your timed score uses the answer key from your sitting. The credited column shows the current key.</p>}
        </header>

        <section aria-labelledby="focus-heading" className="space-y-3">
          <h2 id="focus-heading" className="text-lg font-semibold">Timed results by question type and difficulty</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <h3 className="text-sm text-muted-foreground">By question type</h3>
              <div className="flex flex-wrap gap-2">
                {byType.map(({ type, right, total }) => chip(`type:${type}`, <>{type} <span className="tabular-nums opacity-80">{right}/{total}</span></>))}
              </div>
            </div>
            <div className="space-y-2">
              <h3 className="text-sm text-muted-foreground">By difficulty</h3>
              <div className="flex flex-wrap gap-2">
                {byLevel.map(({ key, label, range, right, total }) => chip(`level:${key}`,
                  <><span>{label}</span><span className="sr-only"> ({range})</span> <span className="tabular-nums opacity-80">{right}/{total}</span></>))}
              </div>
            </div>
          </div>
        </section>

        <div className="space-y-2">
          <div role="group" aria-label="Show questions" className="flex flex-wrap gap-2">
            {chip('all', 'All questions')}
            {chip('missed', 'Missed under time')}
            {review && chip('changed', 'Changed in review')}
            {chip('flagged', 'Flagged')}
          </div>
          <p role="status" className="text-sm text-muted-foreground">
            {filter === 'all' ? `All ${items.length} questions` : `${visible.length} of ${items.length} questions · ${filterLabel}`}
          </p>
        </div>

        {visible.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Nothing matches that filter.</p>}

        {passages.map((passage, index) => {
          const own = rows.filter(row => row.item.passageIndex === index);
          const shown = own.filter(matches);
          if (shown.length === 0) return null;
          const timeMs = own.reduce((sum, row) => sum + (row.attempt?.timeMs ?? 0), 0);
          return (
            <section key={passage.passageId} aria-labelledby={`passage-${passage.passageId}`} className="space-y-2">
              <h2 id={`passage-${passage.passageId}`} className="text-xl font-semibold">Passage {index + 1}{passage.title && <span className="font-normal"> · {passage.title}</span>}</h2>
              <p className="text-sm text-muted-foreground">
                Timed {own.filter(row => row.timedRight).length}/{own.length}
                {review && ` · Reviewed ${own.filter(row => row.reviewedRight).length}/${own.length}`}
                {` · ${duration(timeMs)} recorded`}
                {passage.difficulty != null && ` · difficulty ${passage.difficulty}`}
              </p>
              <table className="w-full table-fixed border-collapse text-left text-sm">
                <caption className="sr-only">Answers for passage {index + 1}</caption>
                <thead className="border-y text-muted-foreground"><tr>
                  <th scope="col" className="w-[32%] py-2 pr-2 font-medium">Question</th>
                  <th scope="col" className="pr-2 font-medium">Timed</th>
                  {review && <th scope="col" className="pr-2 font-medium">Reviewed</th>}
                  <th scope="col" className="pr-2 font-medium">Credited</th>
                  <th scope="col" className="text-right font-medium">Time</th>
                </tr></thead>
                <tbody>{shown.map(row => {
                  const { item, attempt } = row;
                  const credited = item.question.choices.find(choice => choice.letter === item.question.correctAnswer);
                  const overMs = attempt && timedSection ? attempt.timeMs - BUDGET_MS : 0;
                  return (
                    <tr key={item.question.questionId} className="border-b align-top">
                      <th scope="row" className="py-2 pr-2 font-normal">
                        <span className="flex items-center gap-1">
                          <Link className="inline-block py-1 font-medium text-primary underline-offset-2 hover:underline" to={`/rc/drill?sessionId=${encodeURIComponent(session.id)}&review=1&q=${item.question.questionId}`}>Q{item.number}</Link>
                          {row.flagged && <Flag className="h-3 w-3" role="img" aria-label="Flagged" />}
                        </span>
                        <span className="block text-xs text-muted-foreground">{row.type} · Level {item.question.difficulty ?? '—'}</span>
                      </th>
                      <td className="py-2 pr-2"><Answer letter={row.timed} right={row.timedRight} /></td>
                      {review && <td className="py-2 pr-2">
                        <Answer letter={row.revised} right={row.reviewedRight} />
                        {row.changed && <span className="mt-0.5 block w-fit rounded bg-accent px-1.5 text-xs font-medium">Changed</span>}
                      </td>}
                      <td className="py-2 pr-2">
                        <span className="font-medium">{item.question.correctAnswer}</span>
                        {credited?.percent != null && <span className="block text-xs text-muted-foreground">{credited.percent}% chose it</span>}
                      </td>
                      <td className="py-2 text-right tabular-nums">
                        {attempt ? duration(attempt.timeMs) : '—'}
                        {overMs > 0 && <span className="block text-xs text-muted-foreground" title={`Over the ${duration(BUDGET_MS)} per-question pace`}>
                          +{duration(overMs)}<span className="sr-only"> over the {duration(BUDGET_MS)} pace</span>
                        </span>}
                      </td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </section>
          );
        })}
        <Button asChild variant="outline"><Link to={`/rc/drill?sessionId=${encodeURIComponent(session.id)}&review=1`}>Review all questions</Link></Button>
      </div>
    </main>
  );
}
