// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SittingPart } from "@/lib/sittingReview";

const bank = vi.hoisted(() => ({ isLoading: false, error: null as string | null }));
const ahead = vi.hoisted(() => vi.fn());
vi.mock("@/contexts/QuestionBankContext", () => ({ useQuestionBank: () => bank }));
// The walk and the RC panes have their own tests. Here we prove what they are handed.
vi.mock("@/components/drill/SectionReviewWalk", () => ({
  default: ({ session, initialIndex, bare, pickLabel, useQuestionNumbers, brResults, savedCorrectAnswers, onAnswerShownChange }: {
    session: { questionQueue: string[]; attempts: Map<string, { selectedAnswer: string | null }> }; initialIndex: number;
    bare: boolean; pickLabel: string; useQuestionNumbers: boolean; brResults: Array<{ qid: string; brAnswer: string }> | null;
    savedCorrectAnswers: Record<string, string>; onAnswerShownChange: (shown: boolean) => void;
  }) => (
    <div data-testid="walk" data-qid={session.questionQueue[initialIndex]}
      data-pick={session.attempts.get(session.questionQueue[initialIndex])?.selectedAnswer ?? ""}
      data-credited={savedCorrectAnswers[session.questionQueue[initialIndex]]} data-bare={String(bare)} data-label={pickLabel}
      data-numbers={String(useQuestionNumbers)} data-br={brResults?.map((r) => `${r.qid}:${r.brAnswer}`).join(",") ?? ""}>
      <input aria-label="Find" />
      <button type="button" onClick={() => onAnswerShownChange(false)}>Try again</button>
      <button type="button" onClick={() => onAnswerShownChange(true)}>Show answer</button>
    </div>
  ),
}));
vi.mock("@/pages/teacher/students/AnalyticsQuestionReview", () => ({
  RcReviewBody: ({ target, quiet }: { target: { questionId: number; selectedAnswer: string | null }; quiet: boolean }) =>
    <div data-testid="rc" data-qid={target.questionId} data-pick={target.selectedAnswer ?? ""} data-quiet={String(quiet)} />,
  usePassageAhead: ahead,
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
  { id: "leg-2", kind: "lr", section: 4, legIndex: 2, title: "Section 3 · Logical Reasoning", status: "missing", unfinished: true, questions: [
    { ...base, key: "PT154-S4-Q1", label: "PT154.S4.Q1", qnum: 1, answer: null, correctAnswer: "A", correct: false, timeMs: null },
  ] },
];

const at = { search: "", state: null as unknown };
function Where() {
  const location = useLocation();
  const navigate = useNavigate();
  at.search = location.search;
  at.state = location.state;
  return <button type="button" onClick={() => navigate(-1)}>browser back</button>;
}
function show(props: Partial<Parameters<typeof SittingQuestions>[0]> = {}, entry: string | { pathname: string; search: string; state: unknown } = "/results") {
  return render(
    <MemoryRouter initialEntries={["/before", entry]} initialIndex={1}>
      <Where />
      <SittingQuestions parts={parts} title="PT154" self backLabel="Back to results" {...props} />
    </MemoryRouter>,
  );
}
const open = (label: string) => fireEvent.click(screen.getByRole("button", { name: `Review ${label}` }));
const position = () => within(screen.getByRole("dialog")).getByText(/^\d+ of \d+( missed)?$/).textContent;
const arrow = (key: string, target: Element = screen.getByRole("dialog"), init = {}) => fireEvent.keyDown(target, { key, ...init });

beforeEach(() => { bank.isLoading = false; bank.error = null; ahead.mockClear(); });
afterEach(cleanup);

describe("the question list", () => {
  it("lists every question with its outcome in words, blanks counted as missed", () => {
    show();
    const lr = screen.getByRole("region", { name: "Section 1 · Logical Reasoning" });
    expect(within(lr).getByText("1 of 2 right on first answer")).toBeInTheDocument();
    expect(within(lr).getByText(", missed; correct answer D")).toBeInTheDocument();
    expect(within(lr).getByText("Blind review: D")).toBeInTheDocument();
    expect(within(lr).getByText(", flagged")).toBeInTheDocument();
    expect(within(lr).getByRole("columnheader", { name: "Correct answer" })).toBeInTheDocument();
    const rc = screen.getByRole("region", { name: "Section 2 · Reading Comprehension" });
    expect(within(rc).getByText("Blank")).toBeInTheDocument();
    // Once on the map, once in the list.
    expect(screen.getAllByText("This section was not finished.")).toHaveLength(2);
  });

  it("filters to missed questions, and keeps the filter in the address", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Missed (2)" }));
    expect(at.search).toBe("?show=missed");
    expect(screen.queryByRole("button", { name: "Review PT154.S1.Q1" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Review PT154.S3.Q2" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(at.search).toBe("");
  });

  it("opens from anywhere in the row, once", async () => {
    show();
    fireEvent.click(screen.getAllByText("Flaw")[0]);
    expect(await screen.findByTestId("walk")).toHaveAttribute("data-qid", "PT154-S1-Q1");
    fireEvent.click(screen.getByText("browser back"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    open("PT154.S1.Q2");
    fireEvent.click(screen.getByText("browser back"));
    // One press of the chevron is one entry, so one Back is enough.
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getAllByRole("table")).toHaveLength(2);
  });

  it("offers no review when nothing can be opened", () => {
    show({ self: false, parts: [{ id: "s", kind: "lr", section: 2, status: "sealed", sealedReason: "blind-review", questions: [] }] });
    expect(screen.getByText("Answers open once the blind review of this section is done.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Review/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Show" })).not.toBeInTheDocument();
  });

  it("says an empty section has no saved answers, not that none were missed", () => {
    show({ parts: [{ id: "s", kind: "lr", section: 2, status: "released", questions: [] }] });
    // One section needs no index to jump between sections.
    expect(screen.queryByRole("navigation", { name: "Sections" })).not.toBeInTheDocument();
    expect(screen.getByText("This section has no saved answers to show.")).toBeInTheDocument();
    expect(screen.queryByText("No missed questions in this section.")).not.toBeInTheDocument();
  });
});

describe("the map of the sitting", () => {
  const bar = (name: string | RegExp) => screen.getByRole("button", { name });

  it("says what each bar shows, opens its question, and gives focus back to the bar", async () => {
    show();
    expect(bar("Question 2, Flaw, Left blank, answer E")).toHaveAttribute("data-outcome", "blank");
    fireEvent.click(bar("Question 2, Flaw, Picked C, answer D, blind review D, 1:30"));
    expect(await screen.findByTestId("walk")).toHaveAttribute("data-qid", "PT154-S1-Q2");
    expect(position()).toBe("2 of 4");
    fireEvent.click(screen.getByRole("button", { name: "Back to results" }));
    await waitFor(() => expect(bar("Question 2, Flaw, Picked C, answer D, blind review D, 1:30")).toHaveFocus());
  });

  const bubbles = (name: string | RegExp) => Object.fromEntries([...bar(name).querySelectorAll<HTMLElement>(".sheet-bubble[data-state]")]
    .map((node) => [node.textContent, node.dataset.state]));

  it("fills in what was picked and marks the correct answer", () => {
    show();
    expect(bubbles("Question 1, Flaw, B, right, 1:00")).toEqual({ B: "right" });
    // Missed, then fixed in blind review.
    expect(bubbles(/^Question 2, Flaw, Picked C/)).toEqual({ C: "missed", D: "won" });
    expect(bubbles("Question 2, Flaw, Left blank, answer E")).toEqual({ E: "blank" });
    cleanup();
    const again = (blindReviewAnswer: string | null) => show({ parts: [{ ...parts[0], questions: [{ ...parts[0].questions[1], blindReviewAnswer }] }] });
    again("A");
    expect(bubbles(/^Question 2/)).toEqual({ A: "again", C: "missed", D: "key" });
    cleanup();
    // Blind review kept the same wrong answer, so there is nothing new to mark.
    again("C");
    expect(bubbles("Question 2, Flaw, Picked C, answer D, 1:30")).toEqual({ C: "missed", D: "key" });
  });

  it("shows no answers for a section that cannot be read yet", () => {
    show({ parts: [parts[0], { ...parts[0], id: "sealed", status: "sealed", sealedReason: "blind-review" }] });
    expect(document.querySelectorAll(".sheet-column")).toHaveLength(2);
  });

  it("is one Tab stop a section, with arrows along it", () => {
    show();
    const first = bar("Question 1, Flaw, B, right, 1:00");
    const second = bar("Question 2, Flaw, Picked C, answer D, blind review D, 1:30");
    expect([first.tabIndex, second.tabIndex]).toEqual([0, -1]);
    act(() => first.focus());
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(second).toHaveFocus();
    expect([first.tabIndex, second.tabIndex]).toEqual([-1, 0]);
    fireEvent.keyDown(second, { key: "ArrowRight" });
    expect(second).toHaveFocus();
  });
});

describe("missed by type", () => {
  const typed = parts.map((part, p) => ({ ...part, questions: part.questions.map((q) => ({ ...q, qtype: p === 1 ? "Inference" : "Flaw", answer: q.answer ?? "C" })) }));

  it("narrows the list and the walk to one type, and clears", () => {
    show({ parts: typed });
    fireEvent.click(screen.getByRole("button", { name: "Inference 1 of 2 missed" }));
    expect(at.search).toBe("?type=Inference&show=missed");
    expect(screen.getByRole("button", { name: "Missed (1)" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Review PT/ })).toHaveLength(1);
    expect(screen.queryByRole("region", { name: "Section 1 · Logical Reasoning" })).not.toBeInTheDocument();
    open("PT154.S3.Q2");
    expect(position()).toBe("1 of 1 missed");
    fireEvent.click(screen.getByText("browser back"));
  });

  it("reviews every miss from the main button, whatever type is chosen", async () => {
    show({ parts: typed }, "/results?type=Inference&show=missed");
    fireEvent.click(screen.getByRole("button", { name: "Review missed questions" }));
    await screen.findByTestId("walk");
    expect(position()).toBe("1 of 2 missed");
  });

  it("never blames a question type for a blank", () => {
    show();
    expect(screen.queryByRole("button", { name: /of \d+ missed$/ })).not.toBeInTheDocument();
  });

  it("ignores a type the sitting never had, and says nothing when there is only one", () => {
    show({}, "/results?type=Nonsense");
    expect(screen.getAllByRole("button", { name: /^Review PT/ })).toHaveLength(4);
    expect(screen.queryByRole("region", { name: "Missed by question type" })).not.toBeInTheDocument();
  });
});

describe("the question viewer", () => {
  it("walks only the missed questions, across sections, and finishes on the last", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Review missed questions" }));
    const walk = await screen.findByTestId("walk");
    expect(walk.dataset).toMatchObject({ qid: "PT154-S1-Q2", pick: "C", credited: "D", bare: "true", numbers: "true", label: "Your answer", br: "PT154-S1-Q2:D" });
    expect(at.search).toBe("?leg=0&q=PT154-S1-Q2&show=missed");
    expect(position()).toBe("1 of 2 missed");
    expect(ahead).toHaveBeenLastCalledWith(10);
    expect(screen.getByRole("dialog")).toHaveTextContent("MissedPicked CAnswer D");
    expect(within(screen.getByRole("dialog")).getByText("Flagged")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByTestId("rc").dataset).toMatchObject({ qid: "482", pick: "", quiet: "true" });
    expect(within(screen.getByRole("dialog")).getByText("Left blank")).toBeInTheDocument();
    expect(position()).toBe("2 of 2 missed");
    expect(screen.queryByRole("button", { name: "Next" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Finish" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole("button", { name: "Review PT154.S3.Q2" })).toHaveFocus());
    expect(at.search).toBe("");
  });

  it("takes the answer out of the header while the student tries again", () => {
    show();
    open("PT154.S1.Q2");
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Answer D");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(dialog).not.toHaveTextContent(/answer D/i);
    expect(dialog).toHaveTextContent("Missed");
    fireEvent.click(screen.getByRole("button", { name: "Show answer" }));
    expect(dialog).toHaveTextContent("Answer D");
    // A question left mid-try does not hide the next one's answer.
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(dialog).toHaveTextContent("Answer A");
  });

  it("offers no blind review of a saved section's question nobody revisited", () => {
    const [lr] = parts;
    const stat = (q: (typeof lr.questions)[number]) => ({ qid: q.key, qnum: q.qnum, qtype: "Flaw", difficulty: 3, initialAnswer: q.answer, correctAnswer: q.correctAnswer, initialCorrect: q.correct, timeMs: 1, switchCount: 0, flagged: false });
    const br = (qid: string, brTouched: boolean) => ({ qid, preAnswer: "C", preCorrect: false, brAnswer: "D", brRationale: "", brTimeMs: 0, brTouched, brChanged: true, correct: true });
    const row = { questions: lr.questions.map(stat), brResults: [br("PT154-S1-Q1", false), br("PT154-S1-Q2", true)] } as never;
    show({ parts: [{ ...lr, row }] });
    open("PT154.S1.Q1");
    expect(screen.getByTestId("walk")).toHaveAttribute("data-br", "PT154-S1-Q2:D");
  });

  it("keeps the place in the address and goes back to the list, not off the page", async () => {
    show();
    open("PT154.S1.Q1");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(at.search).toBe("?leg=1&q=481");
    fireEvent.click(screen.getByText("browser back"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole("button", { name: "Review PT154.S3.Q1" })).toHaveFocus());
  });

  it("steps with the arrow keys, and leaves them alone where they mean something else", () => {
    show();
    open("PT154.S1.Q1");
    arrow("ArrowLeft");
    expect(position()).toBe("1 of 4");
    arrow("ArrowRight", screen.getByLabelText("Find"));
    arrow("ArrowRight", undefined, { altKey: true });
    const popup = document.createElement("div");
    document.body.append(popup);
    arrow("ArrowRight", popup);
    popup.remove();
    expect(position()).toBe("1 of 4");
    for (let i = 0; i < 9; i++) arrow("ArrowRight");
    // Right on the last question stays put. Only Finish closes.
    expect(position()).toBe("4 of 4");
    arrow("ArrowLeft");
    expect(position()).toBe("3 of 4");
  });

  it("says which questions in the section were missed, and jumps to one", () => {
    show();
    open("PT154.S1.Q1");
    const strip = screen.getByRole("list", { name: "Questions in this section" });
    expect(within(strip).getByRole("button", { name: "Question 1, correct" })).toHaveAttribute("aria-current", "true");
    fireEvent.click(within(strip).getByRole("button", { name: "Question 2, missed" }));
    expect(screen.getByTestId("walk")).toHaveAttribute("data-qid", "PT154-S1-Q2");
  });

  it("opens a Review queue link by bare RC id, closes to the list, and keeps where it came from", async () => {
    show({}, "/results?leg=1&q=482&returnTo=%2Freview%2Fto-review");
    expect(screen.getByTestId("rc")).toHaveAttribute("data-qid", "482");
    fireEvent.click(screen.getByRole("button", { name: "Back to results" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(at.search).toBe("?returnTo=%2Freview%2Fto-review");
  });

  it("walks every question when a link opens one the Missed filter hides", () => {
    show({}, "/results?leg=1&q=481&show=missed");
    expect(position()).toBe("3 of 4");
    // Landing on a missed question does not shrink the list halfway through.
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(position()).toBe("4 of 4");
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(position()).toBe("3 of 4");
  });

  it.each(["?leg=9&q=481", "?leg=&q=PT154-S1-Q1", "?leg=0&q=nope", "?leg=2&q=PT154-S4-Q1", "?q=481"])("opens nothing for %s", (search) => {
    show({}, `/results${search}`);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps the state the page arrived with", async () => {
    show({}, { pathname: "/results", search: "", state: { openedSitting: true } });
    open("PT154.S1.Q1");
    expect(at.state).toEqual({ openedSitting: true, openedQuestion: true });
    fireEvent.click(screen.getByRole("button", { name: "Back to results" }));
    await waitFor(() => expect(at.state).toEqual({ openedSitting: true }));
  });

  it("goes back once when Close is pressed twice", async () => {
    show();
    open("PT154.S1.Q1");
    const back = screen.getByRole("button", { name: "Back to results" });
    act(() => { back.click(); back.click(); });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getAllByRole("table")).toHaveLength(2);
  });

  it("waits for the question bank instead of saying the text is gone", () => {
    bank.isLoading = true;
    show();
    open("PT154.S1.Q1");
    expect(screen.getByText("Loading question…")).toBeInTheDocument();
    expect(screen.queryByTestId("walk")).not.toBeInTheDocument();
  });

  it("says the bank failed to load instead of saying the question left it", () => {
    bank.error = "offline";
    show();
    open("PT154.S1.Q1");
    expect(screen.getByRole("alert")).toHaveTextContent("This question could not be loaded.");
    expect(screen.queryByTestId("walk")).not.toBeInTheDocument();
  });

  it("shows practice links only where they are allowed, and names the student to a teacher", () => {
    const { unmount } = show({ showPracticeLinks: true });
    open("PT154.S3.Q1");
    expect(screen.getByRole("link", { name: "Review in RC player" })).toHaveAttribute("href", "/rc/drill?q=481");
    unmount();
    show({ self: false });
    open("PT154.S1.Q1");
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByTestId("walk")).toHaveAttribute("data-label", "Student's answer");
  });
});
