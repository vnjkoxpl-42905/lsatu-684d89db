import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useQuestionBank } from "@/contexts/QuestionBankContext";
import { loadPreptest } from "@/features/rc/lib/rcBank";
import type { RcPassage, RcQuestion } from "@/features/rc/lib/rcTypes";
import { questionBank, type LRQuestion } from "@/lib/questionLoader";
import { rcIn, type RcSpot } from "./rc";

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
