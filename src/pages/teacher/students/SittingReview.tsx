import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, X } from "lucide-react";
import SectionReviewWalk from "@/components/drill/SectionReviewWalk";
import { sectionHistoryToWalkSession } from "@/components/section-report/sectionWalkAdapter";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { loadSittingReview, partScore, partTitle, type SittingPart, type SittingQuestion } from "@/lib/sittingReview";
import type { Sitting } from "@/lib/studentAnalytics";
import type { BlindReviewResult } from "@/types/drill";
import type { SectionQuestionStat } from "@/lib/sectionHistorySave";
import AnalyticsQuestionReview, { type AnalyticsReviewTarget } from "./AnalyticsQuestionReview";

/**
 * One PrepTest or section, question by question: every section, every
 * question, what was picked and what was credited. Opening an LR question
 * starts a walk through every LR question in the sitting, so the arrows go
 * on to the next one. Read-only for teacher and student alike.
 */

const fmtTime = (ms: number | null) => (ms == null ? "–" : `${Math.floor(ms / 60000)}:${String(Math.round((ms % 60000) / 1000)).padStart(2, "0")}`);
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
  });
  const [onlyMissed, setOnlyMissed] = React.useState(false);
  const [walkAt, setWalkAt] = React.useState<number | null>(null);
  const [rcTarget, setRcTarget] = React.useState<AnalyticsReviewTarget | null>(null);
  const opener = React.useRef<HTMLButtonElement | null>(null);

  const walk = React.useMemo(() => {
    const questionQueue: string[] = [];
    const attempts = new Map<string, { selectedAnswer?: string | null }>();
    const savedCorrectAnswers: Record<string, string> = {};
    const savedStatsByQid: Record<string, SectionQuestionStat> = {};
    const brResults: BlindReviewResult[] = [];
    const labels = new Map<string, string>();
    for (const part of parts ?? []) {
      if (!part.row) continue;
      const data = sectionHistoryToWalkSession(part.row);
      for (const qid of data.session.questionQueue) {
        if (attempts.has(qid)) continue;
        questionQueue.push(qid);
        attempts.set(qid, data.session.attempts.get(qid) ?? {});
      }
      Object.assign(savedCorrectAnswers, data.savedCorrectAnswers);
      Object.assign(savedStatsByQid, data.savedStatsByQid);
      if (data.brResults) brResults.push(...data.brResults);
      for (const q of part.questions) labels.set(q.key, q.label);
    }
    return { session: { questionQueue, attempts }, savedCorrectAnswers, savedStatsByQid, brResults: brResults.length ? brResults : null, labels };
  }, [parts]);

  const open = (q: SittingQuestion, button: HTMLButtonElement) => {
    opener.current = button;
    if (q.rc) {
      setRcTarget({ kind: "rc", label: q.label, questionId: q.rc.questionId, passageId: q.rc.passageId, selectedAnswer: q.answer });
      return;
    }
    const index = walk.session.questionQueue.indexOf(q.key);
    if (index >= 0) setWalkAt(index);
  };

  const released = (parts ?? []).filter((p) => p.status === "released");
  const totals = released.reduce((acc, p) => { const s = partScore(p); return { correct: acc.correct + s.correct, total: acc.total + s.total }; }, { correct: 0, total: 0 });
  const missedCount = totals.total - totals.correct;

  return (
    <div className="space-y-6" aria-label={`${sitting.title} review`}>
      <button type="button" onClick={onBack}
        className="inline-flex min-h-10 items-center gap-2 rounded-lg text-sm font-semibold text-slate-700 hover:text-slate-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
        <ArrowLeft className="h-4 w-4" aria-hidden />{backLabel}
      </button>

      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-black/10 pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{sitting.subtitle} review</p>
          <h3 className="mt-1 font-serif text-4xl font-semibold text-slate-900">{sitting.title}</h3>
          <p className="mt-1 text-sm text-slate-600">{fmtLong(sitting.date)}</p>
        </div>
        <dl className="flex gap-8 text-sm">
          {sitting.score && (
            <div><dt className="text-slate-500">{sitting.score.kind === "scaled" ? "Score" : "First answers"}</dt>
              <dd className="font-serif text-3xl text-slate-900">{sitting.score.kind === "scaled" ? sitting.score.value : `${sitting.score.value}%`}</dd></div>
          )}
          {totals.total > 0 && (
            <div><dt className="text-slate-500">Right</dt>
              <dd className="font-serif text-3xl text-slate-900">{totals.correct}<span className="text-lg text-slate-500">/{totals.total}</span></dd></div>
          )}
          {sitting.br && (
            <div><dt className="text-slate-500">Blind review</dt><dd className="font-serif text-3xl text-slate-900">{sitting.br.value}%</dd></div>
          )}
        </dl>
      </header>

      {isLoading ? <p role="status" className="py-10 text-sm text-slate-600">Loading {sitting.title}…</p>
        : error ? <p role="alert" className="py-10 text-sm text-red-700">{sitting.title} could not be loaded. <button type="button" className="font-semibold underline" onClick={() => void refetch()}>Try again</button></p>
        : !parts?.length ? <p role="status" className="py-10 text-sm text-slate-600">No saved questions for {sitting.title}.</p>
        : (
          <div className="grid gap-8 lg:grid-cols-[15rem_minmax(0,1fr)]">
            <nav aria-label="Sections" className="lg:sticky lg:top-6 lg:self-start">
              <ul className="divide-y divide-black/10 border-y border-black/10">
                {parts.map((part) => {
                  const { correct, total } = partScore(part);
                  return (
                    <li key={part.id}>
                      <a href={`#part-${part.id}`} className="flex items-baseline justify-between gap-3 py-3 text-sm hover:text-slate-950">
                        <span className="font-medium text-slate-800">{partTitle(part)}</span>
                        <span className="shrink-0 tabular-nums text-slate-600">{part.status === "released" ? `${correct}/${total}` : "–"}</span>
                      </a>
                    </li>
                  );
                })}
              </ul>
              <div className="mt-4 inline-flex rounded-lg border border-black/15 p-0.5 text-sm" role="group" aria-label="Show">
                {([[false, "All"], [true, `Missed (${missedCount})`]] as const).map(([value, label]) => (
                  <button key={label} type="button" aria-pressed={onlyMissed === value} onClick={() => setOnlyMissed(value)}
                    className={cn("min-h-9 rounded-md px-3 font-semibold", onlyMissed === value ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-100")}>
                    {label}
                  </button>
                ))}
              </div>
            </nav>

            <div className="space-y-8">
              {parts.map((part) => (
                <PartTable key={part.id} part={part} onlyMissed={onlyMissed} self={self} onOpen={open} />
              ))}
            </div>
          </div>
        )}

      {walkAt !== null && (
        <Dialog open onOpenChange={(o) => { if (!o) setWalkAt(null); }}>
          <DialogContent aria-describedby={undefined}
            onCloseAutoFocus={(event) => { event.preventDefault(); opener.current?.focus(); }}
            className="inset-0 block h-dvh w-full max-w-none translate-x-0 translate-y-0 overflow-y-auto border-0 p-0 sm:rounded-none [&>button]:hidden">
            <DialogTitle className="sr-only">Review {sitting.title}</DialogTitle>
            <SectionReviewWalk session={walk.session} brResults={walk.brResults} savedCorrectAnswers={walk.savedCorrectAnswers}
              savedStatsByQid={walk.savedStatsByQid} variant="drill" initialTab="actual" initialIndex={walkAt} notepadEnabled={false}
              backLabel={`Back to ${sitting.title}`} onBack={() => setWalkAt(null)}
              headerExtras={(qid) => <span className="text-sm font-semibold text-slate-800">{walk.labels.get(qid) ?? ""}</span>} />
          </DialogContent>
        </Dialog>
      )}
      {rcTarget && <AnalyticsQuestionReview target={rcTarget} onClose={() => setRcTarget(null)} returnFocus={() => opener.current?.focus()} />}
    </div>
  );
}

function PartTable({ part, onlyMissed, self, onOpen }: {
  part: SittingPart;
  onlyMissed: boolean;
  self: boolean;
  onOpen: (q: SittingQuestion, button: HTMLButtonElement) => void;
}) {
  const { correct, total } = partScore(part);
  const rows = onlyMissed ? part.questions.filter((q) => !q.correct) : part.questions;
  return (
    <section id={`part-${part.id}`} aria-label={partTitle(part)} className="scroll-mt-6">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="font-serif text-2xl font-semibold text-slate-900">{partTitle(part)}</h4>
        {part.status === "released" && <p className="text-sm text-slate-600">{correct} of {total} right on first answer</p>}
      </div>
      {part.status === "sealed" ? (
        <p className="rounded-xl border border-black/10 bg-white px-5 py-6 text-sm text-slate-600">
          {part.sealedReason === "blind-review"
            ? `Answers open once ${self ? "your" : "the"} blind review of this section is done.`
            : "Answers open once the whole PrepTest is finished."}
        </p>
      ) : part.status === "missing" ? (
        <p className="rounded-xl border border-black/10 bg-white px-5 py-6 text-sm text-slate-600">This section has no saved answers to show.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-black/10 bg-white">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-black/10 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                <th scope="col" className="w-16 px-4 py-3">Q</th>
                <th scope="col" className="px-3 py-3">Question type</th>
                <th scope="col" className="w-36 px-3 py-3">{self ? "Your answer" : "Answer"}</th>
                <th scope="col" className="w-20 px-3 py-3">Time</th>
                <th scope="col" className="w-24 px-4 py-3 text-right"><span className="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-600">No missed questions in this section.</td></tr>}
              {rows.map((q) => (
                <tr key={q.key} className={cn("border-b border-black/5 last:border-0", q.correct === false && "bg-red-50/40")}>
                  <td className="px-4 py-2.5 font-semibold tabular-nums text-slate-800">{q.qnum || "–"}</td>
                  <td className="px-3 py-2.5 text-slate-700">{q.qtype ?? "–"}</td>
                  <td className="px-3 py-2.5">
                    {q.correct == null ? <span className="text-slate-500">–</span>
                      : q.correct ? <span className="inline-flex items-center gap-1 font-semibold text-emerald-700"><Check className="h-4 w-4" aria-hidden />{q.answer}<span className="sr-only">, correct</span></span>
                      : <span className="inline-flex items-center gap-1"><X className="h-4 w-4 text-red-600" aria-hidden />
                          <span className="font-semibold text-red-600">{q.answer ?? "Blank"}</span>
                          {q.correctAnswer && <span className="text-slate-500">→ {q.correctAnswer}</span>}
                          <span className="sr-only">, missed{q.correctAnswer ? `; correct answer ${q.correctAnswer}` : ""}</span></span>}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-slate-600">{fmtTime(q.timeMs)}</td>
                  <td className="px-4 py-1.5 text-right">
                    <button type="button" aria-label={`Review ${q.label}`} onClick={(e) => onOpen(q, e.currentTarget)}
                      className="min-h-9 rounded-lg px-3 font-semibold text-sky-800 hover:bg-sky-50 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
                      Review
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
