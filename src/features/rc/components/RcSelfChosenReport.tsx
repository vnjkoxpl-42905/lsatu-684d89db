import { Link } from 'react-router-dom';
import { Flag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { AssignedRcReview } from '../api/rcAssignedReview';
import type { RcSessionItem } from '../lib/rcSession';
import { isHistoricalRcGrade } from '../lib/rcHistoricalGrading';
import type { RcAttempt, RcDrillSession, RcPassage } from '../lib/rcTypes';

interface Props {
  session: RcDrillSession;
  passages: RcPassage[];
  items: RcSessionItem[];
  attempts: ReadonlyMap<number, RcAttempt>;
  review: AssignedRcReview | null;
  returnTo: string;
}

function duration(ms: number) {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function RcSelfChosenReport({ session, passages, items, attempts, review, returnTo }: Props) {
  const reviewed = new Map(review?.answers.map(answer => [answer.questionId, answer.letter]));
  const groups = passages.map((passage, passageIndex) => {
    const rows = items.filter(item => item.passageIndex === passageIndex).map(item => {
      const attempt = attempts.get(item.question.questionId);
      const timed = attempt?.selected ?? null;
      const revised = reviewed.get(item.question.questionId) ?? null;
      return { item, attempt, timed, revised, changed: !!review && timed !== revised };
    });
    return {
      passage, rows,
      timedCorrect: rows.filter(row => row.attempt?.isCorrect === true).length,
      reviewedCorrect: rows.filter(row => row.revised === row.item.question.correctAnswer).length,
      changed: rows.filter(row => row.changed).length,
      timeMs: rows.reduce((sum, row) => sum + (row.attempt?.timeMs ?? 0), 0),
    };
  });
  const changed = groups.reduce((sum, group) => sum + group.changed, 0);
  const historical = items.some(({ question }) => {
    const attempt = attempts.get(question.questionId);
    return attempt && isHistoricalRcGrade(question.questionId, question.correctAnswer, attempt.selected, attempt.isCorrect);
  });
  return (
    <main className="min-h-screen bg-[#fefdfc] text-foreground">
      <div className="mx-auto max-w-4xl space-y-7 px-4 py-6 sm:px-8 sm:py-10">
        <header className="space-y-3">
          <Link to={returnTo} className="text-sm font-medium text-primary hover:underline">Back to Practice</Link>
          <h1 className="text-3xl font-semibold tracking-tight">RC section results</h1>
          {passages[0] && <p className="text-muted-foreground">PrepTest {passages[0].preptest} · Section {passages[0].section}</p>}
          <dl className="flex flex-wrap gap-x-10 gap-y-3 rounded-lg border bg-white p-4">
            <div><dt className="text-sm text-muted-foreground">Timed score</dt><dd className="text-2xl font-semibold tabular-nums">{groups.reduce((sum, group) => sum + group.timedCorrect, 0)} / {items.length}</dd></div>
            {review && <div><dt className="text-sm text-muted-foreground">Blind review score</dt><dd className="text-2xl font-semibold tabular-nums">{groups.reduce((sum, group) => sum + group.reviewedCorrect, 0)} / {items.length}</dd></div>}
            {review && <div><dt className="text-sm text-muted-foreground">Answers changed</dt><dd className="text-2xl font-semibold tabular-nums">{changed}</dd></div>}
          </dl>
          {historical && <p className="text-sm text-muted-foreground">Your timed score uses the answer key from your sitting. The credited column shows the current key.</p>}
        </header>
        {groups.map(({ passage, rows, timedCorrect, reviewedCorrect, timeMs }, index) => (
          <section key={passage.passageId} aria-labelledby={`passage-${passage.passageId}`} className="space-y-2">
            <h2 id={`passage-${passage.passageId}`} className="text-xl font-semibold">Passage {index + 1}{passage.title && <span className="font-normal"> · {passage.title}</span>}</h2>
            <p className="text-sm text-muted-foreground">
              Timed {timedCorrect}/{rows.length}{review && ` · Reviewed ${reviewedCorrect}/${rows.length}`} · {duration(timeMs)} recorded
            </p>
            <table className="w-full border-collapse text-left text-sm">
              <caption className="sr-only">Answers for passage {index + 1}</caption>
              <thead className="border-y text-muted-foreground"><tr>
                <th scope="col" className="py-2">Question</th><th scope="col">Timed</th>
                {review && <th scope="col">Reviewed</th>}<th scope="col">Credited</th>
              </tr></thead>
              <tbody>{rows.map(({ item, attempt, timed, revised, changed: rowChanged }) => (
                <tr key={item.question.questionId} className="border-b">
                  <th scope="row" className="py-2 font-medium">
                    <Link className="inline-block py-1 text-primary underline-offset-2 hover:underline" to={`/rc/drill?sessionId=${encodeURIComponent(session.id)}&review=1&q=${item.question.questionId}`}>Q{item.number}</Link>
                    {attempt?.flagged && <Flag className="ml-1 inline h-3 w-3" role="img" aria-label="Flagged" />}
                  </th>
                  <td>{timed ?? 'Blank'}</td>
                  {review && <td>{revised ?? 'Blank'}{rowChanged && <span className="ml-1 inline-block rounded bg-accent px-1.5 text-xs font-medium">Changed</span>}</td>}
                  <td>{item.question.correctAnswer}</td>
                </tr>
              ))}</tbody>
            </table>
          </section>
        ))}
        <Button asChild variant="outline"><Link to={`/rc/drill?sessionId=${encodeURIComponent(session.id)}&review=1`}>Review all questions</Link></Button>
      </div>
    </main>
  );
}
