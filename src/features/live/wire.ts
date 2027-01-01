import type { El, Rect } from "./board";
import type { Anchor, Drawing, Pt } from "./marks";

/** Shown while it happens and never saved: the pointer, and a stroke or words not finished yet. */
export interface Flash { qid: string; stroke?: Drawing | null; dot?: { a: Anchor; p: Pt } | null }

/** The same for the whiteboard: drawings in progress, the other person's pointer, and the part of the board the teacher is looking at. */
export interface BoardFlash { els?: El[] | null; at?: { x: number; y: number } | null; view?: Rect | null; /** Her board just opened, and needs to know where he is looking. */ hi?: true }

const GAP_MS = 100;
/** Sent again this often while nothing moves, so the other laptop can drop whatever it stops hearing about. */
const BEAT_MS = 1500;
export const STALE_MS = 4000;

/** Passes flashes to the other laptop, ten a second at most. Only the latest matters, so the ones between are skipped. */
export class Wire<F extends object = Flash> {
  push: ((f: F) => void) | null = null;
  private ears = new Set<(f: F) => void>();
  private next: Partial<F> = {};
  private held: Partial<F> = {};
  private timer: ReturnType<typeof setTimeout> | undefined;
  private beat: ReturnType<typeof setTimeout> | undefined;
  private last = -Infinity;
  private whole = -Infinity;

  tell(f: F) {
    Object.assign(this.held, f);
    Object.assign(this.next, f);
    this.timer ??= setTimeout(this.flush, Math.max(0, this.last + GAP_MS - Date.now()));
  }
  /** It is saved now, and its saved copy takes over. */
  drop(what: keyof F) { delete this.held[what]; delete this.next[what]; }
  listen(ear: (f: F) => void) { this.ears.add(ear); return () => { this.ears.delete(ear); }; }
  hear(f: F) { this.ears.forEach((ear) => ear(f)); }
  stop() { clearTimeout(this.timer); clearTimeout(this.beat); this.timer = undefined; this.push = null; }

  private flush = () => {
    this.timer = undefined;
    const held = Object.fromEntries(Object.entries(this.held).filter(([, v]) => v)) as Partial<F>;
    // While one thing keeps moving, whatever is still has to be heard of too.
    const all = Date.now() - this.whole >= BEAT_MS, f = all ? { ...held, ...this.next } : this.next;
    if (all) this.whole = Date.now();
    this.next = {};
    if (Object.keys(f).some((k) => k !== "qid")) { this.last = Date.now(); this.push?.(f as F); }
    clearTimeout(this.beat);
    if (Object.keys(held).some((k) => k !== "qid")) this.beat = setTimeout(() => this.tell({ ...this.held } as F), BEAT_MS);
  };
}
