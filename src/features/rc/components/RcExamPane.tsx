import * as React from 'react';
import { cn } from '@/lib/utils';
import { DrillSplit } from '@/components/drill/DrillSplit';
import { useOnQuestionScreen } from '@/components/drill/question/questionSurface';
import { RcPaneMemoryContext, type RcPaneMemory } from './rcPaneMemory';
import '../rcQuestion.css';

/**
 * The RC exam body: the shared DrillSplit primitive at the passage-weighted
 * 53/47 ratio, filling its frame rather than taking the LR player's page cap.
 * The column geometry itself lives in DrillSplit so RC and LR cannot drift.
 *
 * Colors come from --rc-bg / --rc-fg rather than Tailwind literals so the
 * accessibility schemes can repaint the reading surface without touching the
 * frame, toolbar or footer around it.
 */

interface Props {
  /** rc-scheme-* class, or empty for the default black-on-white. */
  schemeClassName: string;
  responsive?: boolean;
  passageFocusKey?: string;
  /** Narrow screens: start on the question, and return to it whenever this changes. */
  questionFocusKey?: string;
  /** The question being worked, and the passage it belongs to. On a narrow screen a new passage opens on its text, and any other move opens on the question. */
  step?: { passageId: number; questionId: number };
  /** Passage Only View: the passage takes the full width and reflows. */
  passageOnly: boolean;
  passage: React.ReactNode;
  question: React.ReactNode;
  /** The question being worked, kept in sight under the passage on a narrow screen. */
  asking?: { number: number; stem: string | null };
}

export function RcExamPane({ schemeClassName, passageOnly, passage, question, responsive = false, passageFocusKey = '', questionFocusKey = '', step, asking }: Props) {
  const onScreen = useOnQuestionScreen();
  const container = React.useRef<HTMLDivElement>(null);
  const memory = React.useRef<RcPaneMemory>({});
  const [compact, setCompact] = React.useState(() => typeof window !== 'undefined' && window.innerWidth < 900);
  const [focusedPane, setFocusedPane] = React.useState<'passage' | 'question'>(questionFocusKey ? 'question' : 'passage');
  React.useEffect(() => {
    const element = container.current;
    if (!responsive || !element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(entries => { const width = entries[0]?.contentRect.width; if (width > 0) setCompact(width < 900); });
    observer.observe(element);
    return () => observer.disconnect();
  }, [responsive]);
  React.useEffect(() => { if (passageFocusKey) setFocusedPane('passage'); }, [passageFocusKey]);
  React.useEffect(() => { if (questionFocusKey) setFocusedPane('question'); }, [questionFocusKey]);
  const lastStep = React.useRef(step);
  React.useEffect(() => {
    const last = lastStep.current;
    lastStep.current = step;
    if (!step || !last || (last.passageId === step.passageId && last.questionId === step.questionId)) return;
    setFocusedPane(last.passageId === step.passageId ? 'question' : 'passage');
  }, [step]);
  const paneButton = cn('min-h-11 rounded border px-3', questionFocusKey && 'flex-1 text-sm font-semibold aria-pressed:border-[var(--rc-fg)] aria-pressed:bg-[var(--rc-fg)] aria-pressed:text-[var(--rc-bg)]');
  const compactLayout = responsive && compact && !passageOnly;
  if (onScreen) {
    const single = passageOnly || compactLayout;
    return (
      <RcPaneMemoryContext.Provider value={memory}>
      <div ref={container} className={cn('rc-exam', schemeClassName)}>
        {compactLayout && <div role="group" aria-label="Reader pane" className="q-switch">
          <button type="button" aria-pressed={focusedPane === 'passage'} onClick={() => setFocusedPane('passage')}>Passage</button>
          <button type="button" aria-pressed={focusedPane === 'question'} onClick={() => setFocusedPane('question')}>Question</button>
        </div>}
        <div className="q-split q-rc" data-panes={single ? 1 : 2}>
          {compactLayout && focusedPane === 'question' ? question : passage}
          {!single && question}
        </div>
        {asking && compactLayout && focusedPane === 'passage' && (
          <button type="button" className="q-asking" onClick={() => setFocusedPane('question')}>
            <b>{asking.number}</b>
            <span>{asking.stem?.replace(/[*_]/g, '').trim() || 'Go to the question'}</span>
          </button>
        )}
      </div>
      </RcPaneMemoryContext.Provider>
    );
  }
  return (
    <div ref={container} className={cn('rc-exam relative flex h-full min-h-0 flex-col', schemeClassName)}>
      {compactLayout && <div role="group" aria-label="Reader pane" className="flex gap-2 border-b bg-[var(--rc-bg)] p-2 text-[var(--rc-fg)]">
        <button type="button" aria-pressed={focusedPane === 'passage'} className={paneButton} onClick={() => setFocusedPane('passage')}>Passage</button>
        <button type="button" aria-pressed={focusedPane === 'question'} className={paneButton} onClick={() => setFocusedPane('question')}>{questionFocusKey ? 'Question' : 'Questions'}</button>
      </div>}
      <DrillSplit
        ratio="passage-weighted"
        maxWidthClassName={null}
        className={responsive && !compact && !passageOnly ? '!grid-cols-[minmax(0,53fr)_minmax(0,47fr)]' : undefined}
        left={compactLayout && focusedPane === 'question' ? question : passage}
        right={passageOnly || compactLayout ? undefined : question}
      />
    </div>
  );
}

export interface RcTypeStyles {
  passage: React.CSSProperties;
  question: React.CSSProperties;
  choiceText: React.CSSProperties;
  choiceBadge: React.CSSProperties;
}

/**
 * The LR player's type stack, scaled. Fraunces at 18/1.6 for the reading
 * surface and Helvetica Neue at 16/1.6 for stem and choices; `extraLeading` is
 * added on top of both so the accessibility control cannot flatten the
 * difference between them.
 *
 * Fraunces is a variable font with an optical-size axis. Left on `auto` the
 * browser picks the cut from the rendered px size, which drifts as the student
 * changes the scale, so it is pinned to the text-optimised end.
 */
export function rcTypeStyles(fontScale: number, extraLeading: number): RcTypeStyles {
  const base = 16 * fontScale;
  return {
    passage: {
      color: 'var(--rc-fg)',
      fontFamily: 'Fraunces, ui-serif, Georgia, serif',
      fontSize: `${18 * fontScale}px`,
      lineHeight: 1.6 + extraLeading,
      fontWeight: 400,
      fontOpticalSizing: 'none',
      fontVariationSettings: '"opsz" 14',
    },
    question: {
      color: 'var(--rc-fg)',
      fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
      fontSize: `${base}px`,
      lineHeight: 1.6 + extraLeading,
      fontWeight: 400,
    },
    choiceText: { fontSize: `${base}px` },
    choiceBadge: { fontSize: `${base * 0.78}px` },
  };
}

/**
 * The same four sizes on the question screen, drawn from Logical Reasoning's:
 * its base grows with the height of the window, Newsreader is set a little
 * larger than the choices because it draws small, and the student's own size
 * multiplies both.
 */
export function rcScreenTypeStyles(fontScale: number, extraLeading: number): RcTypeStyles {
  const base = `${fontScale} * clamp(16px, 2.2vh, 19px)`;
  return {
    passage: { fontSize: `calc(${base} * 1.1)`, lineHeight: 1.58 + extraLeading },
    question: { fontSize: `calc(${base} * 0.97)`, lineHeight: 1.45 + extraLeading },
    choiceText: {},
    choiceBadge: {},
  };
}

export default RcExamPane;
