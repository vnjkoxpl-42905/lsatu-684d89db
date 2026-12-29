import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TeacherDesign } from "@/components/student693/StudentDesign";
import LayoutEditor from "./LayoutEditor";

const rail = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("@/hooks/useRailPrefs", () => ({ useRailPrefs: () => rail.value }));

const order = { classroom: ["schedule", "home"] };
const save = vi.fn(async () => {});
function editor(hidden: string[] = [], teacher = false, more = {}) {
  rail.value = { projectedPrefs: { order, hidden }, save, saving: false, loading: false, error: null, retry: vi.fn(), canSave: true, ownerId: "a", ...more };
  render(<TeacherDesign.Provider value={teacher}><LayoutEditor /></TeacherDesign.Provider>);
}
const rows = () => screen.getAllByRole("listitem").map((row) => row.querySelector("span")!.textContent);

beforeEach(() => save.mockClear());
afterEach(cleanup);

it("hides and shows a page, and never saves over the stored order", async () => {
  editor(["review"]);
  fireEvent.click(screen.getByRole("button", { name: "Hide Schedule" }));
  await waitFor(() => expect(save).toHaveBeenLastCalledWith({ order, hidden: ["review", "schedule"] }));
  fireEvent.click(screen.getByRole("button", { name: "Show Review" }));
  await waitFor(() => expect(save).toHaveBeenLastCalledWith({ order, hidden: [] }));
  fireEvent.click(screen.getByRole("button", { name: "Show every page" }));
  await waitFor(() => expect(save).toHaveBeenLastCalledWith({ order, hidden: [] }));
  expect(screen.queryByRole("button", { name: /Move/ })).toBeNull();
});

it("lists only pages that change this account's bar", () => {
  editor([], true);
  expect(rows()).toContain("Testing Centre");
  for (const name of ["My Work", "Schedule"]) expect(rows()).not.toContain(name);
  cleanup();
  editor();
  for (const name of ["My Work", "Schedule"]) expect(rows()).toContain(name);
  expect(rows()).not.toContain("Testing Centre");
  cleanup();
  editor(["practice"]);
  expect(rows()).toContain("Testing Centre");
});

it("cannot be changed until the saved layout has loaded", () => {
  editor([], false, { canSave: false, error: new Error("offline") });
  expect(screen.getByRole("alert")).toHaveTextContent("Your saved layout did not load.");
  expect(screen.getByRole("button", { name: "Hide Schedule" })).toBeDisabled();
});
