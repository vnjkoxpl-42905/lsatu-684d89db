import { START, step, type Action, type Side, type State } from "./model";

/** One saved action, as the database numbers it. */
export interface Row { rev: number; cid: string; by: Side; at: number; body: Action }
export interface Sent { cid: string; ago: number; body: Action }
interface Reply { rev: number; now: number; rows: Row[] }
export interface Transport {
  act(events: Sent[]): Promise<Reply>;
  state(after: number): Promise<Reply>;
}
/** The database said no. Sending the same thing again will not help. */
export class Refused extends Error {}

interface Waiting { cid: string; at: number; body: Action }
export interface View { state: State; ready: boolean; online: boolean; waiting: number }

/** While one of these waits to be sent, a newer one replaces it: only the latest text matters. */
const LATEST = new Set<Action["k"]>(["reply", "own", "queue"]);
const BATCH = 20;
const TYPING_MS = 250;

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
  private busy = false;
  private pulling = false;
  private stopped = false;
  private ready = false;
  private online = true;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private failures = 0;
  private offset = 0;
  private trip = Infinity;

  constructor(private to: Transport, private side: Side, private onChange: (v: View) => void, private storageKey?: string) {
    try {
      this.waiting = JSON.parse((storageKey && sessionStorage.getItem(storageKey)) || "[]");
    } catch { /* No storage: only a refresh while offline would lose anything. */ }
  }

  /** The database's clock, so both laptops show the same time. */
  now = () => Date.now() + this.offset;

  stop() { this.stopped = true; clearTimeout(this.timer); }

  send(body: Action) {
    const last = this.waiting[this.waiting.length - 1];
    const fresh = { cid: crypto.randomUUID(), at: this.now(), body };
    // While a request is out, what it carries must stay as it was sent.
    if (last && !this.busy && LATEST.has(body.k) && last.body.k === body.k) this.waiting[this.waiting.length - 1] = fresh;
    else if (last && this.busy && this.waiting.length > this.out && LATEST.has(body.k) && last.body.k === body.k) this.waiting[this.waiting.length - 1] = fresh;
    else this.waiting.push(fresh);
    this.emit();
    if (this.failures) return;
    if (LATEST.has(body.k)) { clearTimeout(this.timer); this.timer = setTimeout(() => void this.flush(), TYPING_MS); } else void this.flush();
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
    if (this.pulling || this.stopped) return;
    this.pulling = true;
    try {
      const reply = await this.timed(() => this.to.state(this.rev));
      this.ready = true;
      this.up();
      this.receive(reply.rows);
      this.emit();
      if (this.waiting.length) void this.flush();
    } catch (error) {
      if (!(error instanceof Refused)) this.down();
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
      this.up();
      // Anything the database had no use for (joining twice) is done with too.
      const done = new Set(batch.map((w) => w.cid));
      this.receive(reply.rows);
      const ahead = this.ahead();
      this.waiting = this.waiting.filter((w) => !done.has(w.cid) || ahead.has(w.cid));
      this.emit();
      if (reply.rev > this.rev) void this.pull();
    } catch (error) {
      if (!(error instanceof Refused)) { this.down(); this.busy = false; this.out = 0; return; }
      // One refused action refuses its whole batch: go one at a time and drop only that one.
      if (batch.length > 1) next = 1;
      else { this.waiting = this.waiting.filter((w) => w.cid !== batch[0].cid); this.emit(); void this.pull(); }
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
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.pull(), Math.min(8000, 500 * 2 ** this.failures));
  }
  private emit() {
    if (this.stopped) return;
    if (this.storageKey) try { sessionStorage.setItem(this.storageKey, JSON.stringify(this.waiting)); } catch { /* as above */ }
    this.onChange({ state: this.waiting.reduce((s, w) => step(s, w.body, w.at, this.side), this.base), ready: this.ready, online: this.online, waiting: this.waiting.length });
  }
}
