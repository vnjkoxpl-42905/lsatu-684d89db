import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { StudentAnalyticsView } from "./DossierAnalytics";

vi.mock("@/lib/studentAnalytics", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/studentAnalytics")>()),
  loadStudentPractice: async () => ({
    attempts: [], drills: [],
    practiceTests: [{ id: "run1", pt: 154, status: "complete", completed_at: "2026-12-06T18:00:00Z", raw_correct: 42, raw_total: 78, scaled_score: 148 }],
    sections: [
      { id: "s1", pt: 154, section: 1, mode: "full-section", initial_score: 1, initial_total: 2, br_used: false, br_score: null, br_total: null, completed_at: "2026-12-06T16:02:00Z", time_taken_ms: 1, practice_test_run_id: "run1" },
    ],
  }),
}));

const loadSittingReview = vi.fn(async () => [
  { id: "s1", kind: "lr", section: 1, status: "released", questions: [
    { key: "q1", label: "PT154.S1.Q1", qnum: 1, qtype: "Flaw", difficulty: 3, answer: "B", correctAnswer: "B", correct: true, timeMs: 60000 },
    { key: "q2", label: "PT154.S1.Q2", qnum: 2, qtype: "Weaken", difficulty: 3, answer: "C", correctAnswer: "D", correct: false, timeMs: 90000 },
  ], row: { pt: 154, section: 1, questions: [] } },
  { id: "rc:x", kind: "rc", section: 3, status: "released", questions: [
    { key: "rc:5", label: "PT154.S3.Q1", qnum: 1, qtype: "Main Point", difficulty: 2, answer: "A", correctAnswer: "A", correct: true, timeMs: 1000, rc: { questionId: 5, passageId: 9 } },
  ] },
]);
vi.mock("@/lib/sittingReview", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/sittingReview")>()),
  loadSittingReview: (...args: unknown[]) => loadSittingReview(...(args as [])),
}));

vi.mock("@/components/section-report/sectionWalkAdapter", () => ({
  sectionHistoryToWalkSession: () => ({
    session: { questionQueue: ["q1", "q2"], attempts: new Map([["q1", { selectedAnswer: "B" }], ["q2", { selectedAnswer: "C" }]]) },
    brResults: null, savedCorrectAnswers: { q1: "B", q2: "D" }, savedStatsByQid: {},
  }),
}));
vi.mock("@/components/drill/SectionReviewWalk", () => ({
  default: ({ session, initialIndex }: { session: { questionQueue: string[] }; initialIndex: number }) => (
    <div data-testid="walk">walk {initialIndex + 1} of {session.questionQueue.length}</div>
  ),
}));
vi.mock("./AnalyticsQuestionReview", () => ({
  default: () => null,
  RcReviewBody: ({ target, pickLabel }: { target: { label: string }; pickLabel: string }) => <div data-testid="rc">{target.label} {pickLabel}</div>,
  usePassageAhead: () => {},
}));
vi.mock("@/contexts/QuestionBankContext", () => ({ useQuestionBank: () => ({ isLoading: false }) }));
vi.mock("./StudentDossier", () => ({ useDossier: () => ({ studentId: "s1", studentName: "Alex" }) }));
vi.mock("./AnalyticsInsights", () => ({ default: () => null }));
vi.mock("./PracticeRatingCard", () => ({ default: () => null }));

function BrowserBack() {
  const navigate = useNavigate();
  return <button type="button" onClick={() => navigate(-1)}>browser back</button>;
}

function renderView(entry = "/analytics") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/before", entry]} initialIndex={1}>
        <BrowserBack />
        <StudentAnalyticsView studentId="s1" studentName="Alex" runHref={() => "/x"} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("PrepTest and section review", () => {
  it("opens a PrepTest question by question and walks the whole sitting", async () => {
    renderView();
    fireEvent.click(within(await screen.findByRole("navigation", { name: "Analytics sections" })).getByRole("button", { name: "PrepTests" }));
    const row = screen.getByRole("button", { name: /PT154/ });
    expect(row).toBeEnabled();
    fireEvent.click(row);

    const lr = await screen.findByRole("region", { name: "Section 1 · Logical Reasoning" });
    expect(within(lr).getByText("1 of 2 right on first answer")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Section 3 · Reading Comprehension" })).toBeInTheDocument();

    fireEvent.click(within(lr).getByRole("button", { name: "Review PT154.S1.Q2" }));
    expect(await screen.findByTestId("walk")).toHaveTextContent("walk 2 of 2");
    fireEvent.click(screen.getByRole("button", { name: "Back to PT154" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Missed (1)" }));
    expect(within(lr).queryByRole("button", { name: "Review PT154.S1.Q1" })).not.toBeInTheDocument();
    expect(within(lr).getByRole("button", { name: "Review PT154.S1.Q2" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Back to PrepTests" }));
    expect(await screen.findByRole("button", { name: /PT154/ })).toBeInTheDocument();
  });

  it("opens a Reading Comprehension question in its own review", async () => {
    renderView();
    fireEvent.click(within(await screen.findByRole("navigation", { name: "Analytics sections" })).getByRole("button", { name: "PrepTests" }));
    fireEvent.click(screen.getByRole("button", { name: /PT154/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Review PT154.S3.Q1" }));
    expect(await screen.findByTestId("rc")).toHaveTextContent("PT154.S3.Q1 Student's answer");
  });

  it("goes back one thing at a time: the question, then the sitting", async () => {
    renderView();
    fireEvent.click(within(await screen.findByRole("navigation", { name: "Analytics sections" })).getByRole("button", { name: "PrepTests" }));
    fireEvent.click(screen.getByRole("button", { name: /PT154/ }));
    await waitFor(() => expect(screen.getByRole("heading", { level: 3, name: "PT154" })).toHaveFocus());
    fireEvent.click(await screen.findByRole("button", { name: "Review missed questions" }));
    expect(await screen.findByTestId("walk")).toHaveTextContent("walk 2 of 2");
    fireEvent.click(screen.getByText("browser back"));
    await waitFor(() => expect(screen.queryByTestId("walk")).not.toBeInTheDocument());
    expect(screen.getByRole("region", { name: "Section 1 · Logical Reasoning" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "browser back" }));
    await waitFor(() => expect(screen.getByRole("button", { name: /PT154/ })).toHaveFocus());
  });

  it("goes back once when Back is pressed twice", async () => {
    renderView();
    fireEvent.click(within(await screen.findByRole("navigation", { name: "Analytics sections" })).getByRole("button", { name: "PrepTests" }));
    fireEvent.click(screen.getByRole("button", { name: /PT154/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Review missed questions" }));
    fireEvent.click(screen.getByRole("button", { name: "Back to PT154" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const back = screen.getByRole("button", { name: "Back to PrepTests" });
    act(() => { back.click(); back.click(); });
    const row = await screen.findByRole("button", { name: /PT154/ });
    // And the next visit can still be closed.
    fireEvent.click(row);
    fireEvent.click(await screen.findByRole("button", { name: "Back to PrepTests" }));
    expect(await screen.findByRole("button", { name: /PT154/ })).toBeInTheDocument();
  });

  it("takes the open question and filter with it when a linked sitting closes", async () => {
    renderView("/analytics?sitting=pt:run1&show=missed");
    expect(await screen.findByRole("button", { name: "Missed (1)" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Back to analytics" }));
    fireEvent.click(within(await screen.findByRole("navigation", { name: "Analytics sections" })).getByRole("button", { name: "PrepTests" }));
    fireEvent.click(screen.getByRole("button", { name: /PT154/ }));
    expect(await screen.findByRole("button", { name: "Missed (1)" })).toHaveAttribute("aria-pressed", "false");
  });

  it("returns to the list with browser Back, and closing leaves nothing that reopens it", async () => {
    renderView();
    fireEvent.click(within(await screen.findByRole("navigation", { name: "Analytics sections" })).getByRole("button", { name: "PrepTests" }));
    fireEvent.click(screen.getByRole("button", { name: /PT154/ }));
    await screen.findByRole("region", { name: "Section 1 · Logical Reasoning" });
    fireEvent.click(screen.getByRole("button", { name: "browser back" }));
    fireEvent.click(await screen.findByRole("button", { name: /PT154/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Back to PrepTests" }));
    await screen.findByRole("button", { name: /PT154/ });
    fireEvent.click(screen.getByRole("button", { name: "browser back" }));
    expect(screen.queryByRole("region", { name: "Section 1 · Logical Reasoning" })).not.toBeInTheDocument();
  });

  it("opens from a link and closes to the list", async () => {
    renderView("/analytics?sitting=pt:run1");
    await screen.findByRole("region", { name: "Section 1 · Logical Reasoning" });
    fireEvent.click(screen.getByRole("button", { name: "Back to analytics" }));
    expect(await screen.findByRole("navigation", { name: "Analytics sections" })).toBeInTheDocument();
  });
});
