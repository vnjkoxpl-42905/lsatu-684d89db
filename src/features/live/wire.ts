import type { Anchor, Drawing, Pt } from "./marks";

/** Shown while it happens and never saved: the pointer, and a stroke or words not finished yet. */
export interface Flash { qid: string; stroke?: Drawing | null; dot?: { a: Anchor; p: Pt } | null }

const GAP_MS = 100;
/** Sent again this often while nothing moves, so the other laptop can drop whatever it stops hearing about. */
const BEAT_MS = 1500;
export const STALE_MS = 4000;

/** Passes flashes to the other laptop, ten a second at most. Only the latest matters, so the ones between are skipped. */
export class Wire {
  push: ((f: Flash) => void) | null = null;
  private ears = new Set<(f: Flash) => void>();
  private next: Partial<Flash> = {};
  private held: Partial<Flash> = {};
  private timer: ReturnType<typeof setTimeout> | undefined;
  private beat: ReturnType<typeof setTimeout> | undefined;
  private last = -Infinity;

  tell(f: Flash) {
    Object.assign(this.held, f);
    Object.assign(this.next, f);
    this.timer ??= setTimeout(this.flush, Math.max(0, this.last + GAP_MS - Date.now()));
  }
  /** The stroke is saved now, and its saved copy takes over. */
  saved() { delete this.held.stroke; delete this.next.stroke; }
  listen(ear: (f: Flash) => void) { this.ears.add(ear); return () => { this.ears.delete(ear); }; }
  hear(f: Flash) { this.ears.forEach((ear) => ear(f)); }
  stop() { clearTimeout(this.timer); clearTimeout(this.beat); this.timer = undefined; this.push = null; }

  private flush = () => {
    this.timer = undefined;
    const f = this.next;
    this.next = {};
    if ("stroke" in f || "dot" in f) { this.last = Date.now(); this.push?.(f as Flash); }
    clearTimeout(this.beat);
    if (this.held.stroke || this.held.dot) this.beat = setTimeout(() => this.tell({ ...this.held } as Flash), BEAT_MS);
  };
}
