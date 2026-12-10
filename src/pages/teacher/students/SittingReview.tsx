import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import SittingQuestions from "@/components/review/SittingQuestions";
import { loadSittingReview, partScore, SittingUnavailableError } from "@/lib/sittingReview";
import type { Sitting } from "@/lib/studentAnalytics";

/** One PrepTest or section from Analytics: its scores, then every question. */

const fmtLong = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric", year: "numeric" });

export default function SittingReview({ studentId, sitting, backLabel, onBack, self }: {
  studentId: string;
  sitting: Sitting;
  backLabel: string;
  onBack: () => void;
  /** The student reading their own work. */
  self: boolean;
}) {
  const { data: parts, isLoading, error, refetch } = useQuery({
    queryKey: ["sitting-review", studentId, sitting.id],
    queryFn: () => loadSittingReview(studentId, sitting),
    retry: (count, cause) => !(cause instanceof SittingUnavailableError) && count < 2,
  });
  const totals = (parts ?? []).map(partScore)
    .reduce((sum, s) => ({ correct: sum.correct + s.correct, total: sum.total + s.total }), { correct: 0, total: 0 });

  return (
    <div className="space-y-6" aria-label={`${sitting.title} review`}>
      <button type="button" onClick={onBack}
        className="inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-semibold text-foreground hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
        <ArrowLeft className="h-4 w-4" aria-hidden />{backLabel}
      </button>

      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{sitting.subtitle} review</p>
          <h3 className="mt-1 font-serif text-4xl font-semibold text-foreground">{sitting.title}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{fmtLong(sitting.date)}</p>
        </div>
        <dl className="flex gap-8 text-sm text-foreground">
          {sitting.score && (
            <div><dt className="text-muted-foreground">{sitting.score.kind === "scaled" ? "Score" : "First answers"}</dt>
              <dd className="font-serif text-3xl">{sitting.score.kind === "scaled" ? sitting.score.value : `${sitting.score.value}%`}</dd></div>
          )}
          {totals.total > 0 && (
            <div><dt className="text-muted-foreground">Right</dt>
              <dd className="font-serif text-3xl">{totals.correct}<span className="text-lg text-muted-foreground">/{totals.total}</span></dd></div>
          )}
          {sitting.br && (
            <div><dt className="text-muted-foreground">Blind review</dt><dd className="font-serif text-3xl">{sitting.br.value}%</dd></div>
          )}
        </dl>
      </header>

      {isLoading ? <p role="status" className="py-10 text-sm text-muted-foreground">Loading {sitting.title}…</p>
        : error instanceof SittingUnavailableError ? <p role="status" className="py-10 text-sm text-foreground">{error.message}</p>
        : error ? <p role="alert" className="py-10 text-sm text-foreground">{sitting.title} could not be loaded. <button type="button" className="font-semibold underline" onClick={() => void refetch()}>Try again</button></p>
        : !parts?.length ? <p role="status" className="py-10 text-sm text-muted-foreground">No saved questions for {sitting.title}.</p>
        : <SittingQuestions parts={parts} title={sitting.title} self={self} backLabel={`Back to ${sitting.title}`} />}
    </div>
  );
}
