import type { LRQuestion } from "@/lib/questionLoader";
import type { RcPassage, RcQuestion } from "@/features/rc/lib/rcTypes";

export interface LiveChoice { letter: "A" | "B" | "C" | "D" | "E"; text: string }
export interface LiveQuestionFront {
  qid: string;
  title: string;
  type: string;
  stem: string;
  choices: LiveChoice[];
  lr?: { stimulus: string };
  rc?: { passage: { passageId: number; setNumber: number; text: string; title: string | null; topic: string | null; format: string | null }; questionId: number };
}
export interface LiveWhy {
  A?: { verdict: "correct" | "incorrect"; whyCorrect?: string; whyIncorrect?: string };
  B?: { verdict: "correct" | "incorrect"; whyCorrect?: string; whyIncorrect?: string };
  C?: { verdict: "correct" | "incorrect"; whyCorrect?: string; whyIncorrect?: string };
  D?: { verdict: "correct" | "incorrect"; whyCorrect?: string; whyIncorrect?: string };
  E?: { verdict: "correct" | "incorrect"; whyCorrect?: string; whyIncorrect?: string };
}
export interface LiveQuestionReveal { answer: string; why?: LiveWhy }
export interface LiveCardPiece { t: string; p?: string; not?: boolean }
export interface LiveCardFront { id: string; set: string; title: string; ask: string; text: LiveCardPiece[]; labels: LiveCardPiece[][] }
export interface LiveCardReveal { answer: LiveCardPiece[] }

const LETTERS = ["A", "B", "C", "D", "E"] as const;
const plain = (text: string | null | undefined) => (text ?? "").replace(/[*_]/g, "");
const title = (q: { pt: number; section: number; qnum: number }) => `PrepTest ${q.pt} · Section ${q.section} · Question ${q.qnum}`;

/** Copy only material needed to render the student side of an LR question. */
export function lrFront(q: LRQuestion): LiveQuestionFront {
  return { qid: q.qid, title: title(q), type: q.qtype, stem: q.questionStem,
    choices: LETTERS.map((letter) => ({ letter, text: q.answerChoices[letter] })), lr: { stimulus: q.stimulus ?? "" } };
}

/** Copy only visible passage/question fields. Never spread a source question or passage. */
export function rcFront(spot: { pt: number; section: number; qnum: number; passageId: number }, passage: RcPassage, q: RcQuestion): LiveQuestionFront {
  return { qid: `rc:${spot.pt}.${spot.section}.${spot.qnum}:${spot.passageId}`, title: title(spot), type: q.questionType,
    stem: plain(q.prompt), choices: q.choices.map(({ letter, text }) => ({ letter, text })),
    rc: { passage: { passageId: passage.passageId, setNumber: passage.setNumber, text: passage.text, title: passage.title, topic: passage.topic, format: passage.format }, questionId: q.questionId } };
}

/** Student-safe pre-generated fronts are grouped by PrepTest to avoid thousands of tiny files. */
export function liveFrontSetUrl(pt: number) { return `/__live-data/fronts/PT${pt}.json`; }

export async function loadLiveFront(qid: string): Promise<LiveQuestionFront | null> {
  const pt = qid.startsWith("rc:") ? Number(/^rc:(\d+)\./.exec(qid)?.[1]) : Number(/^PT(\d+)-/.exec(qid)?.[1]);
  if (!Number.isSafeInteger(pt) || pt < 1) return null;
  const response = await fetch(liveFrontSetUrl(pt), { credentials: "same-origin", cache: "no-cache" });
  if (!response.ok) throw new Error(`Live question unavailable (${response.status})`);
  const data = await response.json() as { questions?: LiveQuestionFront[] };
  return data.questions?.find((question) => question.qid === qid) ?? null;
}

export async function loadLiveFrontSet(pt: number): Promise<LiveQuestionFront[]> {
  const response = await fetch(liveFrontSetUrl(pt), { credentials: "same-origin", cache: "no-cache" });
  if (!response.ok) throw new Error(`Live questions unavailable (${response.status})`);
  const data = await response.json() as { questions?: LiveQuestionFront[] };
  return data.questions ?? [];
}

/** A teacher sends one of these only after the corresponding Show answer/Show explanations action. */
export function questionReveal(answer: string): LiveQuestionReveal { return { answer }; }
export function whyReveal(why: LiveWhy): LiveQuestionReveal { return { answer: "", why }; }
export function cardReveal(answer: LiveCardPiece[]): LiveCardReveal { return { answer }; }

export async function loadLiveCardFronts(): Promise<LiveCardFront[]> {
  const response = await fetch("/__live-data/card-fronts.json", { credentials: "same-origin", cache: "no-cache" });
  if (!response.ok) throw new Error(`Live cards unavailable (${response.status})`);
  return await response.json() as LiveCardFront[];
}
