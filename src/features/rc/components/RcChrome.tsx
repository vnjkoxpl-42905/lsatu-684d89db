import * as React from 'react';
import { Check, ChevronLeft, ChevronRight, Flag, LayoutGrid, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { RcPagerEntry } from '../lib/rcSession';

/** m:ss, counting past an hour as minutes rather than adding an hour field. */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

/* ------------------------------------------------------- toolbar controls */

/**
 * A bordered text button matching the toolbar's Directions button, for the
 * left group. Passage Only View sits there in the official interface.
 */
export function RcToolbarButton({
  children,
  onClick,
  ...buttonProps
}: {
  children: React.ReactNode;
  onClick: () => void;
} & Pick<React.ButtonHTMLAttributes<HTMLButtonElement>, 'aria-pressed'>) {
  return (
    <button
      type="button"
      onClick={onClick}
      {...buttonProps}
      className="rounded-sm border border-slate-500 bg-white px-3 py-1.5 text-[14px] font-semibold text-slate-900 transition-colors hover:bg-slate-100"
    >
      {children}
    </button>
  );
}

/** An icon button using the toolbar's own active/idle treatment. */
export function RcToolbarIcon({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      aria-label={label}
      title={label}
      className={cn(
        'flex items-center justify-center rounded-sm p-1.5 text-slate-800 transition-colors',
        active
          ? 'border border-slate-700 bg-white shadow-[inset_0_2px_3px_rgba(0,0,0,0.18)]'
          : 'border border-transparent hover:bg-slate-200',
        disabled && 'cursor-not-allowed opacity-35 hover:bg-transparent',
      )}
    >
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------ pager */

/** Spoken suffix for each pill verdict, so screen readers get the status too. */
const PILL_STATUS_LABEL: Record<'correct' | 'incorrect' | 'answered' | 'unanswered', string> = {
  correct: ', correct',
  incorrect: ', incorrect',
  answered: ', answered',
  unanswered: ', unanswered',
};

/** The word each overview row shows under its question number. */
const OVERVIEW_STATUS: Record<'correct' | 'incorrect' | 'answered' | 'unanswered', { word: string; tone: string }> = {
  correct: { word: 'Correct', tone: 'text-green-700' },
  incorrect: { word: 'Incorrect', tone: 'text-red-700' },
  answered: { word: 'Answered', tone: 'text-slate-700' },
  unanswered: { word: 'Not answered', tone: 'text-slate-500' },
};

interface PagerProps {
  entries: RcPagerEntry[];
  currentIndex: number;
  /** Extra classes for a question pill: answered / correct / incorrect. */
  pillState: (entry: RcPagerEntry) => string;
  /**
   * The pill's verdict as a VALUE, not a colour. green-600 and red-500 are not
   * separable under deuteranopia, so the pager cannot encode correctness with
   * fill alone — it needs a glyph and a spoken status too.
   * See docs/chart-palette.md §3.
   */
  pillStatus: (entry: RcPagerEntry) => 'correct' | 'incorrect' | 'answered' | 'unanswered';
  isFlagged: (entry: RcPagerEntry) => boolean;
  onNavigate: (index: number) => void;
  onPrev: () => void;
  onNext: () => void;
  canPrev: boolean;
  canNext: boolean;
}

/**
 * Every question in the session as a numbered circle, with a rule between
 * passages and chevron buttons at the right — the official RC interface's
 * pager. The LR player has none, which is why this lives in RC.
 */
export function RcPager({
  entries,
  currentIndex,
  pillState,
  pillStatus,
  isFlagged,
  onNavigate,
  onPrev,
  onNext,
  canPrev,
  canNext,
}: PagerProps) {
  const questions = entries.filter((entry) => entry.kind === 'question');
  const questionCount = questions.length;
  const answeredCount = questions.filter((entry) => pillStatus(entry) !== 'unanswered').length;
  const flaggedCount = questions.filter((entry) => isFlagged(entry)).length;
  const overviewRef = React.useRef<HTMLDetailsElement>(null);
  const closeOverview = () => { if (overviewRef.current) overviewRef.current.open = false; };

  // The panel floats over the passage, so it closes the way a menu does:
  // Escape, or a press anywhere outside it.
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && overviewRef.current?.open) {
        closeOverview();
        overviewRef.current.querySelector('summary')?.focus();
      }
    };
    const onPointer = (event: PointerEvent) => {
      const el = overviewRef.current;
      if (el?.open && !el.contains(event.target as Node)) closeOverview();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, []);

  return (
    <div className="relative flex flex-wrap items-center gap-3 pb-3">
      <details ref={overviewRef} className="rc-overview group shrink-0 basis-full md:basis-auto">
        <summary className="flex h-8 cursor-pointer list-none items-center gap-2 rounded-full border border-slate-400 bg-white px-3 text-[13px] font-medium text-slate-800 transition-colors hover:bg-slate-100 group-open:border-slate-900 group-open:bg-slate-900 group-open:text-white [&::-webkit-details-marker]:hidden">
          <LayoutGrid size={14} aria-hidden />
          Question overview
        </summary>
        {/* Phones: a sheet fixed to the bottom of the screen, because the
            player's frame clips anything positioned inside it at that width.
            From md up: a panel resting on the pager. */}
        <div className="fixed inset-x-3 bottom-3 z-50 max-h-[70vh] overflow-y-auto rounded-lg md:absolute md:inset-x-auto md:bottom-full md:left-0 md:z-40 md:mb-2 md:max-h-[min(28rem,60vh)] md:w-[min(34rem,calc(100vw-2rem))] border border-slate-300 bg-white text-slate-900 shadow-[0_12px_32px_rgba(15,23,42,0.16)]">
          <div className="sticky top-0 z-10 flex items-baseline justify-between gap-4 border-b border-slate-200 bg-white px-4 py-3">
            <p className="text-sm font-semibold">Question overview</p>
            <p className="text-xs tabular-nums text-slate-600">
              {answeredCount} of {questionCount} answered{flaggedCount > 0 ? ` · ${flaggedCount} flagged` : ''}
            </p>
          </div>
          {Array.from(new Set(questions.map((entry) => entry.passageId))).map((passageId) => {
            const group = questions.filter((entry) => entry.passageId === passageId);
            const passageLabel = group[0]?.passageLabel ?? `Passage ${passageId}`;
            return (
              <section key={passageId} aria-label={passageLabel} className="border-b border-slate-200 px-4 py-3 last:border-b-0">
                <h3 className="mb-2 text-[13px] font-semibold leading-snug text-slate-900">{passageLabel}</h3>
                <ul className="grid grid-cols-2 gap-1 sm:grid-cols-3">
                  {group.map((entry) => {
                    const status = pillStatus(entry);
                    const flagged = isFlagged(entry);
                    const current = entry.index === currentIndex;
                    const sourceNumber = entry.sourceLabel?.match(/Question (\d+)$/)?.[1];
                    return (
                      <li key={entry.questionId}>
                        <button
                          type="button"
                          onClick={() => { onNavigate(entry.index); closeOverview(); }}
                          aria-current={current ? 'true' : undefined}
                          aria-label={`${entry.sourceLabel ? `${entry.sourceLabel} (${entry.label} of ${questionCount})` : `Question ${entry.label} of ${questionCount}`}${PILL_STATUS_LABEL[status]}${flagged ? ', flagged' : ''}`}
                          className={cn(
                            'flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-slate-100',
                            current && 'bg-slate-100 ring-1 ring-inset ring-slate-900',
                          )}
                        >
                          <span
                            aria-hidden
                            className={cn(
                              'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-[12px] font-medium tabular-nums',
                              current ? 'border-slate-900 bg-slate-900 text-white' : pillState(entry) || 'border-slate-400 bg-white text-slate-700',
                            )}
                          >
                            {entry.label}
                          </span>
                          <span aria-hidden className="min-w-0 flex-1 leading-tight">
                            <span className="block text-[13px] font-medium text-slate-900">
                              {sourceNumber ? `Question ${sourceNumber}` : `Question ${entry.label}`}
                            </span>
                            <span className={cn('block text-[12px]', OVERVIEW_STATUS[status].tone)}>
                              {OVERVIEW_STATUS[status].word}
                            </span>
                          </span>
                          {flagged && <Flag aria-hidden size={13} className="shrink-0 fill-amber-500 text-amber-600" />}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      </details>
      <div className="flex flex-1 flex-wrap items-center justify-center gap-1.5">
        {entries.map((entry, i) => {
          if (entry.kind === 'divider') {
            return (
              <span
                key={`divider-${entry.passageId}-${i}`}
                aria-hidden
                className="mx-1.5 h-6 w-px bg-slate-300"
              />
            );
          }
          const isCurrent = entry.index === currentIndex;
          return (
            <button
              key={`q-${entry.questionId}`}
              type="button"
              onClick={() => onNavigate(entry.index)}
              aria-label={`${entry.sourceLabel ? `${entry.sourceLabel} (${entry.label} of ${questionCount})` : `Question ${entry.label} of ${questionCount}`}${PILL_STATUS_LABEL[pillStatus(entry)]}${
                isFlagged(entry) ? ', flagged' : ''
              }`}
              aria-current={isCurrent ? 'true' : undefined}
              className={cn(
                'relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-[13px] font-medium tabular-nums transition-colors',
                isCurrent
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : pillState(entry),
              )}
            >
              {entry.label}
              {(() => {
                const status = pillStatus(entry);
                if (status !== 'correct' && status !== 'incorrect') return null;
                return (
                  <span
                    aria-hidden
                    className={cn(
                      'absolute -bottom-0.5 -left-0.5 flex h-3 w-3 items-center justify-center rounded-full border border-white',
                      status === 'correct' ? 'bg-green-600' : 'bg-red-500',
                    )}
                  >
                    {status === 'correct' ? (
                      <Check size={8} strokeWidth={4} className="text-white" />
                    ) : (
                      <X size={8} strokeWidth={4} className="text-white" />
                    )}
                  </span>
                );
              })()}
              {isFlagged(entry) && (
                <span
                  aria-hidden
                  className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-amber-500"
                />
              )}
            </button>
          );
        })}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={onPrev}
          disabled={!canPrev}
          aria-label="Previous question"
          className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-400 bg-white text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronLeft size={18} />
        </button>
        <button
          type="button"
          onClick={onNext}
          disabled={!canNext}
          aria-label="Next question"
          className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-400 bg-white text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronRight size={18} />
        </button>
      </div>
    </div>
  );
}
