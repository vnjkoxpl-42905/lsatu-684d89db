import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Action, Side } from "./model";
import { LiveSync, Refused, replay, type Row, type Sent, type View } from "./sync";

/** The database's part, small enough to hold in the head. */
class Server {
  rows: Row[] = [];
  down = false;
  refuseRead: string | null = null;
  /** Saves, but the answer never arrives. */
  deaf = false;
  refuse: Action["k"] | null = null;
  calls = 0;
  link(by: Side) {
    const reply = (rows: Row[]) => ({ rev: this.rows.length, now: Date.now(), rows });
    return {
      act: async (events: Sent[]) => {
        this.calls += 1;
        await Promise.resolve();
        if (this.down) throw new Error("network");
        if (events.some((e) => e.body.k === this.refuse)) throw new Refused("no");
        const mine = events.map((e) => {
          const had = this.rows.find((r) => r.cid === e.cid);
          if (had) return had;
          const row: Row = { rev: this.rows.length + 1, cid: e.cid, by, at: Date.now() - e.ago, body: e.body };
          this.rows.push(row);
          return row;
        });
        if (this.deaf) throw new Error("timeout");
        return reply(mine);
      },
      state: async (after: number) => {
        await Promise.resolve();
        if (this.down) throw new Error("network");
        if (this.refuseRead) throw new Refused("no", this.refuseRead);
        return reply(this.rows.slice(after));
      },
    };
  }
}
const settle = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const open = (server: Server, side: Side, key?: string) => {
  const seen = { view: null as View | null };
  const sync = new LiveSync(server.link(side), side, (v) => { seen.view = v; }, key);
  return { sync, seen, item: () => seen.view!.state.items.q1 };
};

describe("keeping two laptops in step", () => {
  beforeEach(() => { vi.useFakeTimers(); sessionStorage.clear(); });
  afterEach(() => vi.useRealTimers());

  it("shows your own action at once, before the database answers", () => {
    const a = open(new Server(), "t");
    a.sync.send({ k: "open", qid: "q1" });
    expect(a.item()).toBeTruthy();
    expect(a.seen.view!.waiting).toBe(1);
  });
  it("never falls back to the last question while an earlier step is still on its way", async () => {
    const server = new Server(), link = server.link("t"), seen: (string | null)[] = [];
    let answer = () => {};
    const sync = new LiveSync({ ...link, act: async (events) => { const reply = await link.act(events); await new Promise<void>((done) => { answer = done; }); return reply; } }, "t", (v) => seen.push(v.state.cur));
    sync.send({ k: "open", qid: "q1" }); await settle(); answer(); await settle();
    seen.length = 0;
    sync.send({ k: "queue", list: ["q3"] }); sync.send({ k: "open", qid: "q2" }); await settle();
    // His line-up is left out of the broadcast, so the question arrives with a number missing before it.
    sync.receive([server.rows[2]]); await settle(); answer(); await settle();
    expect(seen.slice(1).every((cur) => cur === "q2")).toBe(true);
    expect(server.rows.map((r) => r.body.k)).toEqual(["open", "queue", "open"]);
  });
  it("shows a step once, and sends it once, when its number comes early", async () => {
    const server = new Server(), t = open(server, "t");
    t.sync.send({ k: "open", qid: "q1" }); await settle();
    server.rows.push({ rev: 2, cid: "hers", by: "s", at: Date.now(), body: { k: "pick", l: "B" } });
    t.sync.send({ k: "more", ms: 0 }); await settle();
    t.sync.send({ k: "said", l: "C" }); await settle(50);
    expect(t.item().tries).toHaveLength(1);
    expect(t.seen.view!.waiting).toBe(0);
    expect(server.rows).toHaveLength(4);
  });
  it("keeps work done offline, sends it in order, and saves it once", async () => {
    const server = new Server(), t = open(server, "t"), s = open(server, "s");
    t.sync.send({ k: "open", qid: "q1" }); await settle();
    await s.sync.pull(); s.sync.send({ k: "join" }); await settle();
    server.down = true;
    s.sync.send({ k: "pick", l: "A" }); s.sync.send({ k: "out", l: "D" }); s.sync.send({ k: "pick", l: "B" }); await settle(10);
    expect(s.seen.view).toMatchObject({ online: false, waiting: 3 });
    expect(s.item()).toMatchObject({ pick: "B", log: ["A", "B"], out: ["D"] });
    server.down = false; await settle(9000);
    expect(s.seen.view).toMatchObject({ online: true, waiting: 0 });
    await t.sync.pull();
    expect(t.item()).toMatchObject({ pick: "B", log: ["A", "B"], out: ["D"] });
    expect(server.rows).toHaveLength(5);
  });
  it("does not double an action that was saved but never confirmed", async () => {
    const server = new Server(), s = open(server, "s");
    server.rows.push({ rev: 1, cid: "x", by: "t", at: 0, body: { k: "open", qid: "q1" } }); await s.sync.pull();
    server.deaf = true; s.sync.send({ k: "out", l: "C" }); await settle();
    expect(s.item().out).toEqual(["C"]);
    server.deaf = false; await settle(5000);
    expect(s.item().out).toEqual(["C"]);
    expect(server.rows).toHaveLength(2);
  });
  it("asks again when a number is missing, whatever order they arrive in", async () => {
    const server = new Server(), t = open(server, "t"), s = open(server, "s");
    t.sync.send({ k: "open", qid: "q1" }); t.sync.send({ k: "hide", on: true }); t.sync.send({ k: "limit", ms: 60_000 }); await settle();
    s.sync.receive([server.rows[2]]); await settle();
    expect(s.item()).toMatchObject({ hidden: true, limit: { ms: 60_000 } });
    const before = s.seen.view!.state;
    s.sync.receive([server.rows[1], server.rows[0]]);
    expect(s.seen.view!.state).toBe(before);
  });
  it("isolates refused actions and keeps them visible and recoverable", async () => {
    const server = new Server(), t = open(server, "t");
    server.down = true;
    t.sync.send({ k: "open", qid: "q1" }); t.sync.send({ k: "why", on: true }); t.sync.send({ k: "hide", on: true }); await settle(10);
    server.down = false; server.refuse = "why"; await settle(9000);
    expect(server.rows.map((r) => r.body.k)).toEqual(["open", "hide"]);
    expect(t.item()).toMatchObject({ why: false, hidden: true });
    expect(t.seen.view).toMatchObject({ waiting: 0, errors: [{ action: "why", reason: "refused", recoverable: false }] });
    const cid = t.seen.view!.errors[0].cid;
    server.refuse = null; t.sync.retry(cid); await settle();
    expect(t.seen.view!.errors).toHaveLength(1);
    t.sync.discard(cid);
    expect(t.seen.view!.errors).toEqual([]);
  });
  it("sends typing as its latest text, not letter by letter", async () => {
    const server = new Server(), t = open(server, "t");
    t.sync.send({ k: "card", id: "own" }); await settle();
    const before = server.calls;
    for (const text of ["d", "do", "dog", "dogs"]) { t.sync.send({ k: "own", text }); await settle(30); }
    await settle(400);
    expect(server.rows[server.rows.length - 1].body).toMatchObject({ k: "own", text: "dogs", cardId: "own" });
    expect(server.calls - before).toBeLessThanOrEqual(2);
  });
  it("restores debounced private notes by question after an immediate refresh", async () => {
    const server = new Server(), key = "live:teacher:1:t";
    const first = open(server, "t", key);
    first.sync.send({ k: "open", qid: "q1" });
    first.sync.send({ k: "open", qid: "q2" });
    await settle();
    for (const text of ["A", "A note"]) first.sync.send({ k: "note", qid: "q1", text });
    first.sync.send({ k: "note", qid: "q2", text: "Different note" });
    expect(first.item().note).toBe("A note");
    expect(first.seen.view?.waiting).toBe(2);
    first.sync.stop();
    const refresh = open(server, "t", key);
    await refresh.sync.pull();
    await settle(500);
    const saved = replay(server.rows).items;
    expect([saved.q1.note, saved.q2.note]).toEqual(["A note", "Different note"]);
    expect(server.rows.filter((r) => r.body.k === "note")).toHaveLength(2);
  });
  it("picks up unsent work after a refresh", async () => {
    const server = new Server(), first = open(server, "s", "live:1:s");
    server.rows.push({ rev: 1, cid: "x", by: "t", at: 0, body: { k: "open", qid: "q1" } }); await first.sync.pull();
    server.down = true; first.sync.send({ k: "pick", l: "E" }); await settle(10); first.sync.stop();
    server.down = false;
    const second = open(server, "s", "live:1:s"); await second.sync.pull(); await settle();
    expect(second.item().pick).toBe("E");
    expect(replay(server.rows).items.q1.pick).toBe("E");
    expect(server.rows).toHaveLength(2);
  });
  it("waits for prior actions to be acknowledged before a caller can end", async () => {
    const server = new Server(), t = open(server, "t");
    server.down = true;
    t.sync.send({ k: "open", qid: "q1" }); t.sync.send({ k: "hide", on: true });
    await expect(t.sync.drain()).rejects.toThrow("offline");
    server.down = false; await settle(9000); await t.sync.drain();
    t.sync.send({ k: "end" }); await settle();
    expect(t.seen.view).toMatchObject({ state: { phase: "ended" }, ending: false });
  });
  it("keeps a denied read visible and stops polling it", async () => {
    const server = new Server(), t = open(server, "s");
    server.refuseRead = "42501";
    await t.sync.pull();
    expect(t.seen.view!.errors).toMatchObject([{ cid: "read", action: "read", reason: "access-denied", recoverable: false }]);
    const calls = server.calls; await settle(30_000); await t.sync.pull();
    expect(server.calls).toBe(calls);
  });
  it("keeps a rejected post-sleep change available after the server closes a stale session", async () => {
    const server = new Server(), seen: View[] = [];
    const sync = new LiveSync({ ...server.link("s"), act: async () => ({ closed: true, now: Date.now(), rev: 0, rows: [] }) }, "s", (v) => seen.push(v), "closed");
    sync.send({ k: "pick", l: "B" });
    await settle();
    const [error] = seen.at(-1)!.errors;
    expect(error).toMatchObject({ action: "pick", recoverable: false });
    const next = open(server, "s", "closed");
    await next.sync.pull();
    expect(next.sync.unsaved(error.cid)).toMatchObject({ k: "pick", l: "B" });
    await expect(next.sync.drain()).rejects.toThrow("refused");
    next.sync.discard(error.cid);
    await expect(next.sync.drain()).resolves.toBeUndefined();
    expect(next.sync.unsaved(error.cid)).toBeUndefined();
    expect(server.rows).toEqual([]);
  });
  it("rechecks a previously blocked read and allows a transient refusal to be retried", async () => {
    sessionStorage.setItem("read", JSON.stringify({ errors: [{ cid: "read", action: "read", reason: "access-denied", recoverable: false }] }));
    const server = new Server(), t = open(server, "s", "read");
    server.refuseRead = "P0001";
    await t.sync.pull();
    expect(t.seen.view!.errors).toMatchObject([{ cid: "read", recoverable: true }]);
    server.refuseRead = null;
    t.sync.retry("read"); await settle();
    expect(t.seen.view).toMatchObject({ ready: true, errors: [] });
  });
  it("accepts an acknowledged change even if the browser blocks storage access", async () => {
    const server = new Server();
    const store = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    const sync = new LiveSync(server.link("t"), "t", () => {}, "blocked", store);
    sync.send({ k: "open", qid: "q1" }); await settle();
    await expect(sync.drain()).resolves.toBeUndefined();
    expect(server.rows).toHaveLength(1);
  });
  it("surfaces sessionStorage failures and lets the caller retry persistence", async () => {
    const server = new Server(); let fail = true, current: View | null = null;
    const store = { getItem: () => null, setItem: () => { if (fail) throw new Error("quota"); } };
    const sync = new LiveSync(server.link("s"), "s", (v) => { current = v; }, "live:viewer:session:s", store);
    sync.send({ k: "pick", l: "B" });
    expect(current!.errors).toMatchObject([{ cid: "storage", action: "storage", reason: "storage-unavailable", recoverable: true }]);
    fail = false; sync.retry("storage");
    expect(current!.errors).toEqual([]);
  });
  it("keeps large board parcels under the migration's 100 KB limit", async () => {
    const server = new Server(), t = open(server, "s");
    const el = (id: string) => ({ id, type: "freedraw", version: 1, versionNonce: 1, x: 0, y: 0, points: Array.from({ length: 2_000 }, (_, i) => [i, i]) });
    t.sync.send({ k: "els", els: [el("board-1"), el("board-2")] } as Action);
    expect(t.seen.view!.errors).toEqual([]);
    await settle();
    expect(server.rows[0].body.k).toBe("els");
  });
  it("rotates the try id and keeps a delayed callback off the retry", async () => {
    const server = new Server(), t = open(server, "t");
    t.sync.send({ k: "open", qid: "q1" }); await settle();
    t.sync.send({ k: "said", l: "A" }); await settle();
    const first = t.sync.capture();
    t.sync.send({ k: "again" }); await settle();
    const second = t.sync.capture();
    expect(second.attemptId).not.toBe(first.attemptId);
    t.sync.sendBound({ k: "pick", l: "D" }, first); await settle();
    expect(t.item()).toMatchObject({ pick: "", sent: false, tries: [{ pick: "A" }] });
    t.sync.sendBound({ k: "pick", l: "B" }, second); t.sync.sendBound({ k: "send" }, second); await settle();
    expect(t.item().tries.map((tryItem) => tryItem.pick)).toEqual(["A", "B"]);
    expect(replay(server.rows).items.q1.tries.map((tryItem) => tryItem.pick)).toEqual(["A", "B"]);
  });
});
