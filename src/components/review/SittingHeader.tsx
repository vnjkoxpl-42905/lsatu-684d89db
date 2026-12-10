import { useEffect, useRef, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { reveal } from "./reveal";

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
      <header className="border-b border-border pb-6">
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
          <div className="min-w-0">
            <p className="text-sm font-medium text-muted-foreground">{kind}</p>
            <Heading ref={title} tabIndex={takeFocus ? -1 : undefined} className="mt-1 scroll-mt-40 font-serif text-4xl font-semibold leading-tight text-foreground outline-none [font-variant-numeric:lining-nums]">{name}</Heading>
            {date && <p className="mt-1 text-sm text-muted-foreground">{fmtLong(date)}</p>}
          </div>
          <dl className="flex flex-wrap gap-x-10 gap-y-3 text-sm text-foreground">
            {figures.map((figure) => (
              <div key={figure.label}>
                <dt className="text-muted-foreground">{figure.label}</dt>
                <dd className="mt-0.5 font-serif text-4xl leading-none [font-variant-numeric:lining-nums_tabular-nums]">
                  {figure.value}{figure.of !== undefined && <span className="text-xl text-muted-foreground">/{figure.of}</span>}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        {children && <div className="mt-5 max-w-[70ch] space-y-2 text-sm leading-relaxed text-foreground">{children}</div>}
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
