import { fireEvent, render, screen, within } from "@testing-library/react";
import { addDays, format, startOfMonth } from "date-fns";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { scheduleDateKey } from "@/lib/scheduleEntries";
import { SchedulePanel } from "./SchedulePanel";

const state = vi.hoisted(() => ({ schedule: {} as Record<string, unknown>, pass: undefined as unknown, slots: [] as Array<{ start_at: string }>, asked: [] as boolean[] }));
vi.mock("@/hooks/useStudentSchedule", () => ({ useStudentSchedule: () => state.schedule }));
vi.mock("@/hooks/useStudentBooking", () => ({
  useStudentBooking: () => ({ data: { pass: state.pass } }),
  useOpenTimes: (on: boolean) => { state.asked.push(on); return { data: on ? { slots: state.slots } : undefined }; },
}));

const now = new Date(2026, 11, 9, 10);
const at = (days: number, hour: number) => { const day = addDays(new Date(2026, 11, 9), days); day.setHours(hour); return day.toISOString(); };
const entry = (kind: string, title: string, days: number, extra = {}) => ({
  key: `${kind}-${title}-${days}`, id: title, kind, title, startsAt: at(days, 16), endAt: at(days, 17), allDay: kind !== "session",
  dateKey: scheduleDateKey(addDays(now, days)), status: "scheduled", route: kind === "session" ? null : `/open/${title}`, ...extra,
});
const active = { status: "active", credits_remaining: 3, total_credits: 5 };
const dayButton = (days: number) => screen.getByRole("button", { name: new RegExp(`^${format(addDays(now, days), "EEEE, MMMM d")}(,|$)`) });
const open = (entries: unknown[] = []) => {
  state.schedule = { entries, failed: [], loading: false, loadingSessions: false };
  const go = vi.fn();
  return { go, ...render(<SchedulePanel go={go} />) };
};

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(now); });
afterEach(() => { vi.useRealTimers(); state.pass = undefined; state.slots = []; state.asked = []; });

describe("SchedulePanel", () => {
  it("shows what is on each day and opens the day's work", () => {
    const { go } = open([entry("session", "Session", 2, { meetUrl: "https://meet.example.test/x" }), entry("assignment", "Section 2", 2), entry("assignment", "Old drill", 2, { status: "completed" })]);
    fireEvent.click(dayButton(2));
    expect(dayButton(2)).toHaveAccessibleName("Friday, December 11, 1 session, 1 due");
    expect(dayButton(2)).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("link", { name: "Join Meet" })).toHaveAttribute("href", "https://meet.example.test/x");
    fireEvent.click(screen.getByRole("button", { name: /Section 2/ }));
    expect(go).toHaveBeenCalledWith("/open/Section 2");
    fireEvent.click(screen.getByRole("button", { name: "What’s next" }));
    expect(screen.getByText("Next session")).toBeInTheDocument();
  });

  it("turns the month and comes back to today", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(screen.getByRole("group", { name: "January 2027" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(screen.getByRole("group", { name: format(startOfMonth(now), "MMMM yyyy") })).toBeInTheDocument();
  });

  it("moves between days with the arrow keys, across the edge of a month", () => {
    open();
    const month = screen.getByRole("group", { name: "December 2026" });
    expect(within(month).getAllByRole("button").filter(day => day.tabIndex === 0)).toHaveLength(1);
    fireEvent.keyDown(month, { key: "ArrowRight" });
    expect(dayButton(1)).toHaveFocus();
    fireEvent.keyDown(month, { key: "PageDown" });
    expect(screen.getByRole("group", { name: "January 2027" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Sunday, January 10/ })).toHaveFocus();
  });

  it("offers the first open time when nothing is booked, and carries it to the booking page", () => {
    state.pass = active;
    state.slots = [{ start_at: at(3, 14) }, { start_at: at(1, 13) }, { start_at: at(-1, 9) }];
    const { go } = open();
    fireEvent.click(screen.getByRole("button", { name: "Book that time" }));
    expect(go).toHaveBeenCalledWith("/booking?at=" + encodeURIComponent(at(1, 13)));
    fireEvent.click(dayButton(3));
    fireEvent.click(screen.getByRole("button", { name: "2:00 PM" }));
    expect(go).toHaveBeenLastCalledWith("/booking?at=" + encodeURIComponent(at(3, 14)));
    expect(screen.getByText((_, node) => node?.tagName === "SPAN" && /3 of 5 sessions left/.test(node.textContent ?? ""))).toBeInTheDocument();
  });

  it("asks for no open times without a session left to use", () => {
    state.pass = { ...active, credits_remaining: 0 };
    const { go } = open();
    expect(state.asked).not.toContain(true);
    expect(screen.queryByText("Open to book")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Book a session" }));
    expect(go).toHaveBeenCalledWith("/booking");
  });
});
