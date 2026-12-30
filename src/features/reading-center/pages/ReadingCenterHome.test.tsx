vi.mock('@/hooks/useClassroomDestinationAcknowledgment',()=>({useClassroomDestinationAcknowledgment:vi.fn()}));
vi.mock('@/hooks/useClassroomItems', () => ({ useClassroomItems:()=>({data:[],isLoading:false,isError:false}) }));
vi.mock('@/hooks/useStudentWorkState', () => ({ useLoadedStudentWorkAcknowledgment: vi.fn(), useLoadedPracticeTestAcknowledgment: vi.fn() }));
// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ReadingCenterHome from "./ReadingCenterHome";

const state = vi.hoisted(() => ({ name: "Ada Park" as string | undefined, recall: { data: { assignments: [], grades: [] }, isLoading: false, isError: false, refetch: vi.fn() },
  sessions: { data: [], isLoading: false, isError: false, refetch: vi.fn() }, passages: { data: [], isLoading: false, isError: false, refetch: vi.fn() },
  progress: { data: [], isLoading: false, isError: false, refetch: vi.fn() }, rc: { entries: [], isPending: false, isLoading: false, isError: false, refetch: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "me" } }) }));
vi.mock("../hooks/useRecallDashboard", () => ({ useRecallDashboard: () => state.recall, useDashboardSessions: () => state.sessions, useDashboardProgress: () => state.progress, useDashboardPassages: () => state.passages }));
vi.mock("../components/RcTrainingProgress", () => ({ RcTrainingProgress: ({ compact }: { compact?: boolean }) => <section aria-label="RC Training progress">{compact ? "RC summary" : "RC detail"}</section> }));
vi.mock("../hooks/useReadingCenterData", () => ({ useReadingProfile: () => ({ data: state.name }) }));
vi.mock("../rc-recall/useRcHistory", () => ({ useRcHistory: () => state.rc }));

let node: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => {
  state.name = "Ada Park";
  for (const query of [state.recall, state.sessions, state.passages, state.progress, state.rc]) { query.isLoading = false; query.isError = false; query.refetch.mockClear(); }
  state.recall.data = { assignments: [], grades: [] };
  state.sessions.data = []; state.passages.data = []; state.progress.data = [];
  node = document.createElement("div"); document.body.append(node); root = createRoot(node);
});
afterEach(() => { act(() => root.unmount()); node.remove(); });
const render = () => act(() => root.render(<MemoryRouter><ReadingCenterHome /></MemoryRouter>));

describe("Reading dashboard", () => {
  it("starts with truthful empty states and links to separate activities", () => {
    render();
    expect(node.querySelector("h1")?.textContent).toMatch(/^Good (morning|afternoon|evening), Ada\.$/);
    expect(node.textContent).toContain("No graded LR runs yet");
    expect(node.textContent).toContain("No recorded reading sessions yet");
    expect(node.querySelector('a[href="/reading-center/rrc"]')).not.toBeNull();
    expect(node.querySelector('a[href="/reading-center/speed-reading"]')).not.toBeNull();
    expect(node.textContent).not.toContain("Choose your reading activity");
  });

  it("greets without a name when the profile only has an email address", () => {
    state.name = "someone@example.com";
    render();
    expect(node.querySelector("h1")?.textContent).toMatch(/^Good (morning|afternoon|evening)\.$/);
  });

  it("says what is unfinished and offers the other work beside it", () => {
    state.recall.data.assignments = ["one", "two", "three"].map((id, i) => ({ id, student_id: "me", mode: "section", status: i ? "in_progress" : "completed", title: `PT10${i}.S2`, started_at: `2026-10-1${i}T10:00:00Z`, completed_at: i ? null : "2026-10-20T10:00:00Z" })) as never[];
    render();
    expect(node.querySelector(".rcd-standing")?.textContent).toBe("Two things on your shelves are unfinished. PT102.S2 is the most recent.");
    const others = () => [...node.querySelectorAll<HTMLButtonElement>('[aria-labelledby="rcd-next"] button')];
    expect(others().map(o => o.querySelector("strong")?.textContent)).toEqual(["PT101.S2", "PT100.S2"]);
    act(() => others()[1].click());
    expect(node.querySelector('[aria-label="Recent practice"] h2')?.textContent).toBe("PT100.S2");
    expect(others().map(o => o.querySelector("strong")?.textContent)).toEqual(["PT102.S2", "PT101.S2"]);
  });

  it("includes RC Training beside the other activities", () => {
    render();
    expect(node.querySelector('[aria-label="RC Training progress"]')?.textContent).toBe("RC summary");
  });

  it("keeps RC practice within the single RC Training experience", () => {
    render();
    expect(node.querySelectorAll('[aria-label="RC Training progress"]')).toHaveLength(1);
    expect(node.querySelector('[aria-label="RC Practice"]')).toBeNull();
    expect(node.querySelector('a[href="/practice/exams?view=section&section=rc"]')).toBeNull();
  });

  it("shows a failed query as unavailable with retry rather than a false zero", () => {
    state.recall.isError = true;
    render();
    expect(node.querySelector('[aria-label="LR drills completed"]')?.textContent).toContain("Unavailable");
    expect(node.querySelector('[aria-label="LR Training progress"]')?.textContent).not.toContain("No graded LR runs");
    const retry = [...node.querySelectorAll("button")].find(button => button.textContent === "Try again")!;
    act(() => retry.click());
    expect(state.recall.refetch).toHaveBeenCalledTimes(1);
    expect(node.textContent).toContain("No recorded reading sessions yet");
  });

  it("keeps an available LR resume link when the passage collection fails", () => {
    state.recall.data.assignments = [{ id: "owned", student_id: "me", mode: "section", status: "in_progress", title: "PT101.S2", started_at: "2026-10-16T10:00:00Z" }] as never[];
    state.passages.isError = true;
    render();
    expect(node.querySelector('a[href="/reading-center/rrc/attempt/owned"]')?.textContent).toContain("Resume");
    expect(node.textContent).toContain("Some recent practice could not load");
  });

  it("opens a chosen book on the desk and moves along the shelf with the arrow keys", () => {
    state.recall.data.assignments = ["one", "two"].map((id, i) => ({ id, student_id: "me", mode: "section", status: i ? "completed" : "in_progress", title: `PT10${i}.S2`, started_at: `2026-10-1${i}T10:00:00Z`, completed_at: i ? "2026-10-11T10:00:00Z" : null })) as never[];
    render();
    const desk = () => node.querySelector('[aria-label="Recent practice"]')!;
    const spines = () => [...node.querySelectorAll<HTMLButtonElement>('[aria-label="Recent LR sections"] button')];
    // Unfinished work opens first, even though the other book is newer.
    expect(desk().querySelector("h2")?.textContent).toBe("PT100.S2");
    expect(spines().map(s => s.getAttribute("aria-pressed"))).toEqual(["false", "true"]);
    act(() => { spines()[1].focus(); spines()[1].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })); });
    expect(document.activeElement).toBe(spines()[0]);
    act(() => spines()[0].click());
    expect(desk().querySelector("h2")?.textContent).toBe("PT101.S2");
    expect(desk().querySelector("a")?.textContent).toContain("Open results");
    expect(spines().map(s => s.getAttribute("aria-pressed"))).toEqual(["true", "false"]);
  });

  it("never tells a student to start when saved RC work could not load", () => {
    state.rc.isError = true;
    render();
    const desk = node.querySelector('[aria-label="Recent practice"]')!;
    expect(desk.textContent).toContain("Your work is still saved");
    expect(desk.textContent).not.toContain("Choose where to start");
  });

  it("waits for every shelf before opening a book", () => {
    state.recall.data.assignments = [{ id: "owned", student_id: "me", mode: "section", status: "in_progress", title: "PT101.S2", started_at: "2026-10-16T10:00:00Z" }] as never[];
    state.sessions.isLoading = true;
    render();
    expect(node.querySelector('[aria-label="Recent practice"] [role="status"]')?.textContent).toContain("Loading your recent practice");
    expect(node.querySelector('[aria-label="Recent practice"] h2')).toBeNull();
  });
});
