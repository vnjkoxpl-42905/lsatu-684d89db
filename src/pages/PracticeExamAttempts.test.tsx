import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PracticeExamAttempts } from "./PracticeExamPages";

const state = vi.hoisted(() => ({
  access: { loading: false, is_admin: false, has_practice_access: true, has_drill_access: true },
  queries: {} as Record<string, { data?: unknown; isLoading?: boolean; isError?: boolean }>,
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "student-1" } }) }));
vi.mock("@/hooks/useUserPermissions", () => ({ useUserPermissions: () => state.access }));
vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: { queryKey: string[] }) => ({ isLoading: false, isError: false, data: undefined, ...state.queries[queryKey[0]] }),
}));

const section = (row: Record<string, unknown>) => ({ kind: "lr-section", status: "completed", preptest: 140, section: 1, startedAt: "2026-09-28T10:00:00Z", answered: 25, total: 25, correct: 20, href: "/review/section/x", ...row });
const run = (row: Record<string, unknown>) => ({ status: "in-progress", currentLeg: 1, createdAt: "2026-09-30T10:00:00Z", legs: [{ questionCount: 25, correct: 20 }, { questionCount: 27, correct: 21 }, { questionCount: 26, correct: 22 }], ...row });

function RouteProbe() {
  const location = useLocation();
  return <output aria-label="Current route">{location.pathname + location.search + JSON.stringify(location.state)}</output>;
}
const show = (path = "/practice/exams/attempts") => render(<MemoryRouter initialEntries={[path]}>
  <Routes>
    <Route path="/practice/exams/attempts" element={<><PracticeExamAttempts /><RouteProbe /></>} />
    <Route path="*" element={<RouteProbe />} />
  </Routes>
</MemoryRouter>);
const route = () => screen.getByRole("status", { name: "Current route" });
const links = () => screen.queryAllByRole("link").filter((link) => link.closest(".s-attempts"));

beforeEach(() => {
  state.access = { loading: false, is_admin: false, has_practice_access: true, has_drill_access: true };
  state.queries = {
    "practice-section-attempts": { data: [
      section({ id: "one", status: "in-progress", answered: 3, correct: null, href: "/drill?run=one" }),
      section({ id: "two", kind: "rc-section", preptest: 141, section: 2, startedAt: "2026-09-27T10:00:00Z", answered: 27, total: 27, correct: 20, href: "/rc/results/two" }),
    ] },
    "practice-exam-runs": { data: [] },
  };
});

describe("Practice Exam Attempts", () => {
  it("keeps unfinished and completed sittings distinct in the URL", () => {
    show();
    const unfinished = () => screen.queryByRole("link", { name: /PrepTest 140.*Logical Reasoning section 1.*Resume/ });
    const completed = () => screen.queryByRole("link", { name: /PrepTest 141.*Reading Comprehension section 2.*View results/ });
    expect(unfinished()).toBeInTheDocument();
    expect(completed()).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Unfinished (1)" }));
    expect(screen.getByRole("button", { name: "Unfinished (1)" })).toHaveAttribute("aria-pressed", "true");
    expect(route()).toHaveTextContent("status=unfinished");
    expect(completed()).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Completed (1)" }));
    expect(completed()).toBeInTheDocument();
    expect(unfinished()).toBeNull();
  });

  it("lists every attempt once, each under its own link, and leaves abandoned exams out", () => {
    state.queries["practice-exam-runs"] = { data: [run({ id: "r1", pt: 156 }), run({ id: "r2", pt: 148, status: "complete", currentLeg: 3 }), run({ id: "r3", pt: 101, status: "abandoned" })] };
    show();
    expect(links().map((link) => link.getAttribute("href"))).toEqual(["/practice-test/r1", "/drill?run=one", "/practice-test/r2", "/rc/results/two"].map((href) => href.startsWith("/practice-test") ? expect.stringContaining(href.slice(-2)) : href));
    expect(screen.getByRole("button", { name: "All (4)" })).toBeInTheDocument();
    expect(screen.queryByText(/PrepTest 101/)).toBeNull();
  });

  it("shows the exam's total and opens finished work on its results", () => {
    state.queries["practice-exam-runs"] = { data: [run({ id: "r2", pt: 148, status: "complete", currentLeg: 3 })] };
    show();
    const link = screen.getByRole("link", { name: /PrepTest 148/ });
    expect(link).toHaveTextContent("63 of 78correct");
    fireEvent.click(link);
    expect(route()).toHaveTextContent('{"viewResults":true}');
  });

  it("says how much was answered when a finished section has no score yet", () => {
    state.queries["practice-section-attempts"] = { data: [section({ id: "x", correct: null })] };
    show();
    const link = screen.getByRole("link", { name: /PrepTest 140/ });
    expect(link).toHaveTextContent("25 of 25 answered");
    expect(link).not.toHaveTextContent("correct");
  });

  it("never links to an attempt the account cannot resume, and leads with one it can", () => {
    state.access = { ...state.access, has_practice_access: false };
    state.queries["practice-exam-runs"] = { data: [run({ id: "locked", pt: 156 })] };
    show();
    expect(screen.queryByRole("link", { name: /PrepTest 156/ })).toBeNull();
    expect(screen.getByText("PrepTest 156").closest("li")).toHaveTextContent("Access needed to resume");
    expect(links()[0]).toHaveAttribute("href", "/drill?run=one");
    expect(links()[0]).toHaveClass("s-attempt-lead");
  });

  it("keeps an assigned exam open to a student without practice access", () => {
    state.access = { ...state.access, has_practice_access: false };
    state.queries["practice-exam-runs"] = { data: [run({ id: "given", pt: 156 })] };
    state.queries["practice-exam-assigned-pts"] = { data: new Set([156]) };
    show();
    expect(screen.getByRole("link", { name: /PrepTest 156.*Section 2 of 3.*Resume/ })).toBeInTheDocument();
  });

  it("waits for both kinds of attempt before it shows the list", () => {
    state.queries["practice-exam-runs"] = { data: [run({ id: "r1", pt: 156 })] };
    state.queries["practice-section-attempts"] = { isLoading: true };
    show();
    expect(screen.getByText("Loading your attempts…")).toBeInTheDocument();
    expect(links()).toHaveLength(0);
  });

  it("still shows what loaded when the other kind fails, and says some are missing", () => {
    state.queries["practice-exam-runs"] = { data: [run({ id: "r1", pt: 156 })] };
    state.queries["practice-section-attempts"] = { isError: true };
    show();
    expect(screen.getByRole("alert")).toHaveTextContent("Some attempts could not be loaded");
    expect(screen.getByRole("link", { name: /PrepTest 156/ })).toBeInTheDocument();
  });

  it("offers a first exam to a student with none", () => {
    state.queries["practice-section-attempts"] = { data: [] };
    show();
    expect(screen.getByRole("link", { name: "Choose a practice exam" })).toHaveAttribute("href", "/practice/exams");
    expect(screen.queryByRole("group", { name: "Filter exam attempts" })).toBeNull();
  });

  it("groups finished work by month, newest first", () => {
    state.queries["practice-section-attempts"] = { data: [section({ id: "a", startedAt: "2026-07-10T12:00:00Z" }), section({ id: "b", startedAt: "2026-09-10T12:00:00Z" }), section({ id: "c", startedAt: "2026-09-20T12:00:00Z" })] };
    show();
    const months = screen.getAllByRole("heading", { level: 3 });
    expect(months.map((month) => month.textContent)).toEqual(["September 2026", "July 2026"]);
    expect(within(months[0].parentElement!).getAllByRole("link")).toHaveLength(2);
  });
});
