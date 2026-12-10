import { useEffect, useRef, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { reveal } from "./reveal";
import "./review.css";

/** The top of one finished PrepTest or section: what it was, when, and how it went. */

const fmtLong = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric", year: "numeric" });

export interface SittingFigure {
  label: string;
  value: ReactNode;
  /** The total, said under the value: 42, of 78 questions. */
  of?: number;
  /** What the reader must know about this figure, kept under the figure itself. */
  note?: string;
}

/** Every scaled score the app saves is a typical-curve estimate (score_source "estimate"), so it always says so. */
export const estimatedScore = (value: number): SittingFigure =>
  ({ label: "Estimated score", value, note: "Based on a typical LSAT curve. Not an official score." });

export default function SittingHeader({ kind, name, date, figures, backLabel, onBack, heading: Heading, takeFocus = false, children }: {
  kind: string;
  name: string;
  date?: string | null;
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
        {/* Every column reads label, value, caption, so the big figures share a line with the title. */}
        <div className="flex flex-wrap items-start justify-between gap-x-12 gap-y-6">
          <div className="min-w-0">
            <p className="review-hero-quiet text-sm">{kind}</p>
            <Heading ref={title} tabIndex={takeFocus ? -1 : undefined} className="review-hero-value review-serif mt-1.5 scroll-mt-40 outline-none">{name}</Heading>
            {date && <p className="review-hero-quiet mt-1.5 text-sm">{fmtLong(date)}</p>}
          </div>
          <dl className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-5 text-sm sm:flex sm:w-auto sm:flex-wrap sm:gap-x-10">
            {figures.map((figure) => (
              <div key={figure.label}>
                <dt className="review-hero-quiet">{figure.label}</dt>
                <dd className="mt-1.5">
                  <span className="review-hero-value review-serif block">{figure.value}</span>
                  {figure.of !== undefined && <span className="review-hero-quiet mt-1.5 block">{" "}of {figure.of} questions</span>}
                </dd>
                {figure.note && <dd className="review-hero-quiet mt-1.5 max-w-[13.5rem]">{figure.note}</dd>}
              </div>
            ))}
          </dl>
        </div>
        {children && <div className="review-hero-note mt-6 pt-4 text-sm leading-relaxed">{children}</div>}
      </header>
    </div>
  );
}

/** Stands in for the question list while it loads, at the size the list will be. */
export function SittingSkeleton({ label }: { label: string }) {
  const bar = "rounded bg-foreground/10 motion-safe:animate-pulse";
  return (
    <div role="status" className="grid gap-8 xl:grid-cols-[16rem_minmax(0,1fr)] xl:gap-10">
      <span className="sr-only">{label}</span>
      <div aria-hidden className="space-y-3">
        <div className={`h-11 ${bar}`} />
        {[0, 1, 2].map((i) => <div key={i} className={`h-9 ${bar}`} />)}
      </div>
      <div aria-hidden className="space-y-3">
        <div className={`h-8 w-64 max-w-full ${bar}`} />
        {Array.from({ length: 8 }, (_, i) => <div key={i} className={`h-11 ${bar}`} />)}
      </div>
    </div>
  );
}
