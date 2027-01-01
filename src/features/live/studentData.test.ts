import { describe, expect, it } from "vitest";
import { lrFront, rcFront } from "./studentData";
import { isOwnCard } from "./cardIdentity";

const forbidden = /correctAnswer|correct|explanation|percent|responseCount|summaries|explanationMedia/i;

describe("live student data projections", () => {
  it("copies only LR text and choice fields", () => {
    const source = { qid: "PT101-S2-Q1", pt: 101, section: 2, qnum: 1, qtype: "Flaw", difficulty: 4, stimulus: "stimulus",
      questionStem: "stem", answerChoices: { A: "a", B: "b", C: "c", D: "d", E: "e" }, correctAnswer: "B",
      breakdown: { conclusion: "private" }, answerChoiceExplanations: { B: { verdict: "correct", whyCorrect: "private reason" } } };
    const front = lrFront(source as never);
    expect(front.choices).toHaveLength(5);
    expect(JSON.stringify(front)).not.toMatch(forbidden);
    expect(JSON.stringify(front)).not.toContain("private");
  });

  it("copies only visible RC text and choice fields", () => {
    const passage = { passageId: 7, preptest: 101, section: 1, setNumber: 1, text: "passage", title: null, topic: null,
      format: null, frameworks: [], difficulty: 1, summaries: { standard: "private", brief: null, anotherWay: null }, questions: [] };
    const question = { questionId: 44, position: 1, questionType: "Main Point", questionTypeFamily: "Big Picture", difficulty: 1,
      prompt: "stem", correctAnswer: "C", hasWrittenExplanation: true, explanationBlocks: [{ heading: null, body: "private" }],
      totalResponses: 999, features: [], choices: [{ letter: "A", text: "choice", tag: null, percent: 99, responseCount: 900, correct: true, explanation: "private" }] };
    const front = rcFront({ pt: 101, section: 1, qnum: 1, passageId: 7 }, passage as never, question as never);
    expect(JSON.stringify(front)).not.toMatch(forbidden);
    expect(JSON.stringify(front)).not.toContain("private");
  });

  it("recognizes old and unique example card ids", () => {
    expect(isOwnCard("own")).toBe(true);
    expect(isOwnCard("own:550e8400-e29b-41d4-a716-446655440000")).toBe(true);
    expect(isOwnCard("unless")).toBe(false);
  });
});
