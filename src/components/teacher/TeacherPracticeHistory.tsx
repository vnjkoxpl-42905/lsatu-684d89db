import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { ChevronDown, ClipboardList } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useStudentSubjectScope } from '@/hooks/useStudentSubjectScope';
import { formatDurationMs } from '@/lib/drillHistory';
import { legLabel } from '@/lib/practiceTest';
import { loadTeacherPracticeSittings, loadTeacherRcQuestions, loadTeacherTestQuestions, teacherLrQuestions, type TeacherPracticeSitting, type TeacherQuestion } from '@/lib/teacherPracticeReview';
import type { StudentSubjectScope } from '@/lib/studentSubjectScope';
import { cn } from '@/lib/utils';

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'test', label: 'PrepTests' },
  { value: 'lr', label: 'LR sections' },
  { value: 'rc', label: 'RC sections' },
] as const;

const PAGE_SIZE = 15;
const dateLabel = (date: string) => format(new Date(date), 'yyyy-MM-dd');
const rawScore = (correct: number | null | undefined, total: number) =>
  correct == null || total <= 0 ? 'Score unavailable' : `${correct}/${total} correct`;

export default function TeacherPracticeHistory({ studentId }: { studentId: string }) {
  const resolution = useStudentSubjectScope(studentId);
  const scope = resolution.state === 'ready' ? resolution.scope : null;
  const history = useQuery({
    queryKey: ['teacher-practice-sittings', scope?.actorId, scope?.studentId],
    queryFn: () => loadTeacherPracticeSittings(scope!),
    enabled: !!scope,
  });

  return (
    <section id="practice-sittings" aria-labelledby="practice-sittings-heading" className="scroll-mt-4 space-y-4">
      <header className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-black/10 bg-white/60 text-black/70">
          <ClipboardList className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <h2 id="practice-sittings-heading" className="text-xl font-semibold tracking-tight text-black">Practice tests and sections</h2>
          <p className="mt-1 text-sm text-black/60">Open a sitting to see the score, first answers, and saved blind review.</p>
        </div>
      </header>
      {resolution.state === 'loading' || (scope && history.isPending) ? (
        <p role="status" className="text-sm text-black/60">Loading practice sittings…</p>
      ) : !scope ? (
        <p role="alert" className="text-sm text-black/65">This student’s practice history is unavailable to this account.</p>
      ) : (
        <>
          {(history.isError || !!history.data?.unavailable.length) && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-black/15 bg-white/50 p-3 text-sm text-black/75">
              <p>{history.isError ? 'Practice sittings could not be loaded.' : `Could not load ${history.data?.unavailable.join(', ')}.`}</p>
              <Button size="sm" variant="outline" disabled={history.isFetching} onClick={() => void history.refetch()}>Retry</Button>
            </div>
          )}
          {history.data && <SittingsList key={`${scope.actorId}:${scope.studentId}`} scope={scope} rows={history.data.rows} />}
        </>
      )}
    </section>
  );
}

function SittingsList({ rows, scope }: { rows: TeacherPracticeSitting[]; scope: StudentSubjectScope }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['value']>('all');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [expanded, setExpanded] = useState<string | null>(null);
  const filtered = filter === 'all' ? rows : rows.filter((row) => row.kind === filter);

  return (
    <div className="space-y-3">
      <div role="group" aria-label="Filter sittings" className="flex flex-wrap gap-1.5">
        {FILTERS.map(({ value, label }) => (
          <button key={value} type="button" aria-pressed={filter === value}
            onClick={() => { setFilter(value); setExpanded(null); setLimit(PAGE_SIZE); }}
            className={cn('min-h-10 rounded-md border px-3 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black', filter === value
              ? 'border-black bg-black text-white'
              : 'border-black/15 bg-white/55 text-black/75 hover:bg-white')}>
            {label}
          </button>
        ))}
      </div>
      {filtered.length === 0 ? (
        <p className="rounded-lg border border-black/10 bg-white/35 p-4 text-sm text-black/60">
          {filter === 'all' ? 'No completed sittings in the available records.' : `No ${FILTERS.find((item) => item.value === filter)?.label} in the available records.`}
        </p>
      ) : (
        <ul className="min-w-0 divide-y divide-black/10 rounded-xl border border-black/10 bg-white/60">
          {filtered.slice(0, limit).map((sitting) => {
            const id = `${sitting.kind}-${sitting.id}`;
            const open = expanded === id;
            return (
              <li key={id}>
                <button type="button" aria-expanded={open} aria-controls={`${id}-results`}
                  onClick={() => setExpanded(open ? null : id)}
                  className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 rounded-md px-3 py-3.5 text-left hover:bg-black/[0.035] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:px-4">
                  <span>
                    <span className="block text-sm font-semibold text-black">
                      {sitting.kind === 'test' ? `PrepTest ${sitting.pt}` : `PT${sitting.pt} · Section ${sitting.section}`}
                    </span>
                    <span className="mt-0.5 block text-xs text-black/60">
                      {sitting.kind === 'test' ? 'Full practice test' : sitting.kind === 'lr' ? 'Logical Reasoning' : 'Reading Comprehension'}
                      {' · '}
                      <time dateTime={sitting.date}>{dateLabel(sitting.date)}</time>
                    </span>
                  </span>
                  <span className="col-start-1 row-start-2 text-xs font-semibold tabular-nums text-black/75 sm:col-start-2 sm:row-start-1">
                    <SittingScore sitting={sitting} />
                  </span>
                  <ChevronDown className={cn('col-start-2 row-span-2 row-start-1 h-4 w-4 text-black/65 sm:col-start-3 sm:row-span-1', open && 'rotate-180')} aria-hidden="true" />
                </button>
                <div id={`${id}-results`} hidden={!open}>
                  {open && <div className="space-y-3 border-t border-black/10 bg-black/[0.025] p-3 sm:p-4">
                    <SittingDetail sitting={sitting} scope={scope} />
                  </div>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {filtered.length > limit && (
        <Button variant="outline" onClick={() => setLimit(limit + PAGE_SIZE)}>Show more sittings</Button>
      )}
    </div>
  );
}

function SittingScore({ sitting }: { sitting: TeacherPracticeSitting }) {
  if (sitting.kind === 'rc' && sitting.seal?.review_state === 'pending') return 'Blind review pending';
  const raw = rawScore(sitting.correct, sitting.total);
  if (sitting.kind === 'test' && sitting.scaled !== null) {
    return <>{sitting.scaled} {sitting.estimated ? 'estimated' : 'scaled'} · {raw}</>;
  }
  if (sitting.kind === 'lr' && sitting.row.brUsed && sitting.row.brScore !== null) {
    return <>{raw} · {sitting.row.brScore}/{sitting.total} blind review</>;
  }
  return raw;
}

function SittingDetail({ sitting, scope }: { sitting: TeacherPracticeSitting; scope: StudentSubjectScope }) {
  if (sitting.kind === 'test') return <TestDetail sitting={sitting} scope={scope} />;
  if (sitting.kind === 'rc') return <RcDetail sitting={sitting} scope={scope} />;
  return (
    <>
      <p className="text-sm text-black/65">
        {sitting.row.totalTimeMs > 0 && <>{formatDurationMs(sitting.row.totalTimeMs)} · </>}
        {sitting.row.brUsed ? 'Blind review completed' : 'No saved blind review'}
        {sitting.row.predictedScore != null && <> · Predicted {sitting.row.predictedScore}/{sitting.total}</>}
      </p>
      <QuestionTable questions={teacherLrQuestions(sitting.row)} />
    </>
  );
}

function TestDetail({ sitting, scope }: { sitting: Extract<TeacherPracticeSitting, { kind: 'test' }>; scope: StudentSubjectScope }) {
  const review = useQuery({
    queryKey: ['teacher-preptest-review', scope.actorId, scope.studentId, sitting.id],
    queryFn: () => loadTeacherTestQuestions(scope, sitting),
  });

  return (
    <>
      <h3 className="text-sm font-semibold text-black">Section breakdown</h3>
      {sitting.run.legs.length === 0 && <p className="text-sm text-black/60">No section breakdown was saved.</p>}
      {sitting.run.legs.map((leg, index) => {
        const questions = review.data?.find((result) => result.legIndex === index)?.questions ?? [];
        const scored = !!leg.completedAt || typeof leg.correct === 'number';
        return (
          <details key={index} className="rounded-lg border border-black/10 bg-white/65">
            <summary className="cursor-pointer rounded-lg px-3 py-3 text-sm font-semibold text-black/80 focus-visible:outline focus-visible:outline-2">
              Section {index + 1} · {legLabel(leg)} <span className="font-normal text-black/65">· {scored ? rawScore(leg.correct, leg.questionCount) : 'Unfinished'}</span>
            </summary>
            <div className="border-t border-black/10 p-3">
              {review.isPending ? <p role="status" className="text-sm text-black/60">Loading question results…</p>
                : review.isError ? <DetailError retry={() => void review.refetch()} />
                : <QuestionTable questions={questions} />}
            </div>
          </details>
        );
      })}
    </>
  );
}

function RcDetail({ sitting, scope }: { sitting: Extract<TeacherPracticeSitting, { kind: 'rc' }>; scope: StudentSubjectScope }) {
  const status = sitting.seal?.review_state;
  const review = useQuery({
    queryKey: ['teacher-rc-section-review', scope.actorId, scope.studentId, sitting.id],
    queryFn: () => loadTeacherRcQuestions(sitting),
    enabled: status !== 'pending',
  });
  if (status === 'pending') return <p className="text-sm text-black/65">Answers and scores open after the student finishes blind review or skips it when allowed.</p>;
  const time = sitting.seal?.elapsed_ms;
  const blindScore = status === 'completed' && review.data?.length && sitting.correct !== null && review.data.length === sitting.total
    ? review.data.filter((question) => question.blindReviewAnswer ? question.blindReviewAnswer === question.correctAnswer : question.correct === true).length
    : null;

  return (
    <>
      <p className="text-sm text-black/65">
        {!!time && <>{formatDurationMs(time)} · </>}
        {status === 'completed' ? 'Blind review completed' : status === 'skipped' ? 'Blind review skipped' : 'No saved blind review'}
        {blindScore !== null && <> · {rawScore(blindScore, sitting.total)}</>}
      </p>
      {review.isPending ? <p role="status" className="text-sm text-black/60">Loading question results…</p>
        : review.isError ? <DetailError retry={() => void review.refetch()} />
        : <QuestionTable questions={review.data ?? []} />}
    </>
  );
}

function DetailError({ retry }: { retry: () => void }) {
  return <p role="alert" className="text-sm text-black/70">Question results could not be loaded. <button type="button" onClick={retry} className="min-h-10 font-semibold underline">Retry</button></p>;
}

function QuestionTable({ questions }: { questions: TeacherQuestion[] }) {
  const [missesOnly, setMissesOnly] = useState(false);
  if (questions.length === 0) return <p className="text-sm text-black/60">No question-by-question results were saved for this section.</p>;
  const hasReview = questions.some((question) => question.blindReviewAnswer !== null);
  const visible = missesOnly ? questions.filter((question) => question.correct === false || question.selected === null) : questions;

  return (
    <div className="space-y-2">
      <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-sm font-medium text-black/75">
        <input type="checkbox" checked={missesOnly} onChange={(event) => setMissesOnly(event.target.checked)} className="h-4 w-4 accent-black" />
        Missed and unanswered only
      </label>
      {visible.length === 0 ? <p className="text-sm text-black/65">No missed or unanswered questions.</p> : (
        <ol aria-label="Question results" className="divide-y divide-black/10 rounded-lg border border-black/10 bg-white/70">
          {visible.map((question) => <QuestionRow key={question.id} question={question} hasReview={hasReview} />)}
        </ol>
      )}
    </div>
  );
}

function QuestionRow({ question, hasReview }: { question: TeacherQuestion; hasReview: boolean }) {
  const outcome = question.selected === null ? 'Unanswered' : question.correct === true ? 'Correct' : question.correct === false ? 'Missed' : 'Answer saved';
  return (
    <li className="grid gap-2 p-3 text-sm text-black/80 lg:grid-cols-[minmax(9rem,1fr)_minmax(14rem,1fr)] lg:items-start">
      <div>
        <span className="font-semibold text-black">Q{question.number} · {outcome}</span>
        <span className="mt-0.5 block text-xs text-black/60">
          {[question.type, question.flagged ? 'Flagged' : '', question.timeMs === null ? '' : formatDurationMs(question.timeMs)].filter(Boolean).join(' · ')}
        </span>
      </div>
      <dl className={cn('grid gap-x-2 gap-y-1 text-xs text-black/65', hasReview ? 'grid-cols-3' : 'grid-cols-2')}>
        <Answer label="First answer">{question.selected ?? '—'}</Answer>
        <Answer label="Correct answer">{question.correctAnswer}</Answer>
        {hasReview && <Answer label="Blind review">{question.blindReviewAnswer ?? '—'}</Answer>}
      </dl>
      {question.rationale && (
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-black/75 lg:col-span-2">
          <strong className="font-medium">Review note</strong> · {question.rationale}
        </p>
      )}
    </li>
  );
}

function Answer({ label, children }: { label: string; children: ReactNode }) {
  return <div><dt>{label}</dt><dd className="mt-0.5 font-semibold text-black">{children}</dd></div>;
}
