import * as React from 'react';
import { X } from 'lucide-react';
import MissedTypes from '@/components/review/MissedTypes';
import { reveal } from '@/components/review/reveal';
import ReviewRow, { TestTakers } from '@/components/review/ReviewRow';
import { missedTypes, reviewQueue } from '@/components/review/reviewQueue';
import { useStudentDesign } from '@/components/student693/StudentDesign';
import SittingMap from '@/components/review/SittingMap';
import { clock, rcReportParts } from '../lib/rcReportParts';
import type { RcSessionItem } from '../lib/rcSession';
import { RC_SECONDS_PER_QUESTION_BUDGET, type RcAttempt, type RcPassage } from '../lib/rcTypes';

const BUDGET_MS = RC_SECONDS_PER_QUESTION_BUDGET * 1000;
const UNCLASSIFIED = 'Unclassified';

const LEVELS = [
  { key: 'easy', label: 'Easy', holds: (difficulty: number) => difficulty <= 2 },
  { key: 'medium', label: 'Medium', holds: (difficulty: number) => difficulty > 2 && difficulty <= 4 },
  { key: 'hard', label: 'Hard', holds: (difficulty: number) => difficulty > 4 },
];

/** Every RC report under its score: the map, what was missed, then each passage's questions. */
export function RcReportBody({ passages, items, attempts, timed, reviewed, leftAlone, onOpen }: {
  passages: RcPassage[];
  items: RcSessionItem[];
  /** First attempts only, so a review re-answer never changes the report. */
  attempts: ReadonlyMap<number, RcAttempt>;
  /** Says how far past the pace a question ran. */
  timed: boolean;
  /** Blind review answers by question. Null when there was no blind review. */
  reviewed: ReadonlyMap<number, string> | null;
  /** Questions not answered again in blind review. They keep their timed result. */
  leftAlone?: ReadonlySet<number>;
  onOpen: (questionId: number) => void;
}) {
  const [filter, setFilter] = React.useState<string | null>(null);
  const [expanded, setExpanded] = React.useState<Set<number>>(new Set());
  const heading = React.useRef<HTMLHeadingElement>(null);

  const student = useStudentDesign();
  const rows = items.map((item) => {
    const { question } = item;
    const attempt = attempts.get(question.questionId);
    const picked = attempt?.selected ?? null;
    const second = reviewed?.get(question.questionId) ?? null;
    const right = attempt?.isCorrect === true;
    const kept = leftAlone?.has(question.questionId) === true;
    return {
      item, question, attempt, picked, second,
      right,
      secondRight: kept ? right : second !== null && second === question.correctAnswer,
      changed: reviewed !== null && !kept && second !== picked,
      type: question.questionType || UNCLASSIFIED,
      level: LEVELS.find(({ holds }) => holds(question.difficulty ?? 0))!.key,
    };
  });
  type Row = typeof rows[number];

  const tests: Record<string, (row: Row) => boolean> = {
    incorrect: (row) => row.picked !== null && !row.right,
    unanswered: (row) => row.picked === null,
    won: (row) => student && !!reviewed && !row.right && row.secondRight,
    changed: (row) => row.changed,
    flagged: (row) => row.attempt?.flagged === true,
  };
  const matches = (row: Row) => {
    if (!filter) return true;
    if (filter.startsWith('qtype:')) return row.type === filter.slice(6);
    return tests[filter] ? tests[filter](row) : row.level === filter;
  };
  const visible = rows.filter(matches);
  const shownIds = new Set(visible.map((row) => row.question.questionId));
  const outcomes = [
    { value: null, label: 'All questions', count: rows.length },
    { value: 'incorrect', label: 'Incorrect', count: rows.filter(tests.incorrect).length },
    { value: 'unanswered', label: 'Unanswered', count: rows.filter(tests.unanswered).length },
    { value: 'won', label: 'Won back', count: rows.filter(tests.won).length },
    { value: 'changed', label: 'Changed in review', count: rows.filter(tests.changed).length },
    { value: 'flagged', label: 'Flagged', count: rows.filter(tests.flagged).length },
  ].filter(({ value, count }) => value === null || count > 0);
  const breakdown = filter?.startsWith('qtype:') ? `Type: ${filter.slice(6)}`
    : LEVELS.some(({ key }) => key === filter) ? `Difficulty: ${LEVELS.find(({ key }) => key === filter)!.label}`
    : null;
  const fromBreakdown = (value: string | null) => { setFilter(value); reveal(heading.current, true); };

  const parts = rcReportParts(passages, items, attempts, reviewed);
  const types = missedTypes(reviewQueue(parts, false));
  const slowestMs = Math.max(1, ...rows.map((row) => row.attempt?.timeMs ?? 0));

  const toggle = (id: number) => setExpanded((before) => {
    const next = new Set(before);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  return (
    <>
      <SittingMap
        parts={parts}
        self
        matches={(q) => shownIds.has(q.rc!.questionId)}
        markRef={() => {}}
        onJump={(index) => reveal(document.getElementById(`rc-passage-${passages[index].passageId}`), true)}
        onOpen={({ q }) => onOpen(q.rc!.questionId)}
      />

      <div className="grid gap-10 pt-2 xl:grid-cols-[17rem_minmax(0,1fr)] xl:gap-12">
        <section aria-label="Section breakdown" className="space-y-8 xl:sticky xl:top-6 xl:self-start">
          {types.length > 0 && (
            <MissedTypes types={types}
              selected={filter?.startsWith('qtype:') ? filter.slice(6) : null}
              onSelect={(type) => fromBreakdown(type && `qtype:${type}`)} />
          )}
          <div>
            <p className="review-serif text-2xl font-medium">By difficulty</p>
            <ul className="mt-3">
              {LEVELS.map(({ key, label }) => {
                const own = rows.filter((row) => row.level === key);
                return own.length > 0 && (
                  <li key={key} className="border-t border-border">
                    <button type="button" aria-pressed={filter === key}
                      onClick={() => fromBreakdown(filter === key ? null : key)}
                      className="review-type !min-h-[48px] !flex-row items-baseline !justify-between">
                      <span className="review-type-name">{label}</span>
                      <span className="shrink-0 text-[13px] tabular-nums text-muted-foreground">{own.filter((row) => row.right).length} of {own.length} right</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        <section aria-label="Question review" className="min-w-0">
          <h2 ref={heading} tabIndex={-1} className="review-serif scroll-mt-8 text-2xl font-medium outline-none">Question review</h2>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Filter questions" className="flex flex-wrap gap-2">
              {outcomes.map(({ value, label, count }) => (
                <button key={label} type="button" className="review-filter" aria-pressed={filter === value} onClick={() => setFilter(value)}>
                  {label} <span className="tabular-nums">{count}</span>
                </button>
              ))}
            </div>
            {breakdown && (
              <button type="button" className="review-filter" data-clear="" aria-label={`Clear filter: ${breakdown}`}
                onClick={() => { setFilter(null); heading.current?.focus({ preventScroll: true }); }}>
                {breakdown}<X className="h-4 w-4" aria-hidden />
              </button>
            )}
          </div>
          <p className="sr-only" aria-live="polite">{visible.length} of {rows.length} questions</p>

          <div className="mt-6 space-y-10">
            {passages.map((passage, index) => {
              const own = rows.filter((row) => row.item.passageIndex === index);
              const shown = own.filter(matches);
              if (!shown.length) return null;
              // Per answer, as in the map above: blanks would make the pace look faster than it was.
              const answered = own.filter((row) => row.picked !== null && row.attempt!.timeMs > 0);
              const average = answered.reduce((sum, row) => sum + row.attempt!.timeMs, 0) / (answered.length || 1);
              const facts = [passage.topic, passage.format, ...(passage.frameworks ?? []), passage.difficulty ? `Difficulty ${passage.difficulty}` : null].filter(Boolean);
              return (
                <section key={passage.passageId} aria-labelledby={`rc-passage-${passage.passageId}`}>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                    <h3 id={`rc-passage-${passage.passageId}`} tabIndex={-1} className="review-serif scroll-mt-8 text-xl font-medium outline-none">
                      Passage {index + 1}{passage.title ? ` · ${passage.title}` : ''}
                    </h3>
                    <p className="text-sm tabular-nums text-muted-foreground">
                      {own.filter((row) => row.right).length} of {own.length} right
                      {reviewed && ` · ${own.filter((row) => row.secondRight).length} after review`}
                      {answered.length > 0 && ` · ${clock(average)} per answer`}
                    </p>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[13px] text-muted-foreground">
                    <p>PT {passage.preptest} · S{passage.section} · P{passage.setNumber}</p>
                    {facts.map((fact) => <p key={fact}>{fact}</p>)}
                  </div>
                  <ul className="review-card mt-4 divide-y divide-border overflow-hidden">
                    {shown.map(({ item, question, attempt, picked, right, second, secondRight, changed, type }) => {
                      const overMs = attempt && timed ? attempt.timeMs - BUDGET_MS : 0;
                      // A missing percentage is left out, never guessed.
                      const choices = question.choices.flatMap((c) => (c.percent != null ? [{ letter: c.letter, percent: c.percent }] : []));
                      return (
                        <ReviewRow key={question.questionId} number={item.number} flagged={attempt?.flagged} type={type}
                          notes={[
                            ...(question.difficulty ? [`Level ${question.difficulty}`] : []),
                            ...(overMs > 0 ? [`${clock(overMs)} over pace`] : []),
                            ...(changed ? [second ? `Review: ${second}, ${secondRight ? 'right' : 'missed'}` : 'Review: left blank'] : []),
                          ]}
                          bar={attempt && attempt.timeMs > 0 && (
                            <span className="review-time block">
                              <span className="review-time-track" />
                              <span className="review-time-run" data-missed={(picked && !right) || undefined}
                                style={{ width: `${Math.max(1.5, (attempt.timeMs / slowestMs) * 100)}%` }} />
                            </span>
                          )}
                          clock={attempt && (picked || attempt.timeMs > 0) ? clock(attempt.timeMs) : null}
                          picked={picked} correct={right} credited={question.correctAnswer}
                          details={(second || choices.length > 0) && <>
                            {second && (
                              <p>
                                <span className="text-muted-foreground">Blind review: </span>
                                {changed ? `${picked ?? 'Blank'} to ${second}` : `Kept ${second}`},{' '}
                                <span className={secondRight ? 'review-right font-semibold' : 'review-wrong font-semibold'}>{secondRight ? 'right' : 'missed'}</span>
                              </p>
                            )}
                            {choices.length > 0 && <TestTakers choices={choices} credited={question.correctAnswer} />}
                          </>}
                          expanded={expanded.has(question.questionId)} onToggle={() => toggle(question.questionId)}
                          onOpen={() => onOpen(question.questionId)} />
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
        </section>
      </div>
    </>
  );
}
