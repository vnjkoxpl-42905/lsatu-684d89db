import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TeacherDesign } from "@/components/student693/StudentDesign";
import ProfileSection from "./ProfileSection";

const db = vi.hoisted(() => ({ upsert: vi.fn(), updateUser: vi.fn(), read: vi.fn(), setDisplayName: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("@/components/classroom/shell/classroomLayoutContext", () => ({ useClassroomLayout: () => ({ displayName: "Sam", setDisplayName: db.setDisplayName }) }));
vi.mock("./PrepSection", () => ({ default: () => <h2>Your prep</h2> }));
vi.mock("./StudySettingsSection", () => ({ default: () => <h2>Section timing</h2> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  from: () => ({ upsert: db.upsert, select: () => ({ eq: () => ({ maybeSingle: db.read }) }) }),
  auth: { updateUser: db.updateUser },
} }));
const auth = { user: { id: "a", email: "sam@example.test" } };

beforeEach(() => {
  db.read.mockResolvedValue({ data: { overall_answered: 10, overall_correct: 7 } });
  db.upsert.mockResolvedValue({ error: null });
  db.updateUser.mockResolvedValue({ error: null });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

function rename(to: string) {
  fireEvent.click(screen.getByRole("button", { name: "Edit name" }));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: to } });
  fireEvent.click(screen.getByRole("button", { name: "Save name" }));
}

it("shows a student their prep and score, and a teacher neither", async () => {
  render(<ProfileSection />);
  expect(screen.getByRole("heading", { name: "Your prep" })).toBeInTheDocument();
  expect(await screen.findByText(/70%/)).toBeInTheDocument();
  cleanup();
  db.read.mockClear();
  render(<TeacherDesign.Provider value><ProfileSection /></TeacherDesign.Provider>);
  expect(screen.queryByRole("heading", { name: "Your prep" })).toBeNull();
  expect(screen.getByRole("heading", { name: "Section timing" })).toBeInTheDocument();
  expect(db.read).not.toHaveBeenCalled();
});

it("writes the name to the profile, making the row when there is none", async () => {
  render(<ProfileSection />);
  rename("Samira");
  await waitFor(() => expect(db.setDisplayName).toHaveBeenCalledWith("Samira"));
  expect(db.upsert).toHaveBeenCalledWith({ class_id: "a", display_name: "Samira" }, { onConflict: "class_id" });
});

it("keeps a saved name when only the older copy of it fails", async () => {
  const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
  db.updateUser.mockResolvedValue({ error: { message: "offline" } });
  render(<ProfileSection />);
  rename("Samira");
  await waitFor(() => expect(db.setDisplayName).toHaveBeenCalledWith("Samira"));
  quiet.mockRestore();
});

it("does not show a name that was not saved", async () => {
  db.upsert.mockResolvedValue({ error: { message: "offline" } });
  render(<ProfileSection />);
  rename("Samira");
  await waitFor(() => expect(db.upsert).toHaveBeenCalled());
  expect(db.setDisplayName).not.toHaveBeenCalled();
});
