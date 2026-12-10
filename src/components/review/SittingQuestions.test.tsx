// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SittingPart } from "@/lib/sittingReview";

const bank = vi.hoisted(() => ({ isLoading: false }));
vi.mock("@/contexts/QuestionBankContext", () => ({ useQuestionBank: () => bank }));
// The walk and the RC panes have their own tests. Here we prove what they are handed.
vi.mock("@/components/drill/SectionReviewWalk", () => ({
  default: ({ session, initialIndex, initialShowAnswers, useQuestionNumbers, brResults, savedCorrectAnswers, headerExtras, onBack, onIndexChange }: {
    session: { questionQueue: string[]; attempts: Map<string, { selectedAnswer: string | null }> }; initialIndex: number;
    initialShowAnswers: boolean; useQuestionNumbers: boolean; brResults: Array<{ qid: string; brAnswer: string }> | null;
    savedCorrectAnswers: Record<string, string>; headerExtras: (qid: string) => ReactNode; onBack: () => void; onIndexChange: (i: number) => void;
  }) => (
    <div data-testid="walk" data-queue={session.questionQueue.join(",")} data-index={initialIndex}
      data-pick={session.attempts.get(session.questionQueue[initialIndex])?.selectedAnswer ?? ""}
      data-credited={savedCorrectAnswers[session.questionQueue[initialIndex]]}
      data-shown={String(initialShowAnswers)} data-numbers={String(useQuestionNumbers)} data-br={brResults?.map((r) => `${r.qid}:${r.brAnswer}`).join(",") ?? ""}>
      {headerExtras(session.questionQueue[initialIndex])}
      <button type="button" onClick={() => onIndexChange(initialIndex + 1)}>walk next</button>
      <button type="button" onClick={onBack}>close walk</button>
    </div>
  ),
}));
vi.mock("@/pages/teacher/students/AnalyticsQuestionReview", () => ({
  default: ({ target, position, backLabel, actions, onPrevious, onNext, onClose }: {
    target: { label: string; selectedAnswer: string | null }; position: string; backLabel: string; actions: ReactNode;
    onPrevious?: () => void; onNext?: () => void; onClose: () => void;
  }) => (
    <div role="dialog" aria-label={target.label} data-pick={target.selectedAnswer ?? ""}>
      <p>{position}</p>{actions}
      <button type="button" disabled={!onPrevious} onClick={onPrevious}>Previous</button>
      <button type="button" disabled={!onNext} onClick={onNext}>Next</button>
      <button type="button" onClick={onClose}>{backLabel}</button>
    </div>
  ),
}));

import SittingQuestions from "./SittingQuestions";

const base = { difficulty: null, qtype: "Flaw" };
const parts: SittingPart[] = [
  { id: "leg-0", kind: "lr", section: 1, legIndex: 0, title: "Section 1 · Logical Reasoning", status: "released", questions: [
    { ...base, key: "PT154-S1-Q1", label: "PT154.S1.Q1", qnum: 1, answer: "B", correctAnswer: "B", correct: true, timeMs: 59600, href: "/drill?q=1" },
    { ...base, key: "PT154-S1-Q2", label: "PT154.S1.Q2", qnum: 2, answer: "C", correctAnswer: "D", correct: false, timeMs: 90000, blindReviewAnswer: "D", flagged: true, href: "/drill?q=2" },
  ] },
  { id: "leg-1", kind: "rc", section: 3, legIndex: 1, title: "Section 2 · Reading Comprehension", status: "released", questions: [
    { ...base, key: "rc:481", label: "PT154.S3.Q1", qnum: 1, answer: "A", correctAnswer: "A", correct: true, timeMs: null, href: "/rc/drill?q=481", rc: { questionId: 481, passageId: 9 } },
    { ...base, key: "rc:482", label: "PT154.S3.Q2", qnum: 2, answer: null, correctAnswer: "E", correct: false, timeMs: null, href: "/rc/drill?q=482", rc: { questionId: 482, passageId: 10 } },
  ] },
  { id: "leg-2", kind: "lr", section: 4, legIndex: 2, title: "Section 3 · Logical Reasoning", status: "missing", unfinished: true, questions: [] },
];

const view = (props: Partial<Parameters<typeof SittingQuestions>[0]> = {}) =>
  <SittingQuestions parts={parts} title="PT154" self backLabel="Back to results" {...props} />;

beforeEach(() => { bank.isLoading = false; });
afterEach(cleanup);

describe("SittingQuestions", () => {
  it("lists every question with its outcome in words, blanks counted as missed", () => {
    render(view());
    const lr = screen.getByRole("region", { name: "Section 1 · Logical Reasoning" });
    expect(within(lr).getByText("1 of 2 right on first answer")).toBeInTheDocument();
    expect(within(lr).getByText(", missed; correct answer D")).toBeInTheDocument();
    expect(within(lr).getByText("Blind review: D")).toBeInTheDocument();
    expect(within(lr).getByText(", flagged")).toBeInTheDocument();
    // Once in the Time column, once under the answer for phones.
    expect(within(lr).getAllByText("1:00")).toHaveLength(2);
    const rc = screen.getByRole("region", { name: "Section 2 · Reading Comprehension" });
    expect(within(rc).getByText("Blank")).toBeInTheDocument();
    expect(screen.getByText("This section was not finished.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Missed (2)" })).toBeInTheDocument();
  });

  it("filters to missed questions, blanks included", () => {
    render(view());
    fireEvent.click(screen.getByRole("button", { name: "Missed (2)" }));
    expect(screen.queryByRole("button", { name: "Review PT154.S1.Q1" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Review PT154.S1.Q2" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Review PT154.S3.Q2" })).toBeInTheDocument();
  });

  it("walks one LR section with its own numbers and the correct answer showing", async () => {
    render(view());
    fireEvent.click(screen.getByRole("button", { name: "Review PT154.S1.Q1" }));
    const walk = await screen.findByTestId("walk");
    expect(walk.dataset).toMatchObject({ queue: "PT154-S1-Q1,PT154-S1-Q2", index: "0", pick: "B", credited: "B", shown: "true", numbers: "true", br: "PT154-S1-Q2:D" });
    // Focus comes back to the question that was open last, not the one clicked first.
    fireEvent.click(screen.getByRole("button", { name: "walk next" }));
    fireEvent.click(screen.getByRole("button", { name: "close walk" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Review PT154.S1.Q2" })).toHaveFocus());
  });

  it("waits for the question bank instead of saying the text is gone", async () => {
    bank.isLoading = true;
    render(view());
    fireEvent.click(screen.getByRole("button", { name: "Review PT154.S1.Q1" }));
    expect(await screen.findByText("Loading questions…")).toBeInTheDocument();
    expect(screen.queryByTestId("walk")).not.toBeInTheDocument();
  });

  it("steps through the RC questions of a section and stops at both ends", () => {
    render(view());
    fireEvent.click(screen.getByRole("button", { name: "Review PT154.S3.Q1" }));
    expect(screen.getByText("Question 1 of 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("dialog", { name: "PT154.S3.Q2" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  it("opens a Review queue link once, by bare RC question id, and stays closed after", () => {
    const { rerender } = render(view({ initialTarget: { legIndex: 1, question: "482" } }));
    expect(screen.getByRole("dialog", { name: "PT154.S3.Q2" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back to results" }));
    rerender(view({ initialTarget: { legIndex: 1, question: "482" } }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows practice links only where they are allowed", () => {
    const { unmount } = render(view({ showPracticeLinks: true }));
    fireEvent.click(screen.getByRole("button", { name: "Review PT154.S3.Q1" }));
    expect(screen.getByRole("link", { name: "Review in RC player" })).toHaveAttribute("href", "/rc/drill?q=481");
    unmount();
    render(view());
    fireEvent.click(screen.getByRole("button", { name: "Review PT154.S3.Q1" }));
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("keeps a section sealed until its blind review is done", () => {
    render(view({ self: false, parts: [{ id: "s", kind: "lr", section: 2, status: "sealed", sealedReason: "blind-review", questions: [] }] }));
    expect(screen.getByText("Answers open once the blind review of this section is done.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});
