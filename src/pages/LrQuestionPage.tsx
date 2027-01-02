import * as React from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Check, StickyNote, X } from "lucide-react";
import QuestionFoot from "@/components/drill/question/QuestionFoot";
import QuestionPane from "@/components/drill/question/QuestionPane";
import QuestionScreen from "@/components/drill/question/QuestionScreen";
import QuestionTopBar from "@/components/drill/question/QuestionTopBar";
import type { InlineChoiceNotes } from "@/components/drill/official/InlineChoiceExplanation";
import { useLrExplanation } from "@/hooks/useLrExplanation";
import { useQuestionHighlights } from "@/hooks/useQuestionHighlights";
import type { HighlightMode } from "@/lib/highlightUtils";
import { normalizeQuestionTextFields } from "@/lib/questionLoader";
import { lrAddressLabel, lrSectionFile, parseLrAddress } from "@/lib/lrQuestionAddress";
import { annotationStimulus, lrAnnotationFor } from "@/lib/lrQuestionAnnotations";

const LETTERS = ["A", "B", "C", "D", "E"] as const;
type Letter = (typeof LETTERS)[number];

interface BankQuestion {
  questionNumber: number;
  questionType?: string;
  questionDifficulty?: number | string;
  stimulus?: string;
  questionStem?: string;
  answerChoices?: Record<Letter, string>;
  correctAnswer?: Letter;
}

type Load =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "failed" }
  | { status: "ready"; question: BankQuestion };

/** The first few words of a sentence, so a note can say which sentence it is about. */
const opening = (text: string) => `${text.split(/\s+/).slice(0, 6).join(" ")}…`;

/**
 * One Logical Reasoning question by address. A note links here so the student can
 * open the exact question the lesson is about. It shows the question on the same
 * screen the drills use, reads only the section file that holds it, and records
 * nothing: no attempt, no answer, no history.
 */
export default function LrQuestionPage() {
  const { pt, section, qnum } = useParams();
  const navigate = useNavigate();
  const address = React.useMemo(() => parseLrAddress({ pt, section, qnum }), [pt, section, qnum]);
  const [load, setLoad] = React.useState<Load>({ status: "loading" });
  const [picked, setPicked] = React.useState("");
  const [checked, setChecked] = React.useState(false);
  const [eliminated, setEliminated] = React.useState<Set<string>>(() => new Set());
  const [flagged, setFlagged] = React.useState(false);
  const [annotated, setAnnotated] = React.useState(false);
  // Reading tools, for this visit only.
  const [highlightMode, setHighlightMode] = React.useState<HighlightMode>("none");
  const [search, setSearch] = React.useState("");
  const [fontScale, setFontScale] = React.useState(1);
  const marks = useQuestionHighlights();

  React.useEffect(() => {
    setPicked("");
    setChecked(false);
    setEliminated(new Set());
    setFlagged(false);
    setAnnotated(false);
    if (!address) {
      setLoad({ status: "missing" });
      return;
    }
    let active = true;
    setLoad({ status: "loading" });
    fetch(lrSectionFile(address))
      .then((response) => {
        if (response.status === 404) return null;
        if (!response.ok) throw new Error(`Section file returned ${response.status}`);
        return response.json();
      })
      .then((raw) => {
        if (!active) return;
        if (!Array.isArray(raw)) {
          setLoad({ status: "missing" });
          return;
        }
        const found = normalizeQuestionTextFields(raw as BankQuestion[]).find((q) => q.questionNumber === address.qnum);
        setLoad(found && found.answerChoices && found.questionStem ? { status: "ready", question: found } : { status: "missing" });
      })
      .catch(() => {
        if (active) setLoad({ status: "failed" });
      });
    return () => {
      active = false;
    };
  }, [address]);

  const { data: lrExplanation } = useLrExplanation(
    { pt: address?.pt, section: address?.section, questionNumber: address?.qnum },
    checked,
  );

  const correctAnswer = load.status === "ready" ? load.question.correctAnswer ?? "" : "";

  const annotation = React.useMemo(() => (address ? lrAnnotationFor(address) : null), [address]);
  const showNotes = annotated && !!annotation;
  const stimulusText = annotationStimulus(load.status === "ready" ? load.question.stimulus ?? "" : "");

  const inlineNotes = React.useMemo<InlineChoiceNotes | null>(() => {
    if (!checked && !showNotes) return null;
    const notes = checked ? lrExplanation?.styles[0]?.notesByLetter ?? {} : {};
    const choices = new Map((checked ? lrExplanation?.choices : undefined)?.map((c) => [c.letter, c]) ?? []);
    const map: InlineChoiceNotes = {};
    for (const letter of LETTERS) {
      const choice = choices.get(letter);
      const verdict = showNotes ? annotation?.verdicts[letter] : undefined;
      map[letter] = {
        tag: verdict?.tag ?? choice?.tag ?? null,
        studentPercent: choice?.studentPercent ?? null,
        note: verdict?.text ?? (notes[letter] || null),
      };
    }
    return map;
  }, [checked, showNotes, annotation, lrExplanation]);

  const goBack = () => {
    if (window.history.length > 1) navigate(-1);
    else navigate("/classroom");
  };

  const toggleEliminated = (key: string) =>
    setEliminated((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const tryAgain = () => {
    setPicked("");
    setChecked(false);
    setEliminated(new Set());
  };

  const question = load.status === "ready" ? load.question : null;
  const correct = checked && picked === correctAnswer;

  const qid = address ? `PT${address.pt}-S${address.section}-Q${address.qnum}` : "";

  return (
    <QuestionScreen
      top={
        <QuestionTopBar
          crumbs={[{ label: "Back", onClick: goBack }, address
            ? { label: lrAddressLabel(address), short: `PT${address.pt}.S${address.section}.Q${address.qnum}` }
            : { label: "Question" }]}
          mode={highlightMode} setMode={setHighlightMode} search={search} setSearch={setSearch} fontScale={fontScale} setFontScale={setFontScale}
          toolsDisabled={!question}
          extraTools={question && annotation && (
            <button type="button" className="q-btn q-word" aria-pressed={annotated} onClick={() => setAnnotated((value) => !value)}>
              <StickyNote size={16} aria-hidden />
              {annotated ? "Session notes on" : "Show session notes"}
            </button>
          )}
        />
      }
      foot={question ? (
        <QuestionFoot
          progress={checked ? (
            <strong role="status" className="inline-flex items-center gap-1.5">
              {correct ? <Check size={16} strokeWidth={2.4} aria-hidden /> : <X size={16} strokeWidth={2.4} aria-hidden />}
              {correct ? "Correct" : `Incorrect, the answer is ${correctAnswer}`}
            </strong>
          ) : `${question.questionType ? `${question.questionType} · ` : ""}This page does not save your answer.`}
          actions={[
            ...(checked ? [{ label: "Try again", onClick: tryAgain }] : []),
            { label: "Check answer", main: true, disabled: !picked || checked, onClick: () => setChecked(true) },
          ]}
        />
      ) : undefined}
    >
      {load.status === "loading" && <div className="q-wait"><p role="status">Loading the question…</p></div>}
      {load.status === "failed" && <div className="q-wait"><p role="alert">The question could not be loaded. Check your connection and try again.</p></div>}
      {load.status === "missing" && (
        <div className="q-wait">
          <p role="status">{address ? `${lrAddressLabel(address)} is not in the question bank.` : "This question link is not valid."}</p>
        </div>
      )}
      {question && address && (
        <QuestionPane
          question={{
            qid,
            qnum: address.qnum,
            stimulus: stimulusText,
            questionStem: question.questionStem ?? "",
            answerChoices: question.answerChoices ?? {},
          }}
          displayNumber={address.qnum}
          selectedAnswer={picked}
          eliminatedAnswers={eliminated}
          isFlagged={flagged}
          answerRevealed={checked}
          correctAnswer={correctAnswer}
          inlineNotes={inlineNotes}
          choiceNoteExpanders={!showNotes}
          highlights={marks.highlightsFor(qid)}
          highlightMode={highlightMode}
          searchTerm={search}
          fontScale={fontScale}
          onAnswerSelect={(key) => !checked && setPicked(key)}
          onEliminate={toggleEliminated}
          onToggleFlag={() => setFlagged((value) => !value)}
          onTextSelection={(regions) => marks.applySelection(qid, highlightMode, regions)}
          onHighlightClick={(id) => { if (highlightMode === "erase") marks.removeHighlight(qid, id); }}
          belowStimulus={
            showNotes && annotation ? (
              <section aria-label="Session notes" className="border-t border-slate-200 pt-4 text-slate-900">
                <h2 className="text-sm font-semibold">Notes from the session</h2>
                <ol className="mt-3 space-y-4">
                  {annotation.sentences.map((sentence) => (
                    <li key={sentence.text}>
                      <p className="text-[15px] leading-snug text-slate-600">&ldquo;{opening(sentence.text)}&rdquo;</p>
                      <p className="mt-1 text-[15px] font-semibold leading-snug">{sentence.note}</p>
                    </li>
                  ))}
                </ol>
                <p className="mt-4 text-[15px] leading-snug text-slate-700">{annotation.wrapUp}</p>
                <h3 className="mt-5 text-sm font-semibold">Take this with you</h3>
                <ul className="mt-2 space-y-1">
                  {annotation.lessons.map((lesson) => (
                    <li key={lesson} className="text-[15px] leading-snug">{lesson}</li>
                  ))}
                </ul>
              </section>
            ) : undefined
          }
        />
      )}
    </QuestionScreen>
  );
}
