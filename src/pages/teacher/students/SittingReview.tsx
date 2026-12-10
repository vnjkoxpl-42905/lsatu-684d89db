import { useQuery } from "@tanstack/react-query";
import { sittingInsight } from "@/components/review/reviewQueue";
import SittingHeader, { SittingSkeleton } from "@/components/review/SittingHeader";
import SittingQuestions from "@/components/review/SittingQuestions";
import { loadSittingReview, partScore, SittingUnavailableError } from "@/lib/sittingReview";
import type { Sitting } from "@/lib/studentAnalytics";

/** One PrepTest or section from Analytics: its scores, then every question. */

export default function SittingReview({ studentId, sitting, backLabel, onBack, self, takeFocus }: {
  studentId: string;
  sitting: Sitting;
  backLabel: string;
  onBack: () => void;
  /** The student reading their own work. */
  self: boolean;
  /** Opened from the list, so the list's focus and scroll need a new place. */
  takeFocus: boolean;
}) {
  const { data: parts, isLoading, error, refetch } = useQuery({
    queryKey: ["sitting-review", studentId, sitting.id],
    queryFn: () => loadSittingReview(studentId, sitting),
    retry: (count, cause) => !(cause instanceof SittingUnavailableError) && count < 2,
  });
  const totals = (parts ?? []).map(partScore)
    .reduce((sum, s) => ({ correct: sum.correct + s.correct, total: sum.total + s.total }), { correct: 0, total: 0 });

  const { score, br } = sitting;

  return (
    <div className="review-page review-panel space-y-8" aria-label={`${sitting.title} review`}>
      <SittingHeader kind={sitting.subtitle} name={sitting.title} heading="h3" takeFocus={takeFocus} date={sitting.date} backLabel={backLabel} onBack={onBack}
        score={score?.kind === "scaled" ? score.value : null}
        figures={[
          ...(score?.kind === "percent" ? [{ label: "First answers", value: `${score.value}%` }] : []),
          ...(totals.total > 0 ? [{ label: "Correct", value: totals.correct, of: totals.total }] : []),
          ...(br ? [{ label: "Blind review", value: `${br.value}%` }] : []),
        ]}
        insight={parts ? sittingInsight(parts) : null} />

      {isLoading ? <SittingSkeleton label={`Loading ${sitting.title}…`} />
        : error instanceof SittingUnavailableError ? <p role="status" className="text-sm text-foreground">{error.message}</p>
        : error ? (
          <div role="alert" className="text-sm text-foreground">
            <p>{sitting.title} could not be loaded.</p>
            <button type="button" onClick={() => void refetch()}
              className="mt-3 min-h-11 rounded-lg border border-foreground/40 px-4 font-semibold hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">Try again</button>
          </div>
        )
        : !parts?.length ? <p role="status" className="text-sm text-muted-foreground">No saved questions for {sitting.title}.</p>
        : <SittingQuestions parts={parts} title={sitting.title} self={self} backLabel={`Back to ${sitting.title}`} />}
    </div>
  );
}
