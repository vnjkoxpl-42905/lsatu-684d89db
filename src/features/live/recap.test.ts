import { describe, expect, it } from "vitest";
import { freshItem, START } from "./model";
import { recapDraft } from "./recap";

describe("opening a Live Session recap", () => {
  it("starts with submitted work, never private notes, an answer key, typed text or a link", () => {
    const a = "PT101-S2-Q6", b = "rc:124.1.3:50", bad = "[link](https://example.invalid)";
    const card = { text: bad, reply: "student draft", rows: [], answers: {}, lit: null, history: {} };
    const draft = recapDraft({
      ...START, order: [a, b, bad], cards: { "own:abc": card, "page:123": card, flaw: card },
      items: {
        [a]: { ...freshItem(a), answer: "C", note: "teacher secret", tries: [{ pick: "D", ms: 45000, said: false }, { pick: "A", ms: 2000, said: true }] },
        [b]: { ...freshItem(b), pick: "B", tries: [{ pick: bad, ms: 0, said: false }] },
      },
    });
    expect(draft.body).toContain("PrepTest 101, Section 2, Question 6. You chose D in 0:45. On your last try, you chose A.");
    expect(draft.body).toContain("PrepTest 124, Section 1, Question 3");
    expect(draft.body).toContain("Three kinds of Flaw answer");
    expect(draft.body).not.toMatch(/teacher secret|student draft|https|page:|chose [BC]|correct|[<>]/);
  });
  it("lets the teacher write the recap when only a board was shared", () => {
    expect(recapDraft(START).body).toBe("");
  });
});
