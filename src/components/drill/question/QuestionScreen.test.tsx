import * as React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "@/contexts/ThemeContext";
import type { QuestionPaneProps } from "@/components/drill/official/useQuestionPane";
import QuestionFoot from "./QuestionFoot";
import QuestionPane from "./QuestionPane";
import QuestionScreen from "./QuestionScreen";
import QuestionTopBar from "./QuestionTopBar";

const question = {
  qid: "PT900-S1-Q4",
  stimulus: "Every gardener in town grows tomatoes. Ana grows no tomatoes.",
  questionStem: "Which one of the following must be true?",
  answerChoices: { A: "Ana is a gardener.", B: "Ana is not a gardener in town.", C: "Tomatoes are popular.", D: "Ana grows peppers.", E: "Gardeners are few." },
};
const pane = (props: Partial<QuestionPaneProps> = {}) => (
  <QuestionPane
    question={question} displayNumber={4} selectedAnswer="" eliminatedAnswers={new Set()} isFlagged={false} highlights={[]} highlightMode="none"
    onAnswerSelect={vi.fn()} onEliminate={vi.fn()} onToggleFlag={vi.fn()} onTextSelection={() => false} onHighlightClick={vi.fn()} {...props}
  />
);
const row = (letter: string) => screen.getByRole("button", { name: letter }).closest("li")!;

describe("question panel", () => {
  it("never offers to cross out the chosen answer, and ignores a saved cross-out on it", () => {
    render(pane({ selectedAnswer: "B", eliminatedAnswers: new Set(["B", "C"]) }));
    expect(row("B")).toHaveAttribute("data-state", "picked");
    expect(screen.getByRole("button", { name: "B" })).toHaveAttribute("aria-pressed", "true");
    expect(within(row("B")).queryByRole("button", { name: /cross out|restore/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Restore choice C" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "C" })).toBeDisabled();
  });

  it("says the verdict in words, not only colour", () => {
    render(pane({ selectedAnswer: "A", answerRevealed: true, correctAnswer: "B" }));
    expect(within(row("B")).getByText("Correct")).toBeInTheDocument();
    expect(row("A")).toHaveTextContent("Your answer, incorrect");
  });

  it("starts each question at its top", () => {
    const view = render(pane());
    const column = view.container.querySelector<HTMLElement>(".q-right")!;
    column.scrollTop = 200;
    view.rerender(pane({ question: { ...question, qid: "PT900-S1-Q5" } }));
    expect(column.scrollTop).toBe(0);
  });
});

describe("question numbers", () => {
  const numbers = { questionQueue: ["PT900-S1-Q4", "PT900-S1-Q6", "PT900-S1-Q7"], currentIndex: 0, answeredQids: new Set(["PT900-S1-Q4", "PT900-S1-Q6"]), jumpEnabled: true, onJumpTo: vi.fn() };

  it("keeps printed numbers with gaps, names flags and answers, and jumps", () => {
    const onJumpTo = vi.fn();
    render(<QuestionFoot numbers={{ ...numbers, onJumpTo, useOfficialQuestionNumbers: true, flaggedQids: new Set(["PT900-S1-Q6"]) }} actions={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Question 6, flagged, answered" }));
    expect(onJumpTo).toHaveBeenCalledWith(1);
    fireEvent.click(screen.getByRole("button", { name: "Question 4, answered, current" }));
    expect(onJumpTo).toHaveBeenCalledTimes(1);
  });

  it("stops jumping, and says why, while the section is paused", () => {
    render(<QuestionFoot numbers={{ ...numbers, jumpEnabled: false, jumpDisabledReason: "Paused, resume to navigate" }} actions={[]} />);
    expect(screen.getByRole("button", { name: "Question 3, Paused, resume to navigate" })).toBeDisabled();
  });
});

const bar = { crumbs: [{ label: "PrepTest 900", onClick: vi.fn() }, { label: "Section 1" }], mode: "none" as const, setMode: vi.fn(), search: "", setSearch: vi.fn(), fontScale: 1, setFontScale: vi.fn() };

describe("question bar and screen", () => {
  it("hides Answer and Explanation while answers are sealed", () => {
    render(<QuestionTopBar {...bar} />);
    expect(screen.queryByRole("group", { name: "Review" })).not.toBeInTheDocument();
  });

  it("turns a marker on, and off again when it is already on", () => {
    const setMode = vi.fn();
    const view = render(<QuestionTopBar {...bar} setMode={setMode} />);
    fireEvent.click(screen.getByRole("button", { name: "Yellow highlighter" }));
    expect(setMode).toHaveBeenLastCalledWith("yellow");
    view.rerender(<QuestionTopBar {...bar} mode="yellow" setMode={setMode} />);
    fireEvent.click(screen.getByRole("button", { name: "Yellow highlighter" }));
    expect(setMode).toHaveBeenLastCalledWith("none");
  });

  it("keeps every tool on the short bar, the lesser ones named in one menu", async () => {
    const passageOnly = { on: false, onToggle: vi.fn() };
    const details = vi.fn();
    const short = (on: boolean) => (
      <QuestionTopBar {...bar} crumbs={[{ label: "Reading Comprehension", onClick: vi.fn() }, { label: "PrepTest 106 · Section 4 · Question 6", short: "PT106.S4.Q6" }]}
        passageOnly={{ ...passageOnly, on }} onOpenHelp={vi.fn()} more={[{ label: "Question details", onSelect: details }]} />
    );
    const view = render(short(false));
    expect(screen.getByRole("heading", { name: "PrepTest 106 · Section 4 · Question 6" })).toHaveTextContent("PT106.S4.Q6");
    expect(screen.getByRole("button", { name: "Reading Comprehension" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Directions" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    const menu = screen.getByRole("dialog", { name: "More" });
    expect(within(menu).getAllByRole("button").map((item) => item.textContent)).toEqual(["Passage only", "Question details", "Directions", "Get help from Joshua"]);
    fireEvent.click(within(menu).getByRole("button", { name: "Question details" }));
    expect(details).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog", { name: "More" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("button", { name: "Directions" }));
    fireEvent.keyDown(screen.getByRole("dialog", { name: /Directions/ }), { key: "Escape" });
    await waitFor(() => expect(screen.getByRole("button", { name: "More" })).toHaveFocus());
    // Hiding the questions must never hide the way back to them.
    view.rerender(short(true));
    fireEvent.click(screen.getByRole("button", { name: "Show questions" }));
    expect(passageOnly.onToggle).toHaveBeenCalledTimes(1);
  });

  it("puts the question out of reach while paused, and leaves the way back", () => {
    const onResume = vi.fn();
    render(<QuestionScreen top={<QuestionTopBar {...bar} toolsDisabled />} isPaused onResume={onResume}>{pane()}</QuestionScreen>);
    expect(screen.queryByRole("button", { name: "A" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Directions" })).toBeDisabled();
    fireEvent.click(within(screen.getByRole("dialog", { name: "Section paused" })).getByRole("button", { name: "Resume" }));
    expect(onResume).toHaveBeenCalledTimes(1);
  });

  it("follows the saved light or dark setting without touching the rest of the page", () => {
    localStorage.setItem("lsatu-theme", "dark");
    const view = render(<ThemeProvider><QuestionScreen top={null}>{pane()}</QuestionScreen></ThemeProvider>);
    expect(view.container.querySelector(".q-screen")).toHaveClass("dark");
    expect(document.documentElement).not.toHaveClass("dark");
    localStorage.removeItem("lsatu-theme");
  });
});
