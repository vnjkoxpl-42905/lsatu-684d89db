import { sentenceEnds } from '@/lib/trainingSittings';

/**
 * The two reveal aids of a Training Sitting, shared by the section runner and
 * its dev preview so both show exactly the same thing.
 *
 * Colours are fixed slate, like the rest of the official section pane. The
 * app theme tokens there resolve to dark values, which made the outline
 * button black on black.
 */
const quiet = 'inline-flex min-h-[40px] items-center rounded-md px-3 text-[15px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400';

export interface StimulusReveal {
  /** The part of the stimulus on screen. The whole text when the aid is off. */
  visibleText: string;
  /** Sentences on screen, and in the stimulus. Both 0 when the aid is off. */
  shown: number;
  total: number;
}

/**
 * One sentence at a time: the stimulus up to the last revealed sentence. An
 * answered question always shows in full, so a revisit or a reload never
 * hides what the student already read.
 */
export function revealStimulus(text: string, lineByLine: boolean, answered: boolean, revealed: number | undefined): StimulusReveal {
  if (!lineByLine) return { visibleText: text, shown: 0, total: 0 };
  const ends = sentenceEnds(text);
  const shown = answered ? ends.length : Math.min(Math.max(revealed ?? 1, 1), ends.length);
  return { visibleText: text.slice(0, ends[shown - 1]), shown, total: ends.length };
}

export function SentenceRevealBar({ shown, total, onReveal }: {
  shown: number;
  total: number;
  onReveal: (count: number) => void;
}) {
  if (total === 0 || shown >= total) return null;
  return (
    <div className="mt-5 flex flex-wrap items-center gap-2">
      <button type="button" className={`${quiet} border border-slate-300 bg-white text-slate-900 hover:bg-slate-50`} onClick={() => onReveal(shown + 1)}>
        Show the next sentence
      </button>
      <button type="button" className={`${quiet} text-slate-700 hover:bg-slate-100 hover:text-slate-900`} onClick={() => onReveal(total)}>
        Show the rest
      </button>
      <span className="text-sm tabular-nums text-slate-500">
        {shown} of {total}
      </span>
    </div>
  );
}

/** Predict first: the choices wait behind one button. */
export function ChoicesGate({ onShow }: { onShow: () => void }) {
  return (
    <div className="rounded-md border border-dashed border-slate-300 bg-white px-5 py-8 text-center">
      <p className="mb-4 text-[15px] text-slate-600">
        Predict the answer before you look at the choices.
      </p>
      <button type="button" className={`${quiet} bg-slate-900 px-4 text-white hover:bg-slate-800`} onClick={onShow}>
        Show choices
      </button>
    </div>
  );
}
