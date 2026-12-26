import * as React from "react";
import type { MissedType } from "./reviewQueue";

/** Where the points went: question types by how many were missed. Choosing one narrows the list to it. */

const SHORT = 6;

export default function MissedTypes({ types, selected, onSelect }: {
  types: MissedType[];
  selected: string | null;
  onSelect: (type: string | null) => void;
}) {
  const [all, setAll] = React.useState(false);
  const shown = all ? types : types.filter((t, i) => i < SHORT || t.type === selected);
  return (
    <section aria-label="Missed by question type">
      <p aria-hidden className="review-serif text-2xl font-medium">Missed by type</p>
      <p className="mt-1 text-sm text-muted-foreground">Select a type to see only those questions.</p>
      <ul className="mt-4 grid gap-x-8 sm:grid-cols-2 xl:grid-cols-1">
        {shown.map((t) => (
          <li key={t.type} className="border-t border-border">
            <button type="button" aria-pressed={selected === t.type} onClick={() => onSelect(selected === t.type ? null : t.type)} className="review-type">
              <span className="flex w-full items-baseline justify-between gap-3">
                <span className="review-type-name">{t.type}</span>
                <span className="shrink-0 text-[13px] tabular-nums text-muted-foreground">{t.missed} of {t.total}<span className="sr-only"> missed</span></span>
              </span>
              <span aria-hidden className="review-pips">
                {Array.from({ length: t.total }, (_, i) => <i key={i} data-missed={i < t.missed || undefined} />)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {types.length > SHORT && (
        <button type="button" onClick={() => setAll(!all)} className="review-more">{all ? "Show fewer" : `Show all ${types.length} types`}</button>
      )}
    </section>
  );
}
