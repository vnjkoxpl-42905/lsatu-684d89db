import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EclipseStage } from "./EclipseStage";
import type { AgendaEvent } from "./teachingDeskModel";

vi.mock("@/components/student693/skyRenderer.js", () => ({ mountMeridian: vi.fn() }));

const now = new Date(2026, 11, 28, 10, 30);
const session: AgendaEvent = {
  id: "1", title: "Session", kind: "session", status: "confirmed",
  starts_at: "2026-12-28T10:00:00", ends_at: "2026-12-28T11:00:00",
  student_id: "s/1", student_name: "Alex", calendar_url: "https://calendar.google.com/calendar",
};
const next = {
  ...session, id: "2", starts_at: "2026-12-28T12:00:00", ends_at: "2026-12-28T13:00:00",
};
const consultation = {
  ...session, id: "3", starts_at: "2026-12-29T09:00:00", ends_at: "2026-12-29T10:00:00",
  student_id: null, student_name: null, kind: "consultation",
};
const agenda = { state: "ready" as const, data: { events: [next, consultation, session] } };

describe("Teacher focus cards", () => {
  it("keeps both sessions for the same student, pages without navigation, and follows the clock", () => {
    const onOpen = vi.fn();
    const { container, rerender } = render(<EclipseStage agenda={agenda} onOpen={onOpen} now={now} tools={null} />);
    expect(container.querySelector(".classroom-home-feature .folio")).toBeInTheDocument();
    expect(container.querySelector(".student-home-scene canvas")).toBeInTheDocument();
    expect(screen.getByText("30 minutes left")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /2 timed events left today/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Next event: Alex/ }));
    expect(screen.getByText("Starts in 1h 30 min")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Next event: Consultation/ }));
    expect(onOpen).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "Open consultation" })).toHaveAttribute("href", session.calendar_url);
    rerender(<EclipseStage agenda={agenda} onOpen={onOpen} now={new Date(2026, 11, 28, 12, 10)} tools={null} />);
    expect(screen.getByText("50 minutes left")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Open Alex's prep" }));
    expect(onOpen).toHaveBeenCalledWith("/teacher/students/s%2F1");
  });

  it("opens the selected date, includes all-day events, and never links to an unsafe calendar URL", () => {
    const day = { ...consultation, id: "4", title: "Planning", kind: "other", starts_at: "2026-12-29",
      ends_at: "2026-12-30", calendar_url: "https://example.invalid/calendar" };
    const { container } = render(<EclipseStage agenda={{ state: "ready", data: { events: [session, consultation, day] } }}
      now={now} onOpen={vi.fn()} tools={null} />);
    const dialog = container.querySelector("dialog")!;
    dialog.showModal = () => dialog.setAttribute("open", "");
    fireEvent.click(container.querySelectorAll(".classroom-home-day")[1]);
    expect(within(dialog).getByText("All day")).toBeVisible();
    expect(within(dialog).getAllByRole("link")).toHaveLength(1);
    expect(within(dialog).queryByText("Alex")).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "View full week" }));
    expect(within(dialog).getByText("Alex")).toBeVisible();
  });

  it("does not present a failed calendar as an empty week", () => {
    const retry = vi.fn();
    render(<EclipseStage agenda={{ state: "error", retry }} now={now} onOpen={vi.fn()} tools={null} />);
    expect(screen.queryByText("None")).toBeNull();
    expect(screen.queryByRole("button", { name: /timed events left/ })).toBeNull();
    fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
