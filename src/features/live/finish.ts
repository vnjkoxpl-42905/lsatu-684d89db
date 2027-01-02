import type { Side } from "./model";

/** A final, private round trip before End. Only a request ID and save status cross this channel. */
export type SaveMessage = { by: Side; id: string; tab: string; saved?: boolean };
const CHECK_MS = 3_000;

export class FinishCheck {
  private tab = crypto.randomUUID();
  private pending?: { id: string; replies: Set<string>; count: number; resolve: (saved: boolean) => void };
  private retry?: ReturnType<typeof setInterval>;
  private timer?: ReturnType<typeof setTimeout>;
  push?: (message: SaveMessage) => void;
  flush?: () => Promise<void>;

  ask(count: number): Promise<boolean> {
    this.resolve(false);
    if (count < 1) return Promise.resolve(false);
    return new Promise((resolve) => {
      const id = crypto.randomUUID();
      this.pending = { id, count, resolve, replies: new Set() };
      this.timer = setTimeout(() => this.resolve(false), CHECK_MS);
      // Presence can reconnect a moment before either broadcast channel.
      const check = () => this.push?.({ by: "t", id, tab: this.tab });
      this.retry = setInterval(check, 500);
      check();
    });
  }

  async hear(side: Side, message: SaveMessage) {
    if (!message?.id || typeof message.id !== "string" || typeof message.tab !== "string") return;
    if (side === "s" && message.by === "t" && this.flush) {
      let saved = false;
      try { await this.flush(); saved = true; } catch { /* The teacher gets a warning before closing. */ }
      this.push?.({ by: "s", id: message.id, tab: this.tab, saved });
    } else if (side === "t" && message.by === "s" && message.id === this.pending?.id) {
      if (message.saved !== true) return this.resolve(false);
      this.pending.replies.add(message.tab);
      if (this.pending.replies.size >= this.pending.count) this.resolve(true);
    }
  }

  stop() {
    this.push = undefined;
    this.resolve(false);
  }

  private resolve(saved: boolean) {
    clearInterval(this.retry);
    clearTimeout(this.timer);
    this.pending?.resolve(saved);
    this.pending = undefined;
  }
}
