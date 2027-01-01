import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useQuestionBank } from "@/contexts/QuestionBankContext";
import { loadPreptest } from "@/features/rc/lib/rcBank";
import type { RcPassage, RcQuestion } from "@/features/rc/lib/rcTypes";
import { questionBank, type LRQuestion } from "@/lib/questionLoader";
import { rcIn, type RcSpot } from "./rc";
import { loadLiveFrontSet, type LiveQuestionFront } from "./studentData";
import type { RcLetter } from "@/features/rc/lib/rcTypes";

/** A question from either section, and what the session needs to know about it. */
export type Asked = { title: string; type: string; answer: string; stem: string } & (
  | { lr: LRQuestion; rc?: undefined }
  | { rc: { passage: RcPassage; question: RcQuestion }; lr?: undefined });

export const titleOf = (q: { pt: number; section: number; qnum: number }) => `PrepTest ${q.pt} · Section ${q.section} · Question ${q.qnum}`;
const plain = (text: string | null) => (text ?? "").replace(/[*_]/g, "");

const passage = (at: RcSpot | null) => ({
  queryKey: ["live-passage", at?.pt, at?.passageId],
  queryFn: async () => (await loadPreptest(at!.pt)).passages.find((p) => p.passageId === at!.passageId) ?? null,
  staleTime: Infinity, retry: 4,
});

/** Fetches a passage before it is opened, so it is there when it is. */
export function useAhead(key: string | undefined) {
  const client = useQueryClient();
  React.useEffect(() => { const at = key ? rcIn(key) : null; if (at) void client.prefetchQuery(passage(at)); }, [client, key]);
}

/** The question with this id, once it has loaded. */
export function useAsked(qid: string | null | undefined): { asked?: Asked; loading: boolean } {
  const { isLoading } = useQuestionBank();
  const at = qid ? rcIn(qid) : null;
  const rc = useQuery({ ...passage(at), enabled: !!at });
  if (!qid) return { loading: false };
  if (at) {
    const question = rc.data?.questions.find((q) => q.position === at.qnum);
    return question ? { loading: false, asked: { title: titleOf(at), type: question.questionType, answer: question.correctAnswer, stem: plain(question.prompt), rc: { passage: rc.data!, question } } } : { loading: rc.isPending };
  }
  const lr = isLoading ? undefined : questionBank.getQuestion(qid);
  return lr ? { loading: false, asked: { title: titleOf(lr), type: lr.qtype, answer: lr.correctAnswer, stem: lr.questionStem, lr } } : { loading: isLoading };
}

const passageCache = new Map<number, RcPassage>();
function fromFront(front: LiveQuestionFront): Asked {
  if (front.lr) {
    const [pt, section, qnum] = /^PT(\d+)-S(\d+)-Q(\d+)$/.exec(front.qid)?.slice(1).map(Number) ?? [0, 0, 0];
    const lr = { qid: front.qid, pt, section, qnum, qtype: front.type, difficulty: 0, stimulus: front.lr.stimulus,
      questionStem: front.stem, answerChoices: Object.fromEntries(front.choices.map((c) => [c.letter, c.text])) as LRQuestion["answerChoices"],
      correctAnswer: "" as LRQuestion["correctAnswer"] };
    return { title: front.title, type: front.type, answer: "", stem: front.stem, lr };
  }
  const spot = rcIn(front.qid)!;
  const passage = passageCache.get(front.rc!.passage.passageId) ?? { ...front.rc!.passage, preptest: spot.pt, section: spot.section, frameworks: [], difficulty: null,
    summaries: { standard: null, brief: null, anotherWay: null }, questions: [] };
  passageCache.set(passage.passageId, passage);
  const question = { questionId: front.rc!.questionId, position: spot.qnum, questionType: front.type, questionTypeFamily: "", difficulty: null,
    prompt: front.stem, correctAnswer: "" as RcLetter, hasWrittenExplanation: false, explanationBlocks: null, totalResponses: null, features: [],
    choices: front.choices.map(({ letter, text }) => ({ letter, text, tag: null, percent: null, responseCount: null, correct: false, explanation: null })) };
  return { title: front.title, type: front.type, answer: "", stem: front.stem, rc: { passage, question } };
}

/** Student route data comes only from the generated front projection. It never reads the shared question bank or RC source loader. */
export function useStudentAsked(qid: string | null | undefined): { asked?: Asked; loading: boolean; error: boolean } {
  const pt = qid?.startsWith("rc:") ? Number(/^rc:(\d+)\./.exec(qid)?.[1]) : Number(/^PT(\d+)-/.exec(qid ?? "")?.[1]);
  const query = useQuery({ queryKey: ["live-student-fronts", pt], queryFn: () => loadLiveFrontSet(pt), enabled: !!qid && Number.isSafeInteger(pt) && pt > 0, staleTime: Infinity, retry: 1,
    select: (fronts) => fronts.find((front) => front.qid === qid) });
  const asked = React.useMemo(() => query.data ? fromFront(query.data) : undefined, [query.data]);
  return { asked, loading: !!qid && query.isPending, error: query.isError || (!!qid && !query.isPending && query.data == null) };
}
