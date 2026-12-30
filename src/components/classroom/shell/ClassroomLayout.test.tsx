vi.mock('@/components/notifications/NotificationBell', () => ({ default: () => <button aria-label="Notifications">Notifications</button> }));
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { permissions, readingCenter, railPrefs, unreadFeed } = vi.hoisted(() => ({
  unreadFeed: { rows: [] as Array<Record<string, unknown>>, loading: false, failed: false },
  permissions: {} as Record<string, unknown>, readingCenter: { allowed: false, isPending: false },
  railPrefs: { order: { classroom: [] as string[] }, hidden: [] as string[] },
}));

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "student", email: "s@example.com" }, authReady: true, signOut: vi.fn() }) }));
vi.mock("@/contexts/ThemeContext", () => ({ useTheme: () => ({ theme: "light", setTheme: vi.fn() }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { display_name: "Sam" } }) }) }) }) },
}));
vi.mock("@/hooks/useUserPermissions", () => ({ useUserPermissions: () => permissions }));
vi.mock("@/hooks/useRailPrefs", () => ({ useRailPrefs: () => ({ prefs: railPrefs }) }));
vi.mock('@/hooks/useReadingCenterAccess', () => ({ useReadingCenterAccess: () => readingCenter }));
vi.mock("@/hooks/useUnreadMessageCount", () => ({ useUnreadMessageCount: () => 0 }));
vi.mock("@/hooks/useNotifications", () => ({ useNotifications: () => ({ notifications: [], markSignupNotificationsRead: vi.fn() }) }));
vi.mock("@/hooks/useClassroomItems", () => ({ useClassroomItems: () => ({ items: [], loading: false }) }));
vi.mock("@/hooks/useFlagged", () => ({ useFlagged: () => ({ flagged: [], loading: false }) }));
vi.mock("@/hooks/useJournalEntries", () => ({ useJournalEntries: () => ({ entries: [], loading: false }) }));
vi.mock("@/hooks/useAssignedTodoFeed", () => ({ useAssignedTodoFeed: () => unreadFeed, routeWithReturnTo: (route: string) => route }));
vi.mock("@/lib/routePreload", () => ({ preloadDrillHub: vi.fn(), preloadTestingCentre: vi.fn() }));

import ClassroomLayout from "./ClassroomLayout";
import { useClassroomLayout, useOptionalClassroomLayout } from "./classroomLayoutContext";
import { useOrientation } from "../OrientationCard";

const NONE = {
  loading: false, is_admin: false, has_bootcamp_access: false, has_classroom_access: false,
  has_analytics_access: false, has_schedule_access: false, has_practice_access: false,
  has_drill_access: false, has_waj_access: false, has_journal_access: false,
  has_flagged_access: false, has_chat_access: false, has_export_access: false,
  has_ta_access: false, has_activity_access: false,
};

function Where() {
  const { pathname, search } = useLocation();
  return <output data-testid="where">{pathname}{search}</output>;
}

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

function shell(path: string, page: React.ReactElement = <Where />) {
  return (
    <QueryClientProvider client={client()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<ClassroomLayout />}>
            <Route path="*" element={page} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

async function renderShell(path: string) {
  const view = render(shell(path));
  await screen.findByTestId("where");
  return view;
}

const bar = () => screen.getByRole("navigation", { name: /^(Student|Teacher) navigation$/ });
const link = (name: RegExp | string) => within(bar()).queryByRole("button", { name });
const where = () => screen.getByTestId("where");

beforeEach(() => {
  for (const key of Object.keys(permissions)) delete permissions[key];
  Object.assign(permissions, NONE, { has_chat_access: true, has_schedule_access: true });
  readingCenter.allowed = false; readingCenter.isPending = false;
  railPrefs.order.classroom = []; railPrefs.hidden = [];
  window.matchMedia = window.matchMedia ?? ((() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never);
});
afterEach(cleanup);
// Registering ScrollTrigger starts an app-lifetime polling interval. JSDOM
// ends after this suite, so stop that plugin service after component cleanup.
afterAll(() => ScrollTrigger.disable());

it("shares the shell context with the real orientation hook across layout remounts", async () => {
  const snapshots: Array<{ name: string; shared: boolean }> = [];
  function OrientationProbe() {
    const layout = useClassroomLayout();
    const optionalLayout = useOptionalClassroomLayout();
    const orientation = useOrientation();
    if (orientation.loaded) {
      snapshots.push({ name: orientation.name, shared: layout === optionalLayout });
    }
    return orientation.loaded ? <Where /> : null;
  }
  for (let mount = 0; mount < 2; mount += 1) {
    render(shell("/classroom", <OrientationProbe />));
    await screen.findByTestId("where");
    expect(snapshots.at(-1)).toEqual({ name: "Sam", shared: true });
    cleanup();
  }
});

describe("before the account is known", () => {
  // The old side rail used to be drawn here, and then swapped for the page.
  it.each([
    ["while permissions load", { loading: true }],
    ["while permissions belong to the last account", { is_admin: true, resolvedFor: "previous-account" }],
    ["before permissions resolve", { resolved: false }],
  ])("shows only the loading screen %s", async (_when, state) => {
    Object.assign(permissions, state);
    const { container } = render(shell("/classroom"));
    await act(async () => {});
    expect(container.querySelector("[data-app-loading]")).toBeInTheDocument();
    expect(container.querySelector(".classroom-root")).toBeNull();
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.queryByTestId("where")).toBeNull();
  });

  it("offers another try when the account could not be read", async () => {
    const retry = vi.fn();
    Object.assign(permissions, { resolved: false, isError: true, retry });
    render(shell("/classroom"));
    await act(async () => {});
    expect(screen.getByRole("alert")).toHaveTextContent("Your classroom did not load");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it.each([["student", false], ["teacher", true]])("never draws the old side rail for a %s", async (_who, is_admin) => {
    permissions.is_admin = is_admin;
    await renderShell("/classroom");
    expect(screen.queryByRole("navigation", { name: "Classroom navigation" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Open classroom menu" })).toBeNull();
    expect(bar()).toBeInTheDocument();
  });
});

describe("student bar", () => {
  it("places an assigned Reading Center directly after My Work with no broad Classroom flag", async () => {
    readingCenter.allowed = true;
    await renderShell("/classroom");
    expect(link(/^My Work/)!.nextElementSibling).toHaveTextContent("Reading Center");
    fireEvent.click(link(/^My Work/)!);
    await waitFor(() => expect(where()).toHaveTextContent("/my-work/to-do"));
    fireEvent.click(link("Reading Center")!);
    await waitFor(() => expect(where()).toHaveTextContent("/reading-center"));
    expect(screen.queryByRole("button", { name: "Notes" })).toBeNull();
  });
  it("brings back a hidden My Work for an assigned tool without saving over the choice", async () => {
    railPrefs.hidden = ["my-work", "schedule"]; readingCenter.allowed = true;
    await renderShell("/classroom");
    expect(link(/^My Work/)!.nextElementSibling).toHaveTextContent("Reading Center");
    expect(link("Schedule")).toBeNull();
    expect(railPrefs.hidden).toEqual(["my-work", "schedule"]);
  });
  it("keeps My Work hidden when no tool is assigned, and holds the tool until access is known", async () => {
    railPrefs.hidden = ["my-work"]; readingCenter.isPending = true;
    await renderShell("/classroom");
    expect(link(/^My Work/)).toBeNull();
    expect(link("Reading Center")).toBeNull();
  });
  it("keeps a locked page reachable so it can explain the lock", async () => {
    await renderShell("/classroom");
    fireEvent.click(link(/^My Work/)!);
    await waitFor(() => expect(where()).toHaveTextContent("/my-work/to-do"));
  });
  it("offers no Library or Admissions, even to an account with every flag", async () => {
    Object.assign(permissions, { has_classroom_access: true, has_bootcamp_access: true, has_activity_access: true, has_drill_access: true, has_practice_access: true, has_analytics_access: true });
    await renderShell("/classroom");
    expect(link("Library")).toBeNull();
    expect(link("Admissions")).toBeNull();
  });
  it.each([["has_drill_access", "/practice/drills"], ["has_practice_access", "/practice/exams"]])("opens Practice for %s on %s", async (flag, path) => {
    permissions[flag] = true;
    await renderShell("/classroom");
    fireEvent.click(link("Practice")!);
    await waitFor(() => expect(where()).toHaveTextContent(path));
  });
  it("opens personal Analytics, and marks where the student is", async () => {
    permissions.has_analytics_access = true;
    await renderShell("/classroom");
    expect(link("Home")).toHaveAttribute("aria-current", "page");
    fireEvent.click(link("Analytics")!);
    await waitFor(() => expect(where()).toHaveTextContent("/review/analytics"));
    expect(link("Analytics")).toHaveAttribute("aria-current", "page");
    expect(link("Home")).not.toHaveAttribute("aria-current");
    expect(link("Students")).toBeNull();
  });
  it("counts open work, not finished work", async () => {
    permissions.has_classroom_access = true;
    unreadFeed.rows = [
      { key: "a", title: "A", route: "/a", status: "assigned", sourceTable: "homework_assignments" },
      { key: "b", title: "B", route: "/b", status: "in_progress", sourceTable: "guided_drill_assignments" },
      { key: "c", title: "C", route: "/c", status: "completed", sourceTable: "activity_assignments" },
    ];
    try {
      await renderShell("/my-work/to-do");
      expect(link(/^My Work/)).toHaveTextContent("My Work2");
    } finally { unreadFeed.rows = []; }
  });
  it("keeps chat, notes, reading and Analytics out when unavailable", async () => {
    permissions.has_chat_access = false;
    await renderShell("/classroom");
    for (const name of ["Messages", "Notes", "Reading Center", "Analytics"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
  });
  it("shows the tools the account has, and Schedule", async () => {
    permissions.has_analytics_access = true;
    permissions.has_classroom_access = true;
    await renderShell("/classroom");
    for (const name of ["Notes", "Analytics", "Search LSAT U"]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
    // The header icon and the toolbar both open the same conversation.
    expect(screen.getAllByRole("button", { name: "Messages" })).toHaveLength(2);
    fireEvent.click(link("Schedule")!);
    await waitFor(() => expect(where()).toHaveTextContent("/schedule"));
  });
});

describe("teacher bar", () => {
  beforeEach(() => { permissions.is_admin = true; });

  it("is the same bar and toolbar, with the teacher's own pages and tools", async () => {
    const { container } = await renderShell("/classroom");
    expect(container.querySelector("[data-teacher693]")).toBeInTheDocument();
    expect(container.querySelector("[data-student693]")).toBeNull();
    const tools = within(screen.getByRole("group", { name: "Quick actions" }));
    for (const name of ["Assign work", "Students", "Messages", "Calendar"]) expect(tools.getByRole("button", { name })).toBeInTheDocument();
    expect(tools.queryByRole("button", { name: "Notes" })).toBeNull();
    for (const [name, path] of [["Teacher Workspace", "/teacher/today"], ["Whiteboard", "/teacher/whiteboard"], ["Students", "/student-analytics"]]) {
      fireEvent.click(link(name)!);
      await waitFor(() => expect(where()).toHaveTextContent(path));
      expect(screen.getByRole("group", { name: "Quick actions" })).toBeInTheDocument();
    }
  });
  it("keeps the catalogue and Admissions in the teacher's Menu", async () => {
    await renderShell("/classroom");
    for (const [name, path] of [["Library", "/teacher/library/bootcamps"], ["Admissions", "/classroom/admissions"]]) {
      fireEvent.keyDown(screen.getByRole("button", { name: "Menu" }), { key: "Enter" });
      fireEvent.click(await screen.findByRole("menuitem", { name }));
      await waitFor(() => expect(where()).toHaveTextContent(path));
    }
  });
  it("leaves out the student-only pages", async () => {
    await renderShell("/teacher/students");
    for (const name of ["Schedule", "My Work", "Analytics"]) expect(link(name)).toBeNull();
  });
});

it("keeps the bar when one page breaks, and lets it be tried again", async () => {
  const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
  let broken = true;
  const Page = () => { if (broken) throw new Error("bad row"); return <Where />; };
  try {
    render(shell("/classroom", <Page />));
    expect(await screen.findByRole("heading", { name: "This page did not load" })).toBeInTheDocument();
    expect(bar()).toBeInTheDocument();
    broken = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("where")).toBeInTheDocument();
  } finally { quiet.mockRestore(); }
});

// The Wrong answers list used to stay open beside exam results, Schedule and
// Booking after a visit to the Journal, squeezing them into a narrow column.
it.each(["/testing/test/run-1", "/schedule", "/booking"])("closes the remembered section list on %s", async (path) => {
  function Go() {
    const navigate = useNavigate();
    return <button type="button" onClick={() => navigate(path)}>go</button>;
  }
  const { container } = render(shell("/journal", <><Where /><Go /></>));
  await screen.findByTestId("where");
  expect(container.querySelector(".classroom-section-list")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "go" }));
  await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(path));
  expect(container.querySelector(".classroom-section-list")).not.toBeInTheDocument();
  expect(container.querySelector(".classroom-root-journal")).not.toBeInTheDocument();
});
