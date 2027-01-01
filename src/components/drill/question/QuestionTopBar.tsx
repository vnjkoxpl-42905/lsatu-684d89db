import * as React from "react";
import { ChevronDown, ChevronLeft, ChevronUp, CircleHelp, Ellipsis, Eraser, FileText, Highlighter, Pause, Play, Search, Underline, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { FONT_SCALES, LR_DIRECTIONS, type ToolbarDirections } from "@/components/drill/official/OfficialDrillToolbar";
import type { HighlightMode } from "@/lib/highlightUtils";
import { cn } from "@/lib/utils";
import { useQuestionSurface } from "./QuestionScreen";

const MARKS: { mode: HighlightMode; label: string; color?: string }[] = [
  { mode: "underline", label: "Underline" },
  { mode: "yellow", label: "Yellow highlighter", color: "#fadb5f" },
  { mode: "pink", label: "Pink highlighter", color: "#f39ac7" },
  { mode: "orange", label: "Orange highlighter", color: "#fbad6e" },
  { mode: "erase", label: "Eraser" },
];

/** Timed runners save these three sizes with the sitting, so they offer only these. */
export const TIMED_FONT_SCALES = FONT_SCALES.filter((option) => option.value >= 1);

/** "The Official LSAT" only shows where there is room for it; the PrepTest number always does. */
const crumbText = (label: string) => {
  const official = /^The Official LSAT (?=PrepTest)/.exec(label)?.[0];
  return <span>{official && <i className="q-official">{official}</i>}{label.slice(official?.length ?? 0)}</span>;
};

/** The question's number is printed large beside it, so the title drops it first when space runs out. */
const titleText = (label: string) => {
  const number = / · Question \d+$/.exec(label)?.[0];
  return number ? <>{label.slice(0, -number.length)}<span className="q-title-number">{number}</span></> : label;
};

interface Toggle {
  on: boolean;
  onToggle: () => void;
  disabled?: boolean;
}

export interface MoreItem {
  label: string;
  onSelect: () => void;
  disabled?: boolean;
  /** Does nothing where the page is already one column. */
  wideOnly?: boolean;
}

interface Props {
  /** Where the student is. The last one is the page title; the others lead back. */
  crumbs: { label: string; /** What the title prints, when the full label is long. The full one is still spoken and in the tooltip. */ short?: string; onClick?: () => void; disabled?: boolean }[];
  mode: HighlightMode;
  setMode: (mode: HighlightMode) => void;
  search: string;
  setSearch: (value: string) => void;
  fontScale: number;
  setFontScale: (value: number) => void;
  fontScaleOptions?: readonly { key: string; label: string; value: number }[];
  /** Turns the page to the section's directions. Omit and they open in a dialog. */
  onOpenDirections?: () => void;
  /** What the directions dialog says. Logical Reasoning's unless given. */
  directions?: ToolbarDirections;
  /** Reading Comprehension: the passage takes the whole page. */
  passageOnly?: Toggle;
  /** Where Find has landed, and the way to the next match. Omit and Find only marks them. */
  matches?: { count: number; index: number; onStep: (by: 1 | -1) => void };
  /** Everything behind Aa, for a surface with more than text size to set. */
  display?: { label: string; content: React.ReactNode };
  /** Bookmarks, a notepad: whatever this surface adds to the reading tools. */
  extraTools?: React.ReactNode;
  /**
   * The short bar. Directions, Help, Passage only and these items share one menu, in words;
   * Find is an icon until it is used; the way back is an arrow. Omit and all of it stays on the bar.
   */
  more?: MoreItem[];
  notes?: Toggle;
  onOpenHelp?: () => void;
  /** Answer and Explanation. Leave out while answers are sealed. */
  answer?: Toggle;
  explanation?: Toggle;
  clock?: {
    kind: "remaining" | "elapsed";
    /** What it counts, when it is not a section. */
    label?: string;
    value: string;
    over?: boolean;
    /** Share of the time left, 0 to 1. Only a countdown draws the line under the bar. */
    left?: number;
    /** Puts the time inside something else, such as the button that opens a timer. */
    wrap?: (time: React.ReactNode) => React.ReactNode;
  };
  pause?: { paused?: boolean; label: string; onToggle: () => void; disabled?: boolean };
  finish?: { label: string; onClick: () => void; disabled?: boolean };
  /** Reading tools off: the question is behind the pause or directions screen. */
  toolsDisabled?: boolean;
}

/** One bar: where you are, the reading tools, the review actions, the clock. */
export default function QuestionTopBar({
  crumbs, mode, setMode, search, setSearch, fontScale, setFontScale, fontScaleOptions = FONT_SCALES, onOpenDirections,
  directions = LR_DIRECTIONS, passageOnly, matches, display, extraTools, more, notes, onOpenHelp, answer, explanation, clock, pause, finish, toolsDisabled,
}: Props) {
  const [directionsOpen, setDirectionsOpen] = React.useState(false);
  const [textOpen, setTextOpen] = React.useState(false);
  const [marksOpen, setMarksOpen] = React.useState(false);
  const [moreOpen, setMoreOpen] = React.useState(false);
  const moreRef = React.useRef<HTMLButtonElement>(null);
  const surface = useQuestionSurface();
  const title = crumbs[crumbs.length - 1];
  const activeMark = MARKS.find((mark) => mark.mode === mode);
  const markIcon = (mark: (typeof MARKS)[number]) => mark.color
    ? <span className="q-swatch" style={{ background: mark.color }} aria-hidden />
    : mark.mode === "erase" ? <Eraser size={18} strokeWidth={1.8} aria-hidden /> : <Underline size={18} strokeWidth={2} aria-hidden />;
  const toggleMark = (next: HighlightMode) => setMode(mode === next ? "none" : next);
  const openDirections = onOpenDirections ?? (() => setDirectionsOpen(true));
  const menu: MoreItem[] = more ? [
    // While it is on, "Show questions" stands on the bar instead.
    ...(passageOnly && !passageOnly.on ? [{ label: "Passage only", wideOnly: true, onSelect: passageOnly.onToggle, disabled: toolsDisabled || passageOnly.disabled }] : []),
    ...more,
    { label: "Directions", onSelect: openDirections, disabled: toolsDisabled },
    ...(onOpenHelp ? [{ label: "Get help from Joshua", onSelect: onOpenHelp }] : []),
  ] : [];

  const find = (
    <label className="q-find" data-steps={!!matches} title={more && "Find text"}>
      <Search size={15} aria-hidden />
      <input
        value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find text" aria-label="Find text in passage" disabled={toolsDisabled}
        onKeyDown={matches && ((event) => { if (event.key === "Enter" && matches.count) { event.preventDefault(); matches.onStep(event.shiftKey ? -1 : 1); } })}
      />
      {matches && (
        <>
          <span role="status" className="q-matches">{matches.count ? `${matches.index + 1} of ${matches.count}` : "No matches"}</span>
          <button type="button" onClick={() => matches.onStep(-1)} disabled={!matches.count} aria-label="Previous match" title="Previous match"><ChevronUp size={16} aria-hidden /></button>
          <button type="button" onClick={() => matches.onStep(1)} disabled={!matches.count} aria-label="Next match" title="Next match"><ChevronDown size={16} aria-hidden /></button>
        </>
      )}
      {search && <button type="button" onClick={() => setSearch("")} aria-label="Clear search"><X size={14} aria-hidden /></button>}
    </label>
  );

  return (
    <>
      <header className="q-top" data-review={!!(answer || explanation)} data-short={!!more}>
        <nav aria-label="Breadcrumb" className="q-crumbs">
          {crumbs.slice(0, -1).map((crumb, index) => crumb.onClick ? (
            <button key={`${crumb.label}-${index}`} type="button" className="q-back" aria-label={crumb.label} title={crumb.label} onClick={crumb.onClick} disabled={crumb.disabled}>
              {index === 0 && <ChevronLeft size={more ? 20 : 16} aria-hidden />}{!more && crumbText(crumb.label)}
            </button>
          ) : <span key={`${crumb.label}-${index}`} className="q-back">{crumbText(crumb.label)}</span>)}
          <h1 className="q-title" aria-current="page" title={title.label} aria-label={title.short && title.label}>{title.short ?? titleText(title.label)}</h1>
        </nav>
        {!more && <button type="button" className="q-btn q-directions" onClick={openDirections} disabled={toolsDisabled}>Directions</button>}
        {more && passageOnly?.on && <button type="button" className="q-btn q-word q-show-questions" onClick={passageOnly.onToggle} disabled={toolsDisabled || passageOnly.disabled}>Show questions</button>}
        {!more && passageOnly && <button type="button" className="q-btn q-word q-passage-only" aria-pressed={passageOnly.on} onClick={passageOnly.onToggle} disabled={toolsDisabled || passageOnly.disabled}>Passage only</button>}
        <div className="q-tools q-tools-row" role="group" aria-label="Reading tools">
          {/* First in the row, so it opens into empty space and nothing beside it moves. */}
          {more && find}
          <div className="q-marks">
            {MARKS.map((mark) => (
              <button key={mark.mode} type="button" className="q-btn" aria-label={mark.label} title={mark.label} aria-pressed={mode === mark.mode} onClick={() => toggleMark(mark.mode)} disabled={toolsDisabled}>
                {markIcon(mark)}
              </button>
            ))}
          </div>
          {/* Phones: the five markers sit behind one button, so every tool fits on the row. */}
          <Popover open={marksOpen} onOpenChange={setMarksOpen}>
            <PopoverTrigger asChild>
              <button type="button" className="q-btn q-marks-menu" aria-label={activeMark ? `Highlight and underline, ${activeMark.label} on` : "Highlight and underline"} data-on={!!activeMark} disabled={toolsDisabled}>
                {activeMark ? markIcon(activeMark) : <Highlighter size={18} strokeWidth={1.8} aria-hidden />}
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className={cn(surface, "q-menu w-60")} aria-label="Highlight and underline">
              {MARKS.map((mark) => (
                <button key={mark.mode} type="button" aria-pressed={mode === mark.mode} onClick={() => { toggleMark(mark.mode); setMarksOpen(false); }}>
                  {mark.label}{markIcon(mark)}
                </button>
              ))}
            </PopoverContent>
          </Popover>
          <span className="q-rule" aria-hidden />
          {!more && find}
          <Popover open={textOpen} onOpenChange={setTextOpen}>
            <PopoverTrigger asChild>
              <button type="button" className="q-btn q-aa" aria-label={display?.label ?? "Text size"} title={display?.label ?? "Text size"} disabled={toolsDisabled}>Aa</button>
            </PopoverTrigger>
            <PopoverContent align="end" className={cn(surface, "q-menu", display ? "q-display" : "w-52")} aria-label={display ? display.label : "Text size options"}>
              {display?.content ?? fontScaleOptions.map((option) => (
                <button key={option.key} type="button" aria-pressed={Math.abs(fontScale - option.value) < 0.001} onClick={() => { setFontScale(option.value); setTextOpen(false); }}>
                  {option.label}<span aria-hidden style={{ fontSize: 15 * option.value }}>Aa</span>
                </button>
              ))}
            </PopoverContent>
          </Popover>
          {extraTools}
          {notes && (
            <button type="button" className="q-btn" aria-pressed={notes.on} onClick={notes.onToggle} aria-label={notes.on ? "Close notes" : "Open notes"} title={notes.on ? "Close notes" : "Open notes"} disabled={toolsDisabled || notes.disabled}>
              <FileText size={18} strokeWidth={1.8} aria-hidden />
            </button>
          )}
          {more && (
            <Popover open={moreOpen} onOpenChange={setMoreOpen}>
              <PopoverTrigger asChild>
                <button ref={moreRef} type="button" className="q-btn q-more-menu" aria-label="More" title="More"><Ellipsis size={20} strokeWidth={2} aria-hidden /></button>
              </PopoverTrigger>
              <PopoverContent align="end" className={cn(surface, "q-menu w-64")} aria-label="More">
                {menu.map((item) => (
                  <button key={item.label} type="button" className={item.wideOnly ? "q-wide-only" : undefined} disabled={item.disabled} onClick={() => { setMoreOpen(false); item.onSelect(); }}>{item.label}</button>
                ))}
              </PopoverContent>
            </Popover>
          )}
          {!more && onOpenHelp && (
            <button type="button" className="q-btn" onClick={onOpenHelp} aria-label="Get help from Joshua" title="Get help from Joshua">
              <CircleHelp size={18} strokeWidth={1.8} aria-hidden />
            </button>
          )}
        </div>
        {(answer || explanation) && (
          <div className="q-tools q-review" role="group" aria-label="Review">
            {answer && <button type="button" className="q-btn q-word" aria-pressed={answer.on} onClick={answer.onToggle} disabled={answer.disabled} title={answer.on ? "Hide correct answer" : "Show correct answer"}>Answer</button>}
            {explanation && <button type="button" className="q-btn q-word" aria-pressed={explanation.on} onClick={explanation.onToggle} disabled={explanation.disabled} title={explanation.on ? "Hide explanations" : "Show explanations"}>Explanation</button>}
          </div>
        )}
        {(clock || pause) && (
          <div className="q-clock">
            {clock?.wrap?.(<span role="timer" data-over={!!clock.over}>{clock.value}</span>)}
            {clock && !clock.wrap && (
              <span role="group" aria-label={clock.label ?? (clock.kind === "remaining" ? "Section time remaining" : "Time elapsed")} title={clock.label ?? (clock.kind === "remaining" ? "Section time remaining" : "Time elapsed")}>
                <span role="timer" data-over={!!clock.over}>{clock.value}</span>
              </span>
            )}
            {pause && (
              <button type="button" className="q-btn" onClick={pause.onToggle} aria-label={pause.label} title={pause.label} disabled={pause.disabled}>
                {pause.paused ? <Play size={17} strokeWidth={2} aria-hidden /> : <Pause size={17} strokeWidth={2} aria-hidden />}
              </button>
            )}
          </div>
        )}
        {finish && <button type="button" className="q-btn q-word q-finish" onClick={finish.onClick} disabled={finish.disabled}>{finish.label}</button>}
      </header>
      {clock?.left != null && (
        <div className="q-timebar" data-low={clock.over || clock.left <= 0.1} aria-hidden><span style={{ transform: `scaleX(${clock.left})` }} /></div>
      )}
      {!onOpenDirections && (
        <Dialog open={directionsOpen} onOpenChange={setDirectionsOpen}>
          {/* Opened from the ⋯ menu it has no trigger of its own, so say where focus goes back to. */}
          <DialogContent className={cn(surface, "q-dialog max-w-2xl")} onCloseAutoFocus={more && ((event) => { event.preventDefault(); moreRef.current?.focus(); })}>
            <DialogHeader>
              <DialogTitle>{directions.title}</DialogTitle>
              <DialogDescription className="sr-only">{directions.srDescription}</DialogDescription>
            </DialogHeader>
            {directions.body}
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
