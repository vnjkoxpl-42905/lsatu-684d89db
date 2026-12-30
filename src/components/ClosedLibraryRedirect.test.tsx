import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ user: { id: "a" } as null | { id: string }, authReady: true }));
const permissions = vi.hoisted(() => ({ loading: false, is_admin: false, has_analytics_access: true }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("@/hooks/useUserPermissions", () => ({ useUserPermissions: () => permissions }));
import ClosedLibraryRedirect from "./ClosedLibraryRedirect";

function Where() {
  const { pathname, search, hash } = useLocation();
  return <output data-testid="where">{pathname + search + hash}</output>;
}
const open = (path: string) => render(
  <MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/activities" element={<ClosedLibraryRedirect page="activities" />} />
    <Route path="*" element={<Where />} />
  </Routes></MemoryRouter>,
);
beforeEach(() => { auth.user = { id: "a" }; auth.authReady = true; Object.assign(permissions, { loading: false, is_admin: false }); });
afterEach(cleanup);

it("keeps the query and anchor of the old link beside the new filter", () => {
  open("/activities?from=email#top");
  expect(screen.getByTestId("where")).toHaveTextContent("/my-work/to-do?kind=Activity&from=email#top");
});
it("takes Joshua to the teaching side", () => {
  permissions.is_admin = true;
  open("/activities");
  expect(screen.getByTestId("where")).toHaveTextContent("/teacher/library/activities");
});
it.each([["sign-in is still resolving", () => { auth.authReady = false; auth.user = null; }], ["access is still loading", () => { permissions.loading = true; }]])("waits while %s", (_when, state) => {
  state();
  open("/activities");
  expect(screen.queryByTestId("where")).toBeNull();
});
it("lets a signed-out visitor through to a page that asks them to sign in", () => {
  auth.user = null;
  open("/activities");
  expect(screen.getByTestId("where")).toHaveTextContent("/my-work/to-do?kind=Activity");
});
