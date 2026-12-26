import { useEffect, useRef, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { reveal } from "./reveal";
import "./review.css";

/** The top of one finished PrepTest or section: what it was, when, and how it went. */

const fmtLong = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric", year: "numeric" });

export interface SittingFigure {
  label: string;
  value: ReactNode;
  /** The total, said after the value: 42 of 78. */
  of?: number;
}

export default function SittingHeader({ kind, name, date, score, raw, figures, insight, backLabel, onBack, heading: Heading, takeFocus = false, children }: {
  kind: string;
  name: string;
  date?: string | null;
  /** The scaled score, 120 to 180. Every one the app saves is an estimate (score_source "estimate"), so it always says so. */
  score?: number | null;
  /** One section: how many were right, out of how many, and after blind review. */
  raw?: { correct: number; total: number; reviewed?: number | null; note?: ReactNode };
  figures: SittingFigure[];
  /** Where the points went, in one line. See `sittingInsight`. */
  insight?: string | null;
  backLabel: string;
  onBack: () => void;
  /** h1 on a page of its own, h3 inside the dossier. */
  heading: "h1" | "h3";
  /** Opened in place of a list: start the reader at the top, not where the list was. */
  takeFocus?: boolean;
  /** A warning about the whole sitting. */
  children?: ReactNode;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (takeFocus) reveal(title.current, true); }, [takeFocus]);
  return (
    <div className="space-y-5">
      <button type="button" onClick={onBack}
        className="-ml-2 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-foreground hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
        <ArrowLeft className="h-4 w-4" aria-hidden />{backLabel}
      </button>
      <header className="review-head">
        <div className="review-masthead">
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">{kind}</p>
            <Heading ref={title} tabIndex={takeFocus ? -1 : undefined} className="review-head-name review-serif scroll-mt-40 outline-none">{name}</Heading>
            {date && <p className="text-sm text-muted-foreground">{fmtLong(date)}</p>}
          </div>
          {score != null
            ? <Score label="Estimated score" value={score} />
            : raw && raw.total > 0 && <Score label="First answers" value={raw.correct} of={raw.total} />}
        </div>
        <div className="review-head-facts">
          <div className="min-w-0">
            {insight && <p className="review-serif review-head-insight">{insight}</p>}
            <div className="text-sm leading-relaxed text-muted-foreground">
              {score != null ? "Based on a typical LSAT curve. Not an official score." : raw?.note}
            </div>
          </div>
          <dl className="review-head-figures">
            {figures.map((figure) => (
              <div key={figure.label}>
                <dt className="text-[13px] text-muted-foreground">{figure.label}</dt>
                <dd className="review-serif mt-0.5 text-2xl font-medium">
                  {figure.value}
                  {figure.of !== undefined && <span className="text-base font-normal text-muted-foreground"> of {figure.of}</span>}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        {children && <div className="mt-5 border-t border-border pt-4 text-sm leading-relaxed">{children}</div>}
      </header>
    </div>
  );
}

function Score({ label, value, of }: { label: string; value: number; of?: number }) {
  return (
    <div className="review-head-score">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="flex items-baseline gap-3">
        <span className="review-score-value review-serif">{value}</span>
        {of !== undefined && <span className="review-serif text-2xl text-muted-foreground">{" "}of {of}</span>}
      </p>
    </div>
  );
}

/** Stands in for the question list while it loads, at the size the list will be. */
export function SittingSkeleton({ label }: { label: string }) {
  const bar = "rounded bg-foreground/10 motion-safe:animate-pulse";
  return (
    <div role="status" className="space-y-10">
      <span className="sr-only">{label}</span>
      <div aria-hidden className="review-card space-y-8 px-5 py-6 sm:px-7">
        <div className={`h-8 w-52 max-w-full ${bar}`} />
        {[0, 1, 2].map((i) => <div key={i} className={`h-20 ${bar}`} />)}
      </div>
      <div aria-hidden className="space-y-3">
        {Array.from({ length: 8 }, (_, i) => <div key={i} className={`h-11 ${bar}`} />)}
      </div>
    </div>
  );
}
