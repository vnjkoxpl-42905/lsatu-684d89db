import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import SectionReviewWalk from "@/components/drill/SectionReviewWalk";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { RcExamPane, rcTypeStyles } from "@/features/rc/components/RcExamPane";
import { RcPassagePane } from "@/features/rc/components/RcPassagePane";
import { RcQuestionPane } from "@/features/rc/components/RcQuestionPane";
import { loadPassage } from "@/features/rc/lib/rcBank";
import { RC_LETTERS, type RcLetter } from "@/features/rc/lib/rcTypes";
import "@/features/rc/rc.css";
// Paragraph breaks, the passage title and the pane colours live here.
import "@/features/rc/player.css";

export type AnalyticsReviewTarget = {
  label: string;
  selectedAnswer: string | null;
} & ({ kind: "lr"; qid: string } | { kind: "rc"; passageId: number; questionId: number; flagged?: boolean });

export default function AnalyticsQuestionReview({ target, onClose, returnFocus, backLabel = "Back to analytics", self = true }: {
  target: AnalyticsReviewTarget;
  onClose: () => void;
  returnFocus: () => void;
  backLabel?: string;
  /** The student reading their own work. */
  self?: boolean;
}) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent aria-describedby={undefined} data-fullscreen-review=""
        onCloseAutoFocus={(event) => { event.preventDefault(); returnFocus(); }}
        className="inset-0 block h-dvh w-full max-w-none translate-x-0 translate-y-0 overflow-y-auto border-0 p-0 sm:rounded-none [&>button]:hidden">
        <DialogTitle className="sr-only">Review {target.label}</DialogTitle>
        {target.kind === "lr"
          ? <SectionReviewWalk
              session={{ questionQueue: [target.qid], attempts: new Map([[target.qid, { selectedAnswer: target.selectedAnswer }]]) }}
              variant="drill" initialTab="actual" notepadEnabled={false} flagReadOnly pickLabel={self ? undefined : "Student's answer"} backLabel={backLabel} onBack={onClose}
              headerExtras={() => <span className="text-sm font-semibold text-slate-800">{target.label}</span>}
            />
          : (
            <div className="flex h-dvh min-h-0 flex-col bg-white text-slate-900">
              <header className="flex shrink-0 flex-wrap items-center gap-x-4 border-b border-slate-200 px-4">
                <button type="button" onClick={onClose} className="min-h-11 font-semibold text-sky-800 hover:underline">{backLabel}</button>
                <span className="text-sm font-semibold">{target.label}</span>
              </header>
              <RcReviewBody target={target} pickLabel={self ? undefined : "Student's answer"} />
            </div>
          )}
      </DialogContent>
    </Dialog>
  );
}

const noop = () => {};
const rcStyles = rcTypeStyles(1, 0);
const passageQuery = (passageId: number) => ({
  queryKey: ["analytics-review-rc-passage", passageId],
  queryFn: () => loadPassage(passageId),
  staleTime: Infinity,
});

/** Fetches a passage ahead of time, so stepping to it does not stop on a loading line. */
export function usePassageAhead(passageId: number | undefined) {
  const client = useQueryClient();
  React.useEffect(() => {
    if (passageId !== undefined) void client.prefetchQuery(passageQuery(passageId));
  }, [client, passageId]);
}

/** A saved RC question beside its passage, locked. The page around it brings the header. */
export function RcReviewBody({ target, pickLabel, quiet = false }: {
  target: Extract<AnalyticsReviewTarget, { kind: "rc" }>;
  /** Names the pick. Left out, it speaks to the student. */
  pickLabel?: string;
  /** The header around this already gives the verdict and the flag. */
  quiet?: boolean;
}) {
  const { data: passage, isLoading, isError, refetch } = useQuery(passageQuery(target.passageId));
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
  if (isLoading) return <p role="status" className="p-6 text-sm">Loading passage…</p>;
  if (isError) return <p role="alert" className="p-6 text-sm">The passage couldn’t load. <button type="button" onClick={() => void refetch()} className="min-h-11 px-1 font-semibold underline">Try again</button></p>;
  if (!passage || !question) return <p role="status" className="p-6 text-sm">This question is unavailable.</p>;
  return (
        <div className="min-h-0 flex-1">
          <RcExamPane responsive questionFocusKey={String(target.questionId)} schemeClassName="" passageOnly={false}
            passage={<RcPassagePane annotationsDisabled passage={passage} highlights={[]} color="yellow" highlightMode="none"
              onColorChange={noop} onAddHighlight={noop} onRemoveHighlight={noop} onRemoveRange={noop}
              findQuery="" findIndex={0} onFindCount={noop} scrollTop={scrollTop} onScroll={(top) => setScroll({ passageId: target.passageId, top })} textStyle={rcStyles.passage} />}
            question={<div ref={questionRef} className="contents"><RcQuestionPane annotationsDisabled interactionDisabled flagReadOnly reviewQuiet={quiet} pickLabel={pickLabel} showTutorPrompt={false}
              item={{ passage, question, number: question.position, passageIndex: 0 }} selected={selected}
              eliminations={[]} revealed reattemptMode={false} reattemptPick={null} flagged={target.flagged === true}
              onToggleFlag={noop} onSelect={noop} onToggleElimination={noop} onSkipToAnswer={noop}
              type={rcStyles} highlights={[]} color="yellow" highlightMode="none" onColorChange={noop}
              onAddHighlight={noop} onRemoveHighlight={noop} onRemoveRange={noop} /></div>}
          />
        </div>
  );
}
