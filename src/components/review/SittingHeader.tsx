import { useEffect, useRef, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { reveal } from "./reveal";
import "./review.css";

/** The top of one finished PrepTest or section: what it was, when, and how it went. */

const fmtLong = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric", year: "numeric" });

export interface SittingFigure {
  label: string;
  value: ReactNode;
  /** Set smaller after the value, as in 42/78. */
  of?: number;
}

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
  /** Notes about the score. */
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
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
          <div className="min-w-0">
            <p className="review-hero-quiet text-sm font-medium">{kind}</p>
            <Heading ref={title} tabIndex={takeFocus ? -1 : undefined} className="mt-1 scroll-mt-40 review-serif text-4xl font-normal leading-tight outline-none sm:text-5xl">{name}</Heading>
            {date && <p className="review-hero-quiet mt-2 text-sm">{fmtLong(date)}</p>}
          </div>
          <dl className="flex flex-wrap gap-x-10 gap-y-3 text-sm">
            {figures.map((figure) => (
              <div key={figure.label}>
                <dt className="review-hero-quiet">{figure.label}</dt>
                <dd className="review-serif mt-1.5 text-5xl font-normal leading-none">
                  {figure.value}{figure.of !== undefined && <span className="review-hero-quiet text-2xl">/{figure.of}</span>}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        {children && <div className="review-hero-note mt-6 pt-4 text-sm leading-relaxed"><div className="max-w-[72ch] space-y-2">{children}</div></div>}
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
