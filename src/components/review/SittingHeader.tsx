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

export default function SittingHeader({ kind, name, date, score, raw, figures, backLabel, onBack, heading: Heading, takeFocus = false, children }: {
  kind: string;
  name: string;
  date?: string | null;
  /** The scaled score, 120 to 180. Every one the app saves is an estimate (score_source "estimate"), so it always says so. */
  score?: number | null;
  /** One section: how many were right, out of how many, and after blind review. */
  raw?: { correct: number; total: number; reviewed?: number | null; note?: ReactNode };
  figures: SittingFigure[];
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
      <header className="review-hero">
        <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-5">
          <div className="min-w-0">
            <p className="review-hero-quiet text-sm">{kind}</p>
            <Heading ref={title} tabIndex={takeFocus ? -1 : undefined} className="review-hero-name review-serif mt-1 scroll-mt-40 outline-none">{name}</Heading>
            {date && <p className="review-hero-quiet mt-1 text-sm">{fmtLong(date)}</p>}
          </div>
          <dl className="flex flex-wrap gap-x-10 gap-y-4 text-sm sm:text-right">
            {figures.map((figure) => (
              <div key={figure.label}>
                <dt className="review-hero-quiet">{figure.label}</dt>
                <dd className="mt-1">
                  <span className="review-serif review-hero-name">{figure.value}</span>
                  {figure.of !== undefined && <span className="review-hero-quiet text-base"> of {figure.of}</span>}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        {score != null && (
          <ScoreRuler label="Estimated score" value={score} from={120} to={180} major={10}
            note="Based on a typical LSAT curve. Not an official score." />
        )}
        {raw && raw.total > 0 && (
          <ScoreRuler label="First answers" value={raw.correct} of={raw.total} from={0} to={raw.total} major={5} gain={raw.reviewed} note={raw.note} />
        )}
        {children && <div className="review-hero-note mt-6 pt-4 text-sm leading-relaxed">{children}</div>}
      </header>
    </div>
  );
}

/** A score on its own scale: one tick a point, lit up to where this one landed. */
function ScoreRuler({ label, value, of, from, to, major, gain, note }: {
  label: string;
  value: number;
  of?: number;
  from: number;
  to: number;
  /** A long, numbered tick every this many points. */
  major: number;
  /** Where blind review got to. Points won back are lit in green. */
  gain?: number | null;
  note?: ReactNode;
}) {
  const points = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const at = (point: number) => ((point - from) / (to - from)) * 100;
  return (
    <div className="review-score">
      <div className="shrink-0">
        <p className="review-hero-quiet text-sm">{label}</p>
        <p className="flex items-baseline gap-2.5">
          <span className="review-score-value review-serif">{value}</span>
          {of !== undefined && <span className="review-hero-quiet text-lg">{" "}of {of}</span>}
        </p>
      </div>
      <div className="min-w-0 flex-1">
        <div aria-hidden>
          <div className="review-ruler">
            {points.map((point) => (
              <i key={point} data-major={(point - from) % major === 0 || undefined} data-lit={point <= value || undefined}
                data-gain={(gain != null && point > value && point <= gain) || undefined} data-here={point === value || undefined} />
            ))}
          </div>
          <div className="review-ruler-labels">
            {points.filter((point) => (point - from) % major === 0).map((point) => (
              <span key={point} style={{ left: `${at(point)}%`, transform: `translateX(-${at(point)}%)` }}>{point}</span>
            ))}
          </div>
        </div>
        {note && <div className="review-hero-quiet mt-3 text-[13px] leading-relaxed">{note}</div>}
      </div>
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
