import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { formatDurationMs } from '@/lib/drillHistory';
import { CATEGORY_LABEL, listQuestions, type SectionAnalysis } from '@/lib/sectionAnalysis';
import { cleanReportText, findingQuestions, visibleNotRun } from './reportCopy';
import { selectSectionDiagnosis } from './sectionReportModel';

interface SectionDiagnosisBlockProps {
  analysis: SectionAnalysis | null;
  analysisSource?: 'first-pass' | 'blind-review' | null;
  brUsed?: boolean;
  /** Compact mode for inline expansion inside SectionHistoryList. */
  compact?: boolean;
}

const DIMENSIONS: Array<{ key: string; title: string }> = [
  { key: 'qtype', title: 'By question type' },
  { key: 'family', title: 'By process' },
  { key: 'reasoning', title: 'By reasoning' },
  { key: 'feature', title: 'By question feature' },
  { key: 'difficulty', title: 'By difficulty' },
];

/** The diagnosis on the student's own report: what cost points, what to do, then the tables on request. */
function FullDiagnosis({ analysis: a, label }: { analysis: SectionAnalysis; label: string | null }) {
  const tables = DIMENSIONS
    .map(({ key, title }) => ({ key, title, rows: (a.breakdowns ?? []).filter((b) => b.dimension === key) }))
    .filter(({ rows }) => rows.length > 0);
  const notCovered = visibleNotRun(a.notRun);
  return (
    <section aria-label="What cost you points" className="review-card px-5 py-6 sm:px-7 sm:py-7">
      {label && <p className="text-[13px] text-muted-foreground">{label}</p>}
      <h2 className="review-serif mt-1 max-w-[46ch] text-balance text-2xl font-medium leading-snug sm:text-[1.75rem]">{cleanReportText(a.headline)}</h2>

      {(a.categories.length > 0 || a.findings.length > 0) && (
        <ul className="mt-6">
          {a.categories.map((c) => {
            const rawInsight = a.biggestInsights?.find((i) => i.category === c.category)?.insight;
            const insight = rawInsight ? cleanReportText(rawInsight) : undefined;
            const questions = listQuestions(c.qnums);
            return (
              <li key={c.category} className="review-finding">
                <div>
                  <p className="font-semibold">{CATEGORY_LABEL[c.category] ?? c.category}</p>
                  <p className="mt-0.5 text-[13px] tabular-nums text-muted-foreground">{c.qnums.length} missed · {c.percentOfMisses}% of misses</p>
                </div>
                <div className="max-w-[66ch] space-y-1.5">
                  {/* An insight that opens with the same questions already names them. */}
                  {!insight?.startsWith(`${questions},`) && <p className="text-muted-foreground">{questions}</p>}
                  {insight && <p>{insight}</p>}
                  {c.prescription && <p className="text-muted-foreground">{cleanReportText(c.prescription)}</p>}
                </div>
              </li>
            );
          })}
          {a.findings.map((f) => {
            const questions = findingQuestions(f.qnums, f.detail);
            return (
              <li key={`${f.rule}-${f.headline}`} className="review-finding">
                <p className="font-semibold">{cleanReportText(f.headline)}</p>
                <div className="max-w-[66ch] space-y-1.5">
                  <p>{cleanReportText(f.detail)}</p>
                  <p className="text-muted-foreground">{cleanReportText(f.prescription)}</p>
                  {questions && <p className="text-[13px] text-muted-foreground">{questions}</p>}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {tables.length > 0 && (
        <details className="review-tables">
          <summary>Full breakdown</summary>
          <div className="space-y-8 pt-4">
            {tables.map(({ key, title, rows }) => {
              const paced = rows.some((b) => b.paceRatio !== null);
              const reviewed = rows.some((b) => b.recoveredInBlindReview || b.stuckAfterBlindReview);
              return (
                <div key={key} className="overflow-x-auto">
                  <table className="w-full min-w-[30rem] text-sm tabular-nums [&_td]:py-2.5 [&_td]:pr-4 [&_th]:py-2 [&_th]:pr-4 [&_th]:text-left [&_th]:font-medium">
                    <thead className="text-[13px] text-muted-foreground">
                      <tr>
                        <th scope="col" className="w-2/5 !text-sm !font-semibold text-foreground">{title}</th>
                        <th scope="col">Right</th>
                        <th scope="col">Typical time</th>
                        {paced && <th scope="col">Against your pace</th>}
                        {reviewed && <th scope="col">In blind review</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((b) => (
                        <tr key={b.key} className="border-t border-border">
                          <td>{b.key}</td>
                          <td className={b.accuracyPercent < 60 ? 'review-wrong font-semibold' : undefined}>{b.correct} of {b.attempted}</td>
                          <td className="text-muted-foreground">{formatDurationMs(b.medianTimeMs)}</td>
                          {paced && <td className="text-muted-foreground">{b.paceRatio === null ? '' : `${b.paceRatio}x`}</td>}
                          {reviewed && (
                            <td className="text-muted-foreground">
                              {b.recoveredInBlindReview || b.stuckAfterBlindReview
                                ? `${b.recoveredInBlindReview} fixed, ${b.stuckAfterBlindReview} still missed`
                                : ''}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            })}
          </div>
        </details>
      )}

      {notCovered.length > 0 && (
        <div className="mt-5 text-[13px] text-muted-foreground">
          {notCovered.map((n) => <p key={n}>{n}</p>)}
        </div>
      )}
    </section>
  );
}

/**
 * Renders the stored section diagnosis with an explicit label saying which
 * version it is (first-pass vs blind review). Used on the section report, the
 * history list, and the teacher panel.
 */
export function SectionDiagnosisBlock({
  analysis,
  analysisSource,
  brUsed,
  compact = false,
}: SectionDiagnosisBlockProps) {
  const selected = selectSectionDiagnosis({ analysis, analysisSource, brUsed });
  const a = selected.analysis;

  if (!a) {
    if (compact) {
      return (
        <p className="px-4 pb-4 text-xs text-muted-foreground">
          No report was written for this sitting. It was sat before the analysis existed.
        </p>
      );
    }
    return null;
  }

  if (!compact) return <FullDiagnosis analysis={a} label={selected.label} />;

  return (
    <div className="space-y-5 border-t border-border bg-muted/20 px-4 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-foreground">
          {cleanReportText(a.headline)}
        </p>
        {selected.label && (
          <Badge variant="secondary" className="text-xs font-medium">
            {selected.label}
          </Badge>
        )}
      </div>

      {a.categories.length > 0 && (
        <div className="space-y-2">
          {a.categories.map((c) => {
            const rawInsight = a.biggestInsights?.find((i) => i.category === c.category)?.insight;
            const insight = rawInsight ? cleanReportText(rawInsight) : undefined;
            const questions = listQuestions(c.qnums);
            // An insight that opens with the same questions already names them.
            const showQuestions = !insight?.startsWith(`${questions},`);
            return (
              <div key={c.category} className="rounded-lg border border-border bg-background/60 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-foreground">
                  {CATEGORY_LABEL[c.category] ?? c.category} · {c.qnums.length} ({c.percentOfMisses}%)
                </p>
                {showQuestions && <p className="mt-0.5 text-xs text-muted-foreground">{questions}</p>}
                {insight && <p className="mt-1 text-xs text-foreground">{insight}</p>}
                {c.prescription && (
                  <p className="mt-1 text-xs text-muted-foreground">{cleanReportText(c.prescription)}</p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* B6: no rule codes on the page (they stay on `rule`), and the questions
          are listed only when the finding's own words have not named them. */}
      {a.findings.map((f) => {
        const questions = findingQuestions(f.qnums, f.detail);
        return (
          <div key={`${f.rule}-${f.headline}`} className="space-y-1">
            <p className="text-xs font-semibold text-foreground">{cleanReportText(f.headline)}</p>
            <p className="text-xs text-muted-foreground">{cleanReportText(f.detail)}</p>
            <p className="text-xs text-muted-foreground">{cleanReportText(f.prescription)}</p>
            {questions && (
              <p className="text-[11px] text-muted-foreground/80">{questions}</p>
            )}
          </div>
        );
      })}

      {(a.breakdowns?.length ?? 0) > 0 &&
        DIMENSIONS.map(({ key, title }) => {
          const slice = (a.breakdowns ?? []).filter((b) => b.dimension === key);
          if (slice.length === 0) return null;
          return (
            <div key={key} className="space-y-1">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                {title}
              </p>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[28rem] text-xs">
                  <thead className="text-muted-foreground">
                    <tr>
                      <th className="py-1 pr-3 text-left font-medium">Slice</th>
                      <th className="py-1 pr-3 text-left font-medium">Score</th>
                      <th className="py-1 pr-3 text-left font-medium">Rate</th>
                      <th className="py-1 pr-3 text-left font-medium">Median</th>
                      <th className="py-1 pr-3 text-left font-medium">vs pace</th>
                      <th className="py-1 text-left font-medium">Review</th>
                    </tr>
                  </thead>
                  <tbody>
                    {slice.map((b) => (
                      <tr key={b.key} className="border-t border-border/60">
                        <td className="py-1 pr-3 text-foreground">{b.key}</td>
                        <td className="py-1 pr-3 tabular-nums text-muted-foreground">
                          {b.correct}/{b.attempted}
                        </td>
                        <td
                          className={cn(
                            'py-1 pr-3 tabular-nums',
                            b.accuracyPercent < 60 ? 'text-destructive' : 'text-foreground',
                          )}
                        >
                          {b.accuracyPercent}%
                        </td>
                        <td className="py-1 pr-3 tabular-nums text-muted-foreground">
                          {formatDurationMs(b.medianTimeMs)}
                        </td>
                        <td className="py-1 pr-3 tabular-nums text-muted-foreground">
                          {b.paceRatio === null ? '' : `${b.paceRatio}x`}
                        </td>
                        <td className="py-1 tabular-nums text-muted-foreground">
                          {b.recoveredInBlindReview || b.stuckAfterBlindReview
                            ? `${b.recoveredInBlindReview} back · ${b.stuckAfterBlindReview} stuck`
                            : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}

      {visibleNotRun(a.notRun).length > 0 && (
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            Not covered
          </p>
          {visibleNotRun(a.notRun).map((n) => (
            <p key={n} className="text-[11px] text-muted-foreground">
              {n}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
