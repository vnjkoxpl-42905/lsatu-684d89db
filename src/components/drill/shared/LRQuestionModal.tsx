/**
 * LRQuestionModal — shared LR Smart Drill–styled modal for any LSAT-format
 * multiple-choice question across the app.
 *
 * Two modes:
 *   1. Bank-backed: pass { initialQid, queue } — pulls from questionBank,
 *      logs an `attempts` row on submit (mode = `attemptMode`, default
 *      "bootcamp-pf").
 *   2. Inline: pass { inline: { ...item } } — used for bootcamp content
 *      that lives outside the LSAT U bank (e.g. Capstone, Simulator).
 *      Calls `onSubmit({ key, correct })` so the host can record progress.
 */

import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import QuestionFoot from "@/components/drill/question/QuestionFoot";
import QuestionPane from "@/components/drill/question/QuestionPane";
import QuestionScreen from "@/components/drill/question/QuestionScreen";
import QuestionTopBar from "@/components/drill/question/QuestionTopBar";
import type { HighlightMode } from "@/lib/highlightUtils";
import { useQuestionHighlights } from "@/hooks/useQuestionHighlights";
import {
  type InlineChoiceNotes,
} from "@/components/drill/official/InlineChoiceExplanation";
import { useLrExplanation } from "@/hooks/useLrExplanation";
import { questionBank, type LRQuestion } from "@/lib/questionLoader";
import { useQuestionBank } from "@/contexts/QuestionBankContext";
import { useAuth } from "@/contexts/AuthContext";
import { useClassId } from "@/hooks/useClassId";
import { supabase } from "@/integrations/supabase/client";

export interface InlineQuestionInput {
  /** Stable id for this item (used in header + persistence). */
  id: string;
  /** Optional display number (defaults to 1). */
  number?: number | string;
  stimulus: string;
  questionStem: string;
  /** Map of letter → choice text. Any A..E subset works. */
  answerChoices: Record<string, string>;
  correctAnswer: string;
  /** Optional per-choice explanation for the post-submit panel. */
  explanations?: Partial<
    Record<string, { verdict?: "correct" | "incorrect"; whyCorrect?: string; whyIncorrect?: string }>
  >;
  /** Optional eyebrow shown in the header strip (e.g. "Capstone · Q3"). */
  eyebrow?: string;
}

interface CommonProps {
  onClose: () => void;
  /** Mode tag stored on the attempts row when bank-backed. */
  attemptMode?: string;
}

interface BankProps extends CommonProps {
  initialQid: string;
  queue: string[];
  inline?: undefined;
  onSubmit?: undefined;
}

interface InlineProps extends CommonProps {
  inline: InlineQuestionInput;
  initialQid?: undefined;
  queue?: undefined;
  /** Host callback for picking — fires after Submit. */
  onSubmit?: (result: { key: string; correct: boolean }) => void;
}

type Props = BankProps | InlineProps;

export default function LRQuestionModal(props: Props) {
  const isInline = !!props.inline;
  const { isLoading: qbLoading } = useQuestionBank();
  const { user } = useAuth();
  const { classId } = useClassId();

  // Bank-backed nav state
  const queue = props.queue ?? [];
  const initialQid = props.initialQid ?? "";
  const startIdx = Math.max(0, queue.indexOf(initialQid));
  const [idx, setIdx] = React.useState(startIdx);
  const qid = isInline ? props.inline!.id : queue[idx] ?? initialQid;

  const [bankQuestion, setBankQuestion] = React.useState<LRQuestion | undefined>(undefined);
  React.useEffect(() => {
    if (!isInline) setBankQuestion(questionBank.getQuestion(qid));
  }, [qid, qbLoading, isInline]);

  const inline = isInline ? props.inline! : null;

  // Normalized question for QuestionPane
  const renderQuestion = React.useMemo(() => {
    if (inline) {
      return {
        qid: inline.id,
        qnum: inline.number,
        stimulus: inline.stimulus || "",
        questionStem: inline.questionStem || "",
        answerChoices: inline.answerChoices,
      };
    }
    if (!bankQuestion) return null;
    return {
      qid: bankQuestion.qid,
      qnum: bankQuestion.qnum,
      stimulus: bankQuestion.stimulus || "",
      questionStem: bankQuestion.questionStem,
      answerChoices: bankQuestion.answerChoices,
    };
  }, [inline, bankQuestion]);

  const correctAnswer = inline?.correctAnswer ?? bankQuestion?.correctAnswer ?? "";
  // Bootcamp copy passed inline is Joshua's own; every other note comes from the database.
  const explanations = inline?.explanations;

  const [selected, setSelected] = React.useState("");
  const [eliminated, setEliminated] = React.useState<Set<string>>(new Set());
  const [submitted, setSubmitted] = React.useState(false);
  const startTsRef = React.useRef<number>(Date.now());
  // The same marker tools the drill has. A capstone question is still a
  // question the student works, and the choices are where the work is.
  const [highlightMode, setHighlightMode] = React.useState<HighlightMode>("none");
  const [searchTerm, setSearchTerm] = React.useState("");
  const [fontScale, setFontScale] = React.useState(1);
  const questionHighlights = useQuestionHighlights();

  React.useEffect(() => {
    setSelected("");
    setEliminated(new Set());
    setSubmitted(false);
    startTsRef.current = Date.now();
  }, [qid]);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // The toolbar's Aa popover claims Escape first (Radix marks the event
      // handled); Escape in the Find box clears the box, not the modal.
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      if (target && target.closest("input, textarea")) return;
      props.onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [props.onClose]);

  const handleEliminate = (key: string) => {
    setEliminated((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleSubmit = async () => {
    if (!renderQuestion || !selected || submitted) return;
    setSubmitted(true);
    const correct = selected === correctAnswer;
    const timeMs = Date.now() - startTsRef.current;

    if (inline) {
      // Inline mode: defer persistence to host.
      props.onSubmit?.({ key: selected, correct });
      return;
    }

    // Bank-backed: log attempt directly.
    const q = bankQuestion!;
    const resolvedClassId = classId || user?.id;
    if (!resolvedClassId) return;
    const { error } = await supabase.from("attempts").insert({
      user_id: user?.id,
      class_id: resolvedClassId,
      qid: q.qid,
      pt: q.pt,
      section: q.section,
      qnum: q.qnum,
      qtype: q.qtype,
      level: q.difficulty,
      correct,
      time_ms: timeMs,
      confidence: null,
      mode: props.attemptMode ?? "bootcamp-pf",
      selected_answer: selected,
      timestamp_iso: new Date().toISOString(),
    });
    if (error) {
      console.error("[LRQuestionModal] attempt insert failed", error);
      toast.error("Couldn't save your answer", {
        description: "Your attempt wasn't recorded. Check your connection and try again.",
      });
    }
  };

  const goPrev = () => !isInline && idx > 0 && setIdx(idx - 1);
  const goNext = () => !isInline && idx < queue.length - 1 && setIdx(idx + 1);

  const correct = !!renderQuestion && selected === correctAnswer;

  const headerLabel = inline
    ? inline.eyebrow || `Question ${inline.number ?? ""}`.trim()
    : bankQuestion
      ? `PT${bankQuestion.pt} · S${bankQuestion.section} · Q${bankQuestion.qnum}`
      : "Loading…";

  const headerMeta = inline
    ? null
    : bankQuestion
      ? `${bankQuestion.qtype} · L${bankQuestion.difficulty}`
      : null;

  const showQueueNav = !isInline && queue.length > 1;
  const loading = !isInline && (qbLoading || !bankQuestion);

  // Inline per-choice explanations, shared with the drill runner so the format
  // is identical everywhere. Precedence is per choice: Joshua's authored
  // bootcamp copy wins, and LSAT Lab fills only the letters that have none.
  const { data: lrExplanation } = useLrExplanation(
    {
      pt: bankQuestion?.pt,
      section: bankQuestion?.section,
      questionNumber: bankQuestion?.qnum,
    },
    submitted && !isInline,
  );

  const inlineNotes = React.useMemo<InlineChoiceNotes | null>(() => {
    if (!submitted || !renderQuestion) return null;
    const labNotes = lrExplanation?.styles[0]?.notesByLetter ?? {};
    const labChoices = new Map(lrExplanation?.choices.map((c) => [c.letter, c]) ?? []);

    const map: InlineChoiceNotes = {};
    for (const letter of Object.keys(renderQuestion.answerChoices)) {
      const authored = explanations?.[letter];
      const isCorrect = authored?.verdict === "correct" || letter === correctAnswer;
      const authoredNote = isCorrect ? authored?.whyCorrect : authored?.whyIncorrect;
      const lab = labChoices.get(letter);
      map[letter] = {
        tag: lab?.tag ?? null,
        studentPercent: lab?.studentPercent ?? null,
        note: authoredNote || labNotes[letter] || null,
      };
    }
    return map;
  }, [submitted, renderQuestion, explanations, correctAnswer, lrExplanation]);

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.15, ease: [0.23, 1, 0.32, 1] }}
        className="fixed inset-0 z-[100]"
        role="dialog"
        aria-modal="true"
        aria-label={headerLabel}
      >
        <QuestionScreen
          top={
            <QuestionTopBar
              crumbs={[{ label: "Close", onClick: props.onClose }, { label: headerMeta ? `${headerLabel} · ${headerMeta}` : headerLabel, short: headerLabel }]}
              mode={highlightMode} setMode={setHighlightMode} search={searchTerm} setSearch={setSearchTerm}
              fontScale={fontScale} setFontScale={setFontScale} toolsDisabled={loading || !renderQuestion}
              directions={null}
            />
          }
          foot={
            <QuestionFoot
              progress={submitted ? (
                <strong role="status" className="inline-flex items-center gap-1.5">
                  {correct ? <Check size={16} strokeWidth={2.4} aria-hidden /> : <X size={16} strokeWidth={2.4} aria-hidden />}
                  {correct ? "Correct" : `Incorrect, the answer is ${correctAnswer}`}
                </strong>
              ) : showQueueNav ? `${idx + 1} of ${queue.length}` : " "}
              actions={[
                ...(showQueueNav ? [{ label: "Previous", ariaLabel: "Previous question", disabled: idx === 0, onClick: goPrev }] : []),
                // Skipping ahead stays possible before an answer is in.
                ...(showQueueNav && !(submitted && idx >= queue.length - 1) ? [{ label: "Next", ariaLabel: "Next question", main: submitted, disabled: idx >= queue.length - 1, onClick: goNext }] : []),
                ...(!submitted
                  ? [{ label: "Submit answer", main: true, disabled: !selected || !renderQuestion, onClick: () => void handleSubmit() }]
                  : showQueueNav && idx < queue.length - 1 ? [] : [{ label: "Done", main: true, onClick: props.onClose }]),
              ]}
            />
          }
        >
          {loading || !renderQuestion ? (
            <div className="q-wait">
              <p role="status">{qbLoading ? "Loading question bank…" : "This question is not in the LSAT U bank yet."}</p>
            </div>
          ) : (
            <QuestionPane
              question={renderQuestion}
              displayNumber={Number(renderQuestion.qnum) || idx + 1}
              selectedAnswer={selected}
              eliminatedAnswers={eliminated}
              // Nothing here keeps a flag, so there is none to set.
              isFlagged={false}
              flagReadOnly
              answerRevealed={submitted}
              correctAnswer={correctAnswer}
              inlineNotes={inlineNotes}
              highlights={questionHighlights.highlightsFor(renderQuestion.qid)}
              highlightMode={highlightMode}
              searchTerm={searchTerm}
              fontScale={fontScale}
              onAnswerSelect={(k) => !submitted && setSelected(k)}
              onEliminate={handleEliminate}
              onToggleFlag={() => {}}
              onTextSelection={(regions) =>
                questionHighlights.applySelection(renderQuestion.qid, highlightMode, regions)
              }
              onHighlightClick={(id) => {
                if (highlightMode === "erase") {
                  questionHighlights.removeHighlight(renderQuestion.qid, id);
                }
              }}
            />
          )}
        </QuestionScreen>
      </motion.div>
    </AnimatePresence>
  );
}
