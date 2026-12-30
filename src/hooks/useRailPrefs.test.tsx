import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ owner: "student-a", actor: "student-a", switchAfterRead: false, rows: [] as unknown[], writes: [] as unknown[], reads: [] as string[], nextWrite: null as null | unknown, failRead: false, onWrite: null as null | (() => void) }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: state.owner } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { getUser: async () => ({ data: { user: { id: state.actor } }, error: null }) }, from: () => {
  let writing = false;
  let owner = "";
  let payload: unknown;
  const chain = {
    select: () => chain,
    update: (value: unknown) => { writing = true; payload = value; return chain; },
    eq: (_key: string, value: string) => { owner = value; return chain; },
    is: () => chain,
    filter: () => chain,
    maybeSingle: async () => {
      if (writing) {
        state.writes.push(payload);
        state.onWrite?.();
        if (state.nextWrite !== null) return state.nextWrite;
        // Persist like the database would, so a later read sees this write.
        const row = state.rows.find((candidate: { class_id: string }) => candidate.class_id === owner) as { layout_prefs: unknown } | undefined;
        if (row) row.layout_prefs = (payload as { layout_prefs: unknown }).layout_prefs;
        return { data: { class_id: owner, ...(payload as object) }, error: null };
      }
      state.reads.push(owner);
      if (state.switchAfterRead) state.actor = "admin-b";
      if (state.failRead) return { data: null, error: new Error("offline") };
      return { data: state.rows.find((row: { class_id: string }) => row.class_id === owner) ?? null, error: null };
    },
  };
  return chain;
} } }));
import { useRailPrefs } from "./useRailPrefs";
const current = { order: { classroom: ["review", "home"] }, hidden: ["schedule"] };
function harness() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { client, ...renderHook(() => useRailPrefs(), { wrapper }) };
}
beforeEach(() => {
  state.owner = "student-a";
  state.actor = "student-a";
  state.switchAfterRead = false;
  state.rows = [{ class_id: "student-a", layout_prefs: { unrelated: "keep", classroom_rail_v2: current } }];
  state.writes = [];
  state.reads = [];
  state.failRead = false;
  state.nextWrite = null;
  state.onWrite = null;
});
describe("acknowledged sidebar preferences", () => {
  it("rejects a prior-owner callback before read or write when the current actor is another account", async () => {
    const hook = harness();
    await waitFor(() => expect(hook.result.current.canSave).toBe(true));
    state.reads = [];
    state.actor = "admin-b";
    await act(async () => { await expect(hook.result.current.save({ order: {}, hidden: [] })).rejects.toThrow("account changed"); });
    expect(state.reads).toHaveLength(0);
    expect(state.writes).toHaveLength(0);
    expect(hook.client.getQueryData(["rail-prefs", "student-a"])).toEqual(current);
  });
  it("does not send a preference write after the actor changes during the authoritative read", async () => {
    const hook = harness();
    await waitFor(() => expect(hook.result.current.canSave).toBe(true));
    state.switchAfterRead = true;
    await act(async () => { await expect(hook.result.current.save({ order: {}, hidden: [] })).rejects.toThrow("account changed"); });
    expect(state.writes).toHaveLength(0);
    expect(hook.client.getQueryData(["rail-prefs", "student-a"])).toEqual(current);
  });
  it("refuses legacy migration under a different authenticated actor", async () => {
    state.actor = "admin-b";
    state.rows = [{ class_id: "student-a", layout_prefs: { classroom_rail: { hidden: ["schedule"] } } }];
    const hook = harness();
    await waitFor(() => expect(hook.result.current.error).toBeTruthy());
    expect(state.reads).toHaveLength(0);
    expect(state.writes).toHaveLength(0);
    expect(hook.result.current.canSave).toBe(false);
  });
  it("does not permit editing before the authoritative read", async () => {
    const hook = harness();
    expect(hook.result.current.canSave).toBe(false);
    await expect(hook.result.current.save({ order: {}, hidden: [] })).rejects.toThrow("Load your saved");
    await waitFor(() => expect(hook.result.current.canSave).toBe(true));
    expect(state.writes).toHaveLength(0);
  });
  it("preserves unrelated settings and updates cache only after an owned acknowledgement", async () => {
    const hook = harness();
    await waitFor(() => expect(hook.result.current.canSave).toBe(true));
    await act(() => hook.result.current.save({ order: {}, hidden: ["schedule"] }));
    expect(state.writes[0]).toEqual({ layout_prefs: { unrelated: "keep", classroom_rail_v2: { order: {}, hidden: ["schedule"], reviewHub: true } } });
    await waitFor(() => expect(hook.result.current.prefs.hidden).toEqual(["schedule"]));
  });
  it.each([
    { data: null, error: null },
    { data: { class_id: "foreign", layout_prefs: { classroom_rail_v2: { order: {}, hidden: [] } } }, error: null },
    { data: { class_id: "student-a", layout_prefs: { classroom_rail_v2: current } }, error: null },
  ])("rejects missing, foreign or mismatched write acknowledgement", async (response) => {
    const hook = harness();
    await waitFor(() => expect(hook.result.current.canSave).toBe(true));
    state.nextWrite = response;
    await act(async () => { await expect(hook.result.current.save({ order: {}, hidden: [] })).rejects.toThrow("not acknowledged"); });
    expect(hook.result.current.prefs).toEqual(current);
  });
  it("holds cached layout on failed refresh and blocks changes until retry succeeds", async () => {
    const hook = harness();
    await waitFor(() => expect(hook.result.current.canSave).toBe(true));
    state.failRead = true;
    await act(() => hook.result.current.retry());
    await waitFor(() => expect(hook.result.current.error).toBeTruthy());
    expect(hook.result.current.prefs).toEqual(current);
    expect(hook.result.current.canSave).toBe(false);
    state.failRead = false;
    await act(() => hook.result.current.retry());
    await waitFor(() => expect(hook.result.current.canSave).toBe(true));
  });
  it("does not treat a missing owner profile as authoritative defaults", async () => {
    state.rows = [];
    const hook = harness();
    await waitFor(() => expect(hook.result.current.error).toBeTruthy());
    expect(hook.result.current.canSave).toBe(false);
    expect(state.writes).toHaveLength(0);
  });
  it("reads legacy settings without writing and saves only after an explicit edit", async () => {
    state.rows = [{ class_id: "student-a", layout_prefs: { unrelated: "keep", classroom_rail: { hidden: ["schedule"] } } }];
    const hook = harness();
    await waitFor(() => expect(hook.result.current.canSave).toBe(true));
    expect(state.writes).toHaveLength(0);
    await act(() => hook.result.current.save({ ...hook.result.current.projectedPrefs, hidden: ["schedule"] }));
    expect(state.writes).toHaveLength(1);
    expect((state.writes[0] as {layout_prefs: object}).layout_prefs).toHaveProperty("unrelated", "keep");
  });
  it("switches owner caches without carrying the previous user's layout", async () => {
    const hook = harness();
    await waitFor(() => expect(hook.result.current.canSave).toBe(true));
    state.owner = "student-b";
    state.actor = "student-b";
    state.rows.push({ class_id: "student-b", layout_prefs: { classroom_rail_v2: { order: {}, hidden: ["practice"] } } });
    hook.rerender();
    expect(hook.result.current.canSave).toBe(false);
    expect(hook.result.current.prefs.hidden).toEqual([]);
    await waitFor(() => expect(hook.result.current.prefs.hidden).toEqual(["practice"]));
    expect(hook.client.getQueryData(["rail-prefs", "student-a"])).toEqual(current);
  });
  it("does not publish an optimistic layout while the write is pending", async () => {
    const hook = harness();
    await waitFor(() => expect(hook.result.current.canSave).toBe(true));
    let resolveWrite: (value: unknown) => void;
    state.nextWrite = new Promise((resolve) => { resolveWrite = resolve; });
    let pending: Promise<unknown>;
    act(() => { pending = hook.result.current.save({ order: {}, hidden: ["schedule"] }); });
    await waitFor(() => expect(hook.result.current.saving).toBe(true));
    expect(hook.result.current.prefs).toEqual(current);
    await act(async () => {
      resolveWrite({ data: { class_id: "student-a", layout_prefs: { classroom_rail_v2: { order: {}, hidden: ["schedule"], reviewHub: true } } }, error: null });
      await pending;
    });
    await waitFor(() => expect(hook.result.current.prefs.hidden).toEqual(["schedule"]));
  });
  it("withholds a pending acknowledgement after an authenticated account switch", async () => {
    const hook = harness();
    await waitFor(() => expect(hook.result.current.canSave).toBe(true));
    let resolveWrite: (value: unknown) => void;
    state.nextWrite = new Promise((resolve) => { resolveWrite = resolve; });
    let pending: Promise<unknown>;
    act(() => { pending = hook.result.current.save({ order: {}, hidden: ["schedule"] }); });
    await waitFor(() => expect(hook.result.current.saving).toBe(true));
    state.owner = "student-b";
    state.actor = "student-b";
    state.rows.push({ class_id: "student-b", layout_prefs: { classroom_rail_v2: { order: {}, hidden: ["practice"] } } });
    hook.rerender();
    await waitFor(() => expect(hook.result.current.prefs.hidden).toEqual(["practice"]));
    await act(async () => {
      resolveWrite({ data: { class_id: "student-a", layout_prefs: { classroom_rail_v2: { order: {}, hidden: ["schedule"], reviewHub: true } } }, error: null });
      await expect(pending).rejects.toThrow("account changed");
    });
    expect(hook.result.current.prefs.hidden).toEqual(["practice"]);
    expect(hook.client.getQueryData(["rail-prefs", "student-a"])).toEqual(current);
  });
});

describe("legacy read and first explicit save", () => {
  it.each([[["review"]], [["progress"]], [["review", "progress"]], [[]]])("projects old mixed visibility without a read write: %j", async (hidden) => {
    state.rows = [{ class_id: "student-a", layout_prefs: { classroom_rail_v2: { order: { classroom: ["progress", "review", "home"] }, hidden } } }];
    const hook = harness();
    await waitFor(() => expect(hook.result.current.canSave).toBe(true));
    expect(state.writes).toHaveLength(0);
    expect(hook.result.current.projectedPrefs.hidden.includes("review")).toBe(hidden.length === 2);
    await act(() => hook.result.current.save({ ...hook.result.current.projectedPrefs, hidden: [...hook.result.current.projectedPrefs.hidden, "schedule"] }));
    await waitFor(() => expect(hook.result.current.prefs.reviewHub).toBe(true));
    expect(hook.result.current.prefs.order.classroom).toEqual(["review", "home"]);
    expect(hook.result.current.prefs.hidden.includes("review")).toBe(hidden.length === 2);
    expect(hook.result.current.prefs.reviewHub).toBe(true);
    await act(() => hook.result.current.retry());
    expect(hook.result.current.projectedPrefs.hidden.includes("review")).toBe(hidden.length === 2);
  });
  it("rejects a real changed legacy snapshot before its first Save", async () => {
    state.rows = [{ class_id: "student-a", layout_prefs: { classroom_rail: { hidden: ["schedule"] } } }];
    const hook = harness();
    await waitFor(() => expect(hook.result.current.canSave).toBe(true));
    (state.rows[0] as {layout_prefs: unknown}).layout_prefs = {classroom_rail: {hidden: ["testing"]}};
    await act(async () => { await expect(hook.result.current.save(hook.result.current.projectedPrefs)).rejects.toThrow("another device"); });
    expect(state.writes).toHaveLength(0);
  });
  it("rejects a real changed v2 snapshot", async () => {
    const hook = harness();
    await waitFor(() => expect(hook.result.current.canSave).toBe(true));
    (state.rows[0] as {layout_prefs: unknown}).layout_prefs = { classroom_rail_v2: {order: {}, hidden: ["progress"]}};
    await act(async () => { await expect(hook.result.current.save(hook.result.current.projectedPrefs)).rejects.toThrow("another device"); });
    expect(state.writes).toHaveLength(0);
  });
});
