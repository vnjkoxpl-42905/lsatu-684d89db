import { Button } from '@/components/ui/button';
import { sentenceEnds } from '@/lib/trainingSittings';

/**
 * The two reveal aids of a Training Sitting, shared by the section runner and
 * its dev preview so both show exactly the same thing.
 */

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
      <Button type="button" variant="outline" size="sm" onClick={() => onReveal(shown + 1)}>
        Show the next sentence
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={() => onReveal(total)}>
        Show the rest
      </Button>
      <span className="text-xs tabular-nums text-muted-foreground">
        {shown} of {total}
      </span>
    </div>
  );
}

/** Predict first: the choices wait behind one button. */
export function ChoicesGate({ onShow }: { onShow: () => void }) {
  return (
    <div className="rounded-md border border-dashed border-border px-5 py-8 text-center">
      <p className="mb-4 text-sm text-muted-foreground">
        Predict the answer before you look at the choices.
      </p>
      <Button type="button" onClick={onShow}>
        Show choices
      </Button>
    </div>
  );
}
