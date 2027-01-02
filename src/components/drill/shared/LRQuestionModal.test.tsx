import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { questionBank } from "@/lib/questionLoader";
import LRQuestionModal from "./LRQuestionModal";

vi.mock("@/contexts/QuestionBankContext", () => ({ useQuestionBank: () => ({ isLoading: false }) }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "s1" } }) }));
vi.mock("@/hooks/useClassId", () => ({ useClassId: () => ({ classId: "c1" }) }));
vi.mock("@/hooks/useLrExplanation", () => ({ useLrExplanation: () => ({ data: undefined }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({ insert: async () => ({ error: null }) }) } }));

const inline = {
  id: "cap-1", number: 3, stimulus: "Every gardener grows tomatoes.", questionStem: "Which one must be true?",
  answerChoices: { A: "Ana is a gardener.", B: "Ana is not a gardener." }, correctAnswer: "B",
  explanations: { B: { verdict: "correct" as const, whyCorrect: "She grows none." } },
};
const row = (letter: string) => screen.getByRole("button", { name: letter }).closest("li")!;

describe("LRQuestionModal", () => {
  it("hides the answer until it is submitted, then reports the pick once", () => {
    const onSubmit = vi.fn();
    const onClose = vi.fn();
    render(<LRQuestionModal inline={inline} onSubmit={onSubmit} onClose={onClose} />);
    expect(screen.getByRole("button", { name: "Submit answer" })).toBeDisabled();
    expect(screen.queryByText("She grows none.")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "A" }));
    expect(row("A")).toHaveAttribute("data-state", "picked");
    fireEvent.click(screen.getByRole("button", { name: "Submit answer" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({ key: "A", correct: false });
    expect(screen.getByText("Incorrect, the answer is B")).toBeInTheDocument();
    expect(row("A")).toHaveTextContent("Your answer, incorrect");
    expect(screen.getByText("She grows none.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("ends a set with Done, and keeps its own framing in place of Directions", () => {
    vi.spyOn(questionBank, "getQuestion").mockImplementation((qid) => ({
      qid, qnum: Number(qid.slice(1)), stimulus: "S", questionStem: `Stem ${qid}`, answerChoices: inline.answerChoices, correctAnswer: "B",
    }) as never);
    render(<LRQuestionModal initialQid="q2" queue={["q1", "q2"]} onClose={vi.fn()} />);
    expect(screen.getByText("Stem q2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next question" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Directions" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "B" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit answer" }));
    expect(screen.getByRole("button", { name: "Done" })).toBeInTheDocument();
  });

  it("closes on Escape", () => {
    const onClose = vi.fn();
    render(<LRQuestionModal inline={inline} onClose={onClose} />);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
