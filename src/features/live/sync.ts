import { START, step, type Action, type Side, type State } from "./model";

/** One saved action, as the database numbers it. */
export interface Row { rev: number; cid: string; by: Side; at: number; body: Action }
export interface Sent { cid: string; ago: number; body: Action }
interface Reply { rev: number; now: number; rows: Row[]; closed?: boolean }
export interface Transport {
  act(events: Sent[]): Promise<Reply>;
  state(after: number): Promise<Reply>;
}
/** The database said no. Sending the same thing again will not help. */
export class Refused extends Error { constructor(message: string, readonly code?: string) { super(message); } }

interface Waiting { cid: string; at: number; body: Action }
export interface PendingStorage { getItem(key: string): string | null; setItem(key: string, value: string): void }
export interface SyncError { cid: string; action: Action["k"] | "read" | "storage"; reason: "access-denied" | "refused" | "too-large" | "storage-unavailable"; recoverable: boolean }
export interface View { state: State; ready: boolean; online: boolean; waiting: number; ending: boolean; errors: SyncError[] }

/** While one of these waits to be sent, a newer one replaces it: only the latest text matters. */
const LATEST = new Set<Action["k"]>(["reply", "own", "queue", "note"]);
// Accessing the browser's sessionStorage property can itself throw.
const tabStorage: PendingStorage = {
  getItem: (key) => sessionStorage.getItem(key),
  setItem: (key, value) => sessionStorage.setItem(key, value),
};
const BATCH = 20;
const TYPING_MS = 250;
const sameTarget = (a: Action, b: Action) => a.k === b.k && a.qid === b.qid && a.instanceId === b.instanceId && a.attemptId === b.attemptId && a.cardId === b.cardId && a.cardInstanceId === b.cardInstanceId;

export function replay(rows: Row[]): State {
  return rows.reduce((s, r) => step(s, r.body, r.at, r.by), START);
}

/**
 * Keeps one laptop in step with the saved list. What you do shows at once and
 * is sent in order; what the other person does arrives numbered. A missed
 * number is asked for again, and nothing is lost or doubled across a dropped
 * connection or a refresh.
 */
export class LiveSync {
  private base: State = START;
  private rev = 0;
  private early = new Map<number, Row>();
  private waiting: Waiting[] = [];
  private failed: Waiting[] = [];
  private busy = false;
  private pulling = false;
  private stopped = false;
  private ready = false;
  private online = true;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private failures = 0;
  private offset = 0;
  private trip = Infinity;
  private viewState: State = START;
  private errors: SyncError[] = [];
  private readBlocked = false;
  private endingCid: string | null = null;
  private drainers = new Set<{ resolve: () => void; reject: (error: Error) => void }>();
  get pending() { return this.waiting.length > 0; }

  constructor(private to: Transport, private side: Side, private onChange: (v: View) => void, private storageKey?: string, private store: PendingStorage = tabStorage) {
    try {
      const saved = JSON.parse((storageKey && store.getItem(storageKey)) || "[]");
      if (Array.isArray(saved)) this.waiting = saved;
      else {
        this.waiting = saved.waiting ?? []; this.failed = saved.failed ?? [];
        this.errors = saved.errors ?? this.failed.map((w: Waiting) => ({ cid: w.cid, action: w.body.k, reason: "refused", recoverable: false }));
      }
      // Authorization can change between visits. Always recheck it on mount.
      this.errors = this.errors.filter((e) => e.cid !== "read" && e.cid !== "storage");
      this.endingCid = this.waiting.find((w) => w.body.k === "end")?.cid ?? null;
    } catch { /* No storage: only a refresh while offline would lose anything. */ }
  }

  /** The database's clock, so both laptops show the same time. */
  now = () => Date.now() + this.offset;

  stop() { this.stopped = true; clearTimeout(this.timer); }

  send(body: Action) {
    body = this.bind(body);
    const last = this.waiting[this.waiting.length - 1];
    const fresh = { cid: crypto.randomUUID(), at: this.now(), body };
    if (this.endingCid && body.k !== "end") {
      this.failed.push(fresh); this.errors = [...this.errors, { cid: fresh.cid, action: body.k, reason: "refused", recoverable: true }]; this.emit(); return;
    }
    if (body.k === "end" && this.failed.length) {
      this.failed.push(fresh);
      this.errors = [...this.errors, { cid: fresh.cid, action: "end", reason: "refused", recoverable: true }];
      this.emit(); return;
    }
    const sizeLimit = body.k === "els" ? 100_000 : 8_000;
    if (new TextEncoder().encode(JSON.stringify(body)).byteLength > sizeLimit) {
      this.failed.push(fresh);
      this.errors = [...this.errors, { cid: fresh.cid, action: body.k, reason: "too-large", recoverable: false }];
      this.emit();
      return;
    }
    if (body.k === "end") this.endingCid = fresh.cid;
    // While a request is out, what it carries must stay as it was sent.
    if (last && (!this.busy || this.waiting.length > this.out) && LATEST.has(body.k) && sameTarget(last.body, body)) {
      this.waiting[this.waiting.length - 1] = fresh;
    }
    else this.waiting.push(fresh);
    this.emit();
    if (this.failures) return;
    if (LATEST.has(body.k)) { clearTimeout(this.timer); this.timer = setTimeout(() => void this.flush(), TYPING_MS); } else void this.flush();
  }
  /** Snapshot used by render callbacks so delayed events keep their original target. */
  capture(): Pick<Action, "qid" | "instanceId" | "attemptId" | "cardId" | "cardInstanceId"> {
    const s = this.viewState, item = s.cur ? s.items[s.cur] : undefined;
    return { qid: item?.qid, instanceId: s.instanceId, attemptId: s.attemptId, cardId: s.card ?? undefined, cardInstanceId: s.cardInstanceId };
  }
  sendBound(body: Action, binding: Pick<Action, "qid" | "instanceId" | "attemptId" | "cardId" | "cardInstanceId">) {
    this.send({ ...body, ...Object.fromEntries(Object.entries(binding).filter(([, value]) => value !== undefined)) } as Action);
  }
  retry(cid: string) {
    if (cid === "storage") { this.errors = this.errors.filter((e) => e.cid !== "storage"); this.emit(); return; }
    if (cid === "read") {
      const error = this.errors.find((e) => e.cid === "read");
      if (!error?.recoverable) return;
      this.errors = this.errors.filter((e) => e.cid !== "read"); this.readBlocked = false; this.emit(); void this.pull(); return;
    }
    const found = this.failed.find((w) => w.cid === cid);
    if (!found) return;
    if (found.body.k === "end" && this.failed.some((w) => w.cid !== cid)) return;
    if (this.errors.find((e) => e.cid === cid)?.recoverable === false) return;
    this.failed = this.failed.filter((w) => w.cid !== cid);
    this.errors = this.errors.filter((e) => e.cid !== cid);
    this.waiting.push(found); this.emit(); void this.flush();
  }
  unsaved(cid: string): Action | undefined { return this.failed.find((w) => w.cid === cid)?.body; }

  discard(cid: string) { this.failed = this.failed.filter((w) => w.cid !== cid); this.errors = this.errors.filter((e) => e.cid !== cid); this.emit(); }
  drain(): Promise<void> {
    const blocking = this.errors.find((error) => error.cid !== "storage");
    if (blocking) return Promise.reject(new Error(blocking.reason));
    if (!this.waiting.length && !this.failed.length) return Promise.resolve();
    if (!this.online) return Promise.reject(new Error("offline"));
    return new Promise((resolve, reject) => this.drainers.add({ resolve, reject }));
  }
  private bind(body: Action): Action {
    const snap = this.capture();
    if (body.k === "open") return { ...body, instanceId: body.instanceId ?? crypto.randomUUID(), attemptId: body.attemptId ?? crypto.randomUUID() };
    if (body.k === "again") return { ...snap, ...body, nextAttemptId: body.nextAttemptId ?? crypto.randomUUID() };
    if (body.k === "card") return { ...snap, ...body, cardInstanceId: body.id ? body.cardInstanceId ?? crypto.randomUUID() : body.cardInstanceId ?? snap.cardInstanceId };
    const questionKinds = new Set<Action["k"]>(["pick", "out", "flag", "send", "said", "show", "why", "hide", "limit", "more", "hold", "ink", "board"]);
    const cardKinds = new Set<Action["k"]>(["row", "lit", "reply", "own"]);
    if (questionKinds.has(body.k)) return { ...snap, ...body, ...Object.fromEntries(Object.entries({ qid: body.qid ?? snap.qid, instanceId: body.instanceId ?? snap.instanceId, attemptId: body.attemptId ?? snap.attemptId }).filter(([, value]) => value !== undefined)) } as Action;
    if (cardKinds.has(body.k)) return { ...snap, ...body, cardId: body.cardId ?? snap.cardId, cardInstanceId: body.cardInstanceId ?? snap.cardInstanceId } as Action;
    return body;
  }
  /** How many of `waiting` the request now out is carrying. */
  private out = 0;

  receive(rows: Row[]) {
    let moved = false;
    const here = new Set<string>();
    for (const r of rows) { if (r.rev > this.rev) this.early.set(r.rev, r); else here.add(r.cid); }
    for (let r = this.early.get(this.rev + 1); r; r = this.early.get(this.rev + 1)) {
      this.early.delete(r.rev);
      this.rev = r.rev;
      this.base = step(this.base, r.body, r.at, r.by);
      if (this.endingCid === r.cid) this.endingCid = null;
      here.add(r.cid);
      moved = true;
    }
    // One that came ahead of its turn stays in view from `waiting`, or the page would fall back to how it was.
    const keep = this.waiting.filter((w) => !here.has(w.cid));
    if (keep.length !== this.waiting.length) { this.waiting = keep; moved = true; }
    if (moved) this.emit();
    // A number is missing, so ask for what came between.
    if (this.early.size) void this.pull();
  }

  /** Saved already, and waiting only for the numbers before it. */
  private ahead() { return new Set([...this.early.values()].map((r) => r.cid)); }

  async pull() {
    if (this.pulling || this.stopped || this.readBlocked) return;
    this.pulling = true;
    try {
      const reply = await this.timed(() => this.to.state(this.rev));
      this.ready = true;
      this.readBlocked = false;
      this.errors = this.errors.filter((e) => e.cid !== "read");
      this.up();
      this.receive(reply.rows);
      this.emit();
      if (this.waiting.length) void this.flush();
    } catch (error) {
      if (!(error instanceof Refused)) this.down();
      else { this.addError("read", error, "read"); this.readBlocked = error.code === "42501"; this.emit(); }
    } finally { this.pulling = false; }
  }

  async flush(size = BATCH): Promise<void> {
    const saved = this.ahead(), batch = this.waiting.filter((w) => !saved.has(w.cid)).slice(0, size);
    if (this.busy || this.stopped || !batch.length) return;
    clearTimeout(this.timer);
    this.busy = true;
    this.out = this.waiting.indexOf(batch[batch.length - 1]) + 1;
    let next = BATCH;
    try {
      const reply = await this.timed(() => this.to.act(batch.map((w) => ({ cid: w.cid, ago: Math.max(0, Math.round(this.now() - w.at)), body: w.body }))));
      if (reply.closed) throw new Refused("The session has ended", "55000");
      this.up();
      // Anything the database had no use for (joining twice) is done with too.
      const done = new Set(batch.map((w) => w.cid));
      this.receive(reply.rows);
      const ahead = this.ahead();
      this.waiting = this.waiting.filter((w) => !done.has(w.cid) || ahead.has(w.cid));
      if (this.endingCid && reply.rows.some((r) => r.cid === this.endingCid)) this.endingCid = null;
      this.errors = this.errors.filter((e) => !done.has(e.cid));
      this.emit();
      if (reply.rev > this.rev) void this.pull();
    } catch (error) {
      if (!(error instanceof Refused)) { this.down(); this.busy = false; this.out = 0; return; }
      // One refused action refuses its whole batch: go one at a time and drop only that one.
      if (batch.length > 1) next = 1;
      else {
        const rejected = batch[0];
        this.waiting = this.waiting.filter((w) => w.cid !== rejected.cid);
        this.failed.push(rejected); this.addError(rejected.cid, error, rejected.body.k);
        if (this.endingCid === rejected.cid) this.endingCid = null;
        this.emit(); void this.pull();
      }
    }
    this.busy = false;
    this.out = 0;
    if (this.waiting.length) return this.flush(next);
  }

  /** Try again now: the connection came back, or the page is in view again. */
  wake() { this.failures = 0; clearTimeout(this.timer); void this.pull(); }

  private async timed<T extends Reply>(call: () => Promise<T>): Promise<T> {
    const start = Date.now();
    const reply = await call();
    const trip = Date.now() - start;
    if (this.stopped) throw new Refused("stopped");
    // The quickest trip gives the best reading of the other clock.
    if (trip <= this.trip) { this.trip = trip; this.offset = reply.now - (start + trip / 2); }
    return reply;
  }
  private up() { this.failures = 0; if (!this.online) { this.online = true; this.emit(); } }
  private down() {
    if (this.stopped) return;
    this.failures += 1;
    if (this.online) { this.online = false; this.emit(); }
    for (const waiter of this.drainers) waiter.reject(new Error("offline"));
    this.drainers.clear();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.pull(), Math.min(8000, 500 * 2 ** this.failures));
  }
  private emit() {
    if (this.stopped) return;
    if (this.storageKey) {
      try {
        this.store.setItem(this.storageKey, JSON.stringify({ waiting: this.waiting, failed: this.failed, errors: this.errors.filter((e) => e.cid !== "storage" && e.cid !== "read") }));
        this.errors = this.errors.filter((e) => e.cid !== "storage");
      } catch {
        if (!this.errors.some((e) => e.cid === "storage")) this.errors = [...this.errors, { cid: "storage", action: "storage", reason: "storage-unavailable", recoverable: true }];
      }
    }
    this.viewState = this.waiting.filter((w) => w.cid !== this.endingCid).reduce((s, w) => step(s, w.body, w.at, this.side), this.base);
    this.onChange({ state: this.viewState, ready: this.ready, online: this.online, waiting: this.waiting.length, ending: !!this.endingCid, errors: [...this.errors] });
    const blocking = this.errors.find((error) => error.cid !== "storage");
    if (blocking) {
      for (const waiter of this.drainers) waiter.reject(new Error(blocking.reason));
      this.drainers.clear();
    } else if (!this.waiting.length && !this.failed.length) {
      for (const waiter of this.drainers) waiter.resolve();
      this.drainers.clear();
    }
  }
  private addError(cid: string, error: Refused, action: Action["k"] | "read" = "read") {
    this.errors = [...this.errors.filter((item) => item.cid !== cid), { cid, action, reason: error.code === "42501" ? "access-denied" : "refused", recoverable: action === "read" && error.code !== "42501" }];
  }
}
