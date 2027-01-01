import * as React from 'react';
import { cn } from '@/lib/utils';
import { useOnQuestionScreen } from '@/components/drill/question/questionSurface';
import { RcMarkdown } from './RcMarkdown';
import { RcSelectionPopover, type RcSelectionAnchor } from './RcSelectionPopover';
import { useRcMarkSurface } from '../hooks/useRcMarkSurface';
import { applyRcSentenceLimit } from '../lib/rcSentenceReveal';
import { quoteRanges } from '../lib/rcEvidence';
import type { RcShownEvidence } from './RcEvidenceText';
import {
  RC_EVIDENCE_ATTR,
  RC_FIND_ATTR,
  findMatches,
  paintRanges,
  paintRcAnnotations,
  scrollToMatch,
} from '../lib/rcHighlightPaint';
import type {
  RcAnnotationKind,
  RcHighlight,
  RcHighlightColor,
  RcHighlightMode,
  RcPassage,
} from '../lib/rcTypes';

interface Props {
  annotationsDisabled?: boolean;
  passage: RcPassage;
  highlights: RcHighlight[];
  color: RcHighlightColor;
  onColorChange: (c: RcHighlightColor) => void;
  onAddHighlight: (
    start: number,
    end: number,
    color: RcHighlightColor,
    kind: RcAnnotationKind,
  ) => void;
  onRemoveHighlight: (offset: number) => void;
  onRemoveRange: (start: number, end: number) => void;
  /** Active toolbar tool. 'none' hands the interaction to the popover. */
  highlightMode: RcHighlightMode;
  findQuery: string;
  findIndex: number;
  onFindCount: (count: number) => void;
  /** Scroll position is kept per passage and layout so reflow cannot erase it. */
  scrollTop: number;
  onScroll: (top: number) => void;
  /** Fraunces type stack from rcTypeStyles. */
  textStyle: React.CSSProperties;
  /** Drops the divider and the reading-measure cap in Passage Only View. */
  passageOnly?: boolean;
  paragraphFocus?: boolean;
  children?: React.ReactNode;
  sentenceLimit?: number;
  onSentenceCount?: (count: number) => void;
  readingControls?: React.ReactNode;
  onContentShown?: (passageId: number) => void;
  /** The lines an explanation asked for. */
  evidence?: RcShownEvidence | null;
  /** Number the paragraphs, so "the 3rd paragraph" can be found. */
  numbered?: boolean;
  /** Two people share this page, so both halves of a comparative passage stay on it. */
  together?: boolean;
}

export function RcPassagePane({
  passage,
  highlights,
  color,
  onColorChange,
  onAddHighlight,
  onRemoveHighlight,
  onRemoveRange,
  annotationsDisabled = false,
  highlightMode,
  findQuery,
  findIndex,
  onFindCount,
  scrollTop,
  onScroll,
  textStyle,
  passageOnly,
  paragraphFocus = false,
  children,
  sentenceLimit,
  onSentenceCount,
  readingControls,
  onContentShown,
  evidence = null,
  numbered = false,
  together = false,
}: Props) {
  const onScreen = useOnQuestionScreen();
  const paneRef = React.useRef<HTMLDivElement>(null);
  const textRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => { onContentShown?.(passage.passageId); }, [passage.passageId, onContentShown]);
  const [comparativeView, setComparativeView] = React.useState<'both' | 'A' | 'B'>('both');
  const [canSeparate, setCanSeparate] = React.useState(false);
  const sourceHeaders = React.useMemo(() => [...passage.text.matchAll(/^\s*\*{0,4}Passage ([AB])\*{0,4}\s*$/gm)].map(match => match[1]), [passage.text]);
  const comparative = sourceHeaders.length > 0 || /comparative/i.test(passage.format ?? '') && !/non-comparative/i.test(passage.format ?? '');
  React.useEffect(() => { setComparativeView('both'); }, [passage.passageId]);
  const effectiveView = findQuery.trim().length >= 2 || sentenceLimit !== undefined ? 'both' : comparativeView;
  React.useLayoutEffect(() => {
    const elements = Array.from(textRef.current?.firstElementChild?.children ?? []) as HTMLElement[];
    const headers = elements.map((element, index) => ({ index, label: element.textContent?.trim().replace(/^\*+|\*+$/g, '') })).filter(entry => /^Passage [AB]$/.test(entry.label ?? ''));
    const reliable = sourceHeaders.join(',') === 'A,B' && headers.length === 2 && headers[0].label === 'Passage A' && headers[1].label === 'Passage B';
    setCanSeparate(reliable);
    for (let index = 0; index < elements.length; index++) {
      const part = reliable && index >= headers[0].index ? index >= headers[1].index ? 'B' : 'A' : null;
      // Keep every original text node mounted so stored annotation offsets do not change.
      elements[index].hidden = Boolean(part && effectiveView !== 'both' && effectiveView !== part);
    }
  }, [passage.passageId, passage.text, sourceHeaders, effectiveView]);
  const [anchor, setAnchor] = React.useState<RcSelectionAnchor | null>(null);

  // The passage's own marks, kept as the same array while they are the same
  // marks. The store hands over one array per passage, so a mark on a stem or
  // a choice makes a new array too; without this the passage would be
  // repainted (and the find marks with it) for every mark made anywhere.
  const filtered = React.useMemo(
    () => highlights.filter((h) => h.target === 'passage'),
    [highlights],
  );
  const stable = React.useRef(filtered);
  if (
    stable.current !== filtered &&
    (stable.current.length !== filtered.length ||
      stable.current.some((h, i) => h !== filtered[i]))
  ) {
    stable.current = filtered;
  }
  const passageHighlights = stable.current;

  // Repaint highlights whenever the passage or the stored ranges change. Find
  // marks are painted after, so a search sits on top of the student's colors.
  React.useLayoutEffect(() => {
    const el = textRef.current;
    if (el) paintRcAnnotations(el, passageHighlights);
  }, [passage.passageId, passage.text, passageHighlights]);

  React.useLayoutEffect(() => {
    const el = textRef.current;
    if (!el) return;
    const sentenceCount = applyRcSentenceLimit(el, sentenceLimit);
    const hiddenRanges: Array<{ start: number; end: number }> = [];
    if (sentenceLimit !== undefined) {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let offset = 0;
      while (walker.nextNode()) {
        const node = walker.currentNode as Text;
        const end = offset + node.length;
        if (node.parentElement?.closest('[hidden], [data-rc-sentence-hidden]')) hiddenRanges.push({ start: offset, end });
        offset = end;
      }
    }
    const matches = findQuery.trim().length >= 2 ? findMatches(el, findQuery)
      .filter(match => !hiddenRanges.some(hidden => match.start < hidden.end && match.end > hidden.start)) : [];
    paintRanges(el, matches, RC_FIND_ATTR);
    onFindCount(matches.length);
    onSentenceCount?.(sentenceCount);
    if (matches.length > 0) scrollToMatch(el, Math.min(findIndex, matches.length - 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [findQuery, findIndex, passage.passageId, passage.text, passageHighlights, sentenceLimit, onSentenceCount]);

  // Restore after passage or layout changes. A wider layout can clamp the
  // scroll position, so the player remembers each layout separately.
  React.useLayoutEffect(() => {
    const el = paneRef.current;
    if (el) el.scrollTop = scrollTop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passage.passageId, passageOnly]);

  // Last of the painters and after the scroll is restored: the lines an
  // explanation points to sit on top of the student's marks, and come into view.
  const shownEvidence = React.useRef<number | null>(null);
  React.useLayoutEffect(() => {
    const el = textRef.current;
    if (!el || (!evidence && !el.querySelector(`mark[${RC_EVIDENCE_ATTR}]`))) return;
    let ranges: { start: number; end: number }[] = [];
    if (evidence?.target.kind === 'quote') ranges = quoteRanges(el.textContent ?? '', evidence.target.text) ?? [];
    else if (evidence) {
      const paragraph = el.querySelectorAll('p:not([data-heading])')[evidence.target.number - 1];
      if (paragraph) {
        const before = document.createRange();
        before.selectNodeContents(el);
        before.setEndBefore(paragraph);
        const start = before.toString().length;
        ranges = [{ start, end: start + (paragraph.textContent ?? '').length }];
      }
    }
    paintRanges(el, ranges, RC_EVIDENCE_ATTR);
    const first = el.querySelector(`mark[${RC_EVIDENCE_ATTR}]`);
    if (!evidence || !first || first.closest('[hidden]') || shownEvidence.current === evidence.id) return;
    shownEvidence.current = evidence.id;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    first.scrollIntoView?.({ block: evidence.target.kind === 'quote' ? 'center' : 'start', behavior: still ? 'auto' : 'smooth' });
  }, [evidence, passage.passageId, passage.text, passageHighlights, findQuery, findIndex, comparativeView]);
  // A quote may sit in the half of a comparative passage that is out of view.
  React.useEffect(() => { if (evidence) setComparativeView('both'); }, [evidence]);

  const surface = useRcMarkSurface({
    disabled: annotationsDisabled,    textRef,
    paneRef,
    highlightMode,
    color,
    onAdd: onAddHighlight,
    onRemove: onRemoveHighlight,
    onRemoveRange,
    onAnchor: (next) => setAnchor(next),
  });

  const passageText = (
    <div className="rc-passage-text" ref={textRef}>
      <RcMarkdown key={passage.passageId} isPassage>{passage.text}</RcMarkdown>
    </div>
  );
  const popover = (
    <RcSelectionPopover
      anchor={annotationsDisabled ? null : anchor}
      color={color}
      onColorChange={onColorChange}
      onApply={surface.applyPending}
      onRemove={surface.removePending}
      onDismiss={() => setAnchor(null)}
    />
  );
  const viewLocked = !canSeparate || findQuery.trim().length >= 2 || sentenceLimit !== undefined;
  const showView = (view: 'both' | 'A' | 'B') => { setComparativeView(view); if (paneRef.current) paneRef.current.scrollTop = 0; };

  if (onScreen) {
    return (
      <section
        aria-label="Passage"
        className={cn('q-left', numbered && 'rc-numbered', paragraphFocus && 'rc-paragraph-focus', passageOnly && 'rc-passage-only')}
        ref={paneRef}
        style={textStyle}
        onScroll={(e) => onScroll((e.target as HTMLDivElement).scrollTop)}
      >
        <div className="q-passage">
          {comparative && !together && <div className="q-segments" role="group" aria-label="Comparative passage view">
            {(['both', 'A', 'B'] as const).map(view => <button type="button" key={view} aria-pressed={effectiveView === view}
              disabled={view !== 'both' && viewLocked} onClick={() => showView(view)}>{view === 'both' ? 'Both' : `Passage ${view}`}</button>)}
          </div>}
          {comparative && !together && !canSeparate && <p className="q-hint">This passage is available in Both view only because its separate parts could not be verified.</p>}
          {comparative && !together && findQuery.trim().length >= 2 && <p className="q-hint">Find searches both passages. Clear Find to view one passage.</p>}
          {readingControls}
          {passage.title && <h2 className="rc-passage-title">{passage.title}</h2>}
          {passageText}
          {children}
        </div>
        {popover}
      </section>
    );
  }

  return (
    <div
      className={cn(
        'rc-exam-col rc-passage-col relative min-w-0 overflow-y-auto px-6 pb-7 pt-6 sm:pl-9 sm:pr-8',
        // Fraunces is high-contrast; grayscale smoothing thins its hairlines.
        'subpixel-antialiased selection:bg-blue-100',
        paragraphFocus && 'rc-paragraph-focus',
        passageOnly ? 'rc-passage-only' : 'border-slate-200 lg:border-r',
        // Cap the reading measure. 52ch in Fraunces measures ~68 real
        // characters, inside the 45-75 readable band. Passage-only reading
        // uses its own responsive measure in player.css.
        !passageOnly && '[&>*]:max-w-[52ch]',
      )}
      ref={paneRef}
      style={textStyle}
      onScroll={(e) => onScroll((e.target as HTMLDivElement).scrollTop)}
    >
      {comparative && <div className="sticky top-0 z-10 mb-3 rounded border bg-[var(--rc-bg)] p-2" role="group" aria-label="Comparative passage view">
        {(['both', 'A', 'B'] as const).map(view => <button type="button" key={view} aria-pressed={effectiveView === view}
          disabled={view !== 'both' && viewLocked}
          className="min-h-11 rounded border px-3 py-2 disabled:opacity-50" onClick={() => showView(view)}>
          {view === 'both' ? 'Both' : `Passage ${view}`}</button>)}
        {!canSeparate && <p className="text-sm">This passage is available in Both view only because its separate parts could not be verified.</p>}
        {findQuery.trim().length >= 2 && <p className="text-sm">Find searches both passages. Clear Find to view one passage.</p>}
      </div>}
      {readingControls}
      {passage.title && <h1 className="rc-passage-title">{passage.title}</h1>}
      {passageText}

      {children}

      {popover}
    </div>
  );
}

export default RcPassagePane;
