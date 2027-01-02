import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { liveActiveFallbackMs, livePendingPollMs, livePollDelay, lookout } from "./lookout";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });
const settle = () => vi.advanceTimersByTimeAsync(0);

describe("lookout", () => {
  it("uses a slow healthy fallback and distinct idle and waiting fallbacks", () => {
    expect(livePollDelay(true, false)).toBe(60_000);
    expect(livePollDelay(false, false)).toBe(20_000);
    expect(livePollDelay(false, true)).toBe(7_500);
  });
  it("catches active session missed broadcasts within ten seconds", () => {
    expect(liveActiveFallbackMs).toBe(10_000);
    expect(livePendingPollMs).toBe(2_500);
  });
  it("asks again within a second when a question fails", async () => {
    const ask = vi.fn().mockRejectedValueOnce(new Error("lock")).mockResolvedValue("session"), found = vi.fn();
    lookout(ask, found).look();
    await settle();
    expect(found).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(found).toHaveBeenCalledWith("session");
  });

  it("slows down while it keeps failing, and never by more than eight seconds", async () => {
    const ask = vi.fn().mockRejectedValue(new Error("offline"));
    lookout(ask, vi.fn()).look();
    await vi.advanceTimersByTimeAsync(7_600);
    expect(ask).toHaveBeenCalledTimes(5);
    await vi.advanceTimersByTimeAsync(80_000);
    expect(ask).toHaveBeenCalledTimes(15);
  });

  it("serializes repeated look requests so an old answer cannot arrive last", async () => {
    const reply: ((x: string | null) => void)[] = [], found = vi.fn();
    const w = lookout(() => new Promise<string | null>((r) => reply.push(r)), found);
    w.look(); w.look();
    expect(reply).toHaveLength(1);
    reply[0](null); await settle();
    expect(reply).toHaveLength(2);
    reply[1]("session"); await settle();
    expect(found.mock.calls).toEqual([[null], ["session"]]);
  });

  it("says nothing and asks nothing after it stops", async () => {
    const ask = vi.fn().mockRejectedValue(new Error("offline")), found = vi.fn();
    const w = lookout(ask, found);
    w.look(); await settle(); w.stop();
    await vi.advanceTimersByTimeAsync(20_000); w.look();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(found).not.toHaveBeenCalled();
  });
});
