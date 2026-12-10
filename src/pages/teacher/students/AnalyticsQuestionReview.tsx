import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import SectionReviewWalk from "@/components/drill/SectionReviewWalk";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { RcExamPane, rcTypeStyles } from "@/features/rc/components/RcExamPane";
import { RcPassagePane } from "@/features/rc/components/RcPassagePane";
import { RcQuestionPane } from "@/features/rc/components/RcQuestionPane";
import { loadPassage } from "@/features/rc/lib/rcBank";
import { RC_LETTERS, type RcLetter } from "@/features/rc/lib/rcTypes";
import "@/features/rc/rc.css";

export type AnalyticsReviewTarget = {
  label: string;
  selectedAnswer: string | null;
} & ({ kind: "lr"; qid: string } | { kind: "rc"; passageId: number; questionId: number; flagged?: boolean });

export default function AnalyticsQuestionReview({ target, onClose, returnFocus, backLabel = "Back to analytics", position, actions, onPrevious, onNext }: {
  target: AnalyticsReviewTarget;
  onClose: () => void;
  returnFocus: () => void;
  backLabel?: string;
  /** RC only: where this question sits in its section, with a step either way. */
  position?: string;
  actions?: React.ReactNode;
  onPrevious?: () => void;
  onNext?: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent aria-describedby={undefined}
        onCloseAutoFocus={(event) => { event.preventDefault(); returnFocus(); }}
        className="inset-0 block h-dvh w-full max-w-none translate-x-0 translate-y-0 overflow-y-auto border-0 p-0 sm:rounded-none [&>button]:hidden">
        <DialogTitle className="sr-only">Review {target.label}</DialogTitle>
        {target.kind === "lr"
          ? <SectionReviewWalk
              session={{ questionQueue: [target.qid], attempts: new Map([[target.qid, { selectedAnswer: target.selectedAnswer }]]) }}
              variant="drill" initialTab="actual" notepadEnabled={false} backLabel={backLabel} onBack={onClose}
              headerExtras={() => <span className="text-sm font-semibold text-slate-800">{target.label}</span>}
            />
          : <RcAnalyticsReview target={target} onClose={onClose} backLabel={backLabel} position={position} actions={actions} onPrevious={onPrevious} onNext={onNext} />}
      </DialogContent>
    </Dialog>
  );
}

const noop = () => {};
const stepClass = "min-h-11 rounded px-3 font-semibold text-sky-800 hover:underline disabled:text-slate-400 disabled:no-underline";
const rcStyles = rcTypeStyles(1, 0);

function RcAnalyticsReview({ target, onClose, backLabel, position, actions, onPrevious, onNext }: {
  target: Extract<AnalyticsReviewTarget, { kind: "rc" }>;
  onClose: () => void;
  backLabel: string;
  position?: string;
  actions?: React.ReactNode;
  onPrevious?: () => void;
  onNext?: () => void;
}) {
  const { data: passage, isLoading, isError, refetch } = useQuery({
    queryKey: ["analytics-review-rc-passage", target.passageId],
    queryFn: () => loadPassage(target.passageId),
    staleTime: Infinity,
  });
  const question = passage?.questions.find((item) => item.questionId === target.questionId);
  const selected = RC_LETTERS.includes(target.selectedAnswer as RcLetter) ? target.selectedAnswer as RcLetter : null;
  // Kept per passage, so a new passage is at its top on its very first render:
  // the pane reads this once, before any effect here could reset it.
  const [scroll, setScroll] = React.useState({ passageId: target.passageId, top: 0 });
  // Dropped on the way out too, or coming back to a passage would reopen it partway down.
  if (scroll.passageId !== target.passageId) setScroll({ passageId: target.passageId, top: 0 });
  const scrollTop = scroll.passageId === target.passageId ? scroll.top : 0;
  // Stepping starts each question at its top, not where the last one was left.
  const questionRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => { questionRef.current?.querySelector(".rc-exam-col")?.scrollTo?.(0, 0); }, [target.questionId]);
  return (
    <div className="flex h-dvh min-h-0 flex-col bg-white text-slate-900">
      <header className="flex shrink-0 flex-wrap items-center gap-x-4 border-b border-slate-200 px-4">
        <button type="button" onClick={onClose} className="min-h-11 font-semibold text-sky-800 hover:underline">{backLabel}</button>
        <span className="text-sm font-semibold">{target.label}</span>
        {actions}
        {position && (
          <div className="ml-auto flex items-center gap-1 text-sm">
            <span className="mr-2 text-slate-600" aria-live="polite">{position}</span>
            <button type="button" onClick={onPrevious} disabled={!onPrevious} className={stepClass}>Previous</button>
            <button type="button" onClick={onNext} disabled={!onNext} className={stepClass}>Next</button>
          </div>
        )}
      </header>
      {isLoading ? <p role="status" className="p-4">Loading passage…</p>
        : isError ? <p role="alert" className="p-4">The passage couldn’t load. <button type="button" onClick={() => void refetch()} className="underline">Try again</button></p>
        : !passage || !question ? <p role="status" className="p-4">This question is unavailable.</p>
        : <div className="min-h-0 flex-1">
          <RcExamPane responsive schemeClassName="" passageOnly={false}
            passage={<RcPassagePane annotationsDisabled passage={passage} highlights={[]} color="yellow" highlightMode="none"
              onColorChange={noop} onAddHighlight={noop} onRemoveHighlight={noop} onRemoveRange={noop}
              findQuery="" findIndex={0} onFindCount={noop} scrollTop={scrollTop} onScroll={(top) => setScroll({ passageId: target.passageId, top })} textStyle={rcStyles.passage} />}
            question={<div ref={questionRef} className="contents"><RcQuestionPane annotationsDisabled interactionDisabled showTutorPrompt={false}
              item={{ passage, question, number: question.position, passageIndex: 0 }} selected={selected}
              eliminations={[]} revealed reattemptMode={false} reattemptPick={null} flagged={target.flagged === true}
              onToggleFlag={noop} onSelect={noop} onToggleElimination={noop} onSkipToAnswer={noop}
              type={rcStyles} highlights={[]} color="yellow" highlightMode="none" onColorChange={noop}
              onAddHighlight={noop} onRemoveHighlight={noop} onRemoveRange={noop} /></div>}
          />
        </div>}
    </div>
  );
}
