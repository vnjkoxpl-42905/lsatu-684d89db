import * as React from 'react';
import { SectionFinishDialog, SectionSavedLine } from './SectionFinishDialog';
import { cn } from '@/lib/utils';
import { PredictionRetryBanner } from '@/components/section-report/SectionReportView';

interface SectionCompleteProps {
  onBlindReview: () => void;
  onSeeResults: () => void;
  /** Questions answered correctly under the clock. Used only for the peek. */
  score?: number;
  /** Questions in the section. */
  total?: number;
  /** Questions the student answered. Safe to show while sealed. */
  answered?: number;
  /** Assigned sections are sealed until blind review is done: no peek, no skip to results. */
  sealed?: boolean;
  /** Quiet back action when the section is sealed until blind review. */
  onBackHome?: () => void;
  /** Pending predicted score waiting to be retried after a failed save (F11). */
  pendingPrediction?: number | null;
  retryingPrediction?: boolean;
  onRetryPrediction?: () => void;
}

/**
 * What a student meets the moment a section closes.
 *
 * The three ways out are deliberately unequal, because they are not equally
 * good for the student. Blind review is the work; it gets the primary button.
 * Looking at the score is a peek, so it reveals the number here and takes
 * nothing away: the review is still waiting underneath. Leaving for the full
 * report is the quiet third option.
 *
 * This replaces a screen that offered two equal cards and warned that seeing
 * the score would lock blind review for good, which made the useful path
 * something a student could lose by being curious once.
 */
export function SectionComplete({
  onBlindReview,
  onSeeResults,
  score,
  total,
  answered,
  sealed = false,
  onBackHome,
  pendingPrediction,
  retryingPrediction,
  onRetryPrediction,
}: SectionCompleteProps) {
  const [peeked, setPeeked] = React.useState(false);
  const canPeek = !sealed && typeof score === 'number' && typeof total === 'number' && total > 0;
  const missed = canPeek ? Math.max(0, total - score) : 0;

  return (
    <SectionFinishDialog
      title="Section complete"
      description="Review your answers untimed before you see the results."
    >
      {pendingPrediction != null && onRetryPrediction && (
        <PredictionRetryBanner
          predictedScore={pendingPrediction}
          retrying={retryingPrediction}
          onRetry={onRetryPrediction}
        />
      )}

      {typeof answered === 'number' && typeof total === 'number' && total > 0 && (
        <SectionSavedLine answered={answered} total={total} />
      )}

      {/* The peek. Nothing is spent by looking, so nothing warns against it. */}
      {canPeek && (
        <div className="min-h-[4.5rem] flex items-center justify-center">
          {peeked ? (
            <div className="animate-in fade-in duration-200">
              {/* The number missed, not the score: enough to know how blind
                  review should feel, without the result it is meant to precede.
                  A blank counts as missed. */}
              <div className="text-2xl font-semibold tabular-nums">
                {missed === 0 ? 'You missed none.' : `You missed ${missed}.`}
              </div>
              <div className="mt-1 text-sm text-muted-foreground">
                Under the clock. Blind review is still open.
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setPeeked(true)}
              className={cn(
                'rounded-full border border-border px-5 py-2 text-sm font-medium',
                'text-muted-foreground transition-colors hover:bg-accent hover:text-foreground',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/20',
              )}
            >
              Peek at score
            </button>
          )}
        </div>
      )}

      <div className="space-y-3">
        <button
          type="button"
          onClick={onBlindReview}
          className={cn(
            'w-full rounded-xl bg-[var(--section-review-action)] px-6 py-3.5 font-serif text-base font-semibold text-white',
            'transition-colors hover:bg-[var(--section-review-action-hover)]',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--section-review-action)] focus-visible:ring-offset-2',
          )}
        >
          Blind review
        </button>
        <p className="text-sm text-muted-foreground">
          Walk the section again, untimed, without seeing what was right. Change
          any answer you want to change.
        </p>
      </div>

      {sealed ? (
        onBackHome ? (
          <button
            type="button"
            onClick={onBackHome}
            className="text-sm text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:text-foreground"
          >
            Back to Home
          </button>
        ) : null
      ) : (
        <button
          type="button"
          onClick={onSeeResults}
          className="text-sm text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:text-foreground"
        >
          Skip to results
        </button>
      )}
    </SectionFinishDialog>
  );
}
