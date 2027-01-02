import { afterEach, describe, expect, it, vi } from "vitest";
import { FinishCheck, type SaveMessage } from "./finish";

describe("saving before End", () => {
  afterEach(() => vi.useRealTimers());
  it("waits for each open student tab without sending the work in the message", async () => {
    const teacher = new FinishCheck(), student = new FinishCheck();
    const sent: SaveMessage[] = [];
    teacher.push = (message) => { sent.push(message); };
    student.push = (message) => { sent.push(message); };
    student.flush = vi.fn(async () => {});
    const done = teacher.ask(2);
    await student.hear("s", sent[0]);
    expect(student.flush).toHaveBeenCalledOnce();
    expect(Object.keys(sent[1]).sort()).toEqual(["by", "id", "saved", "tab"]);
    await teacher.hear("t", sent[1]);
    await teacher.hear("t", sent[1]);
    await teacher.hear("t", { ...sent[1], id: "earlier", saved: false });
    await teacher.hear("t", { ...sent[1], tab: "second", saved: false });
    await expect(done).resolves.toBe(false);
  });
  it("accepts a saved reply and warns on a failed write, timeout or lost channel", async () => {
    vi.useFakeTimers();
    const teacher = new FinishCheck(), student = new FinishCheck();
    teacher.push = (message) => void student.hear("s", message);
    student.push = (message) => void teacher.hear("t", message);
    student.flush = async () => {};
    await expect(teacher.ask(1)).resolves.toBe(true);
    student.flush = async () => { throw new Error("offline"); };
    await expect(teacher.ask(1)).resolves.toBe(false);
    student.flush = undefined;
    const lost = teacher.ask(1);
    await vi.advanceTimersByTimeAsync(3500);
    await expect(lost).resolves.toBe(false);
    teacher.stop();
    const stopped = teacher.ask(1);
    await vi.advanceTimersByTimeAsync(3500);
    await expect(stopped).resolves.toBe(false);
  });
  it("retries during a staggered reconnect without counting the same student tab twice", async () => {
    vi.useFakeTimers();
    const teacher = new FinishCheck(), student = new FinishCheck();
    const done = teacher.ask(1);
    await vi.advanceTimersByTimeAsync(600);
    teacher.push = (message) => void student.hear("s", message);
    student.flush = vi.fn(async () => {});
    await vi.advanceTimersByTimeAsync(600);
    student.push = (message) => void teacher.hear("t", message);
    await vi.advanceTimersByTimeAsync(2500);
    await expect(done).resolves.toBe(true);
    expect(student.flush).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });
});
