import { describe, expect, it } from "vitest";
import { examSheets, sectionLine, testLine } from "./examSheets";
import { GRID, layoutRows } from "./sheetScene";

describe("what the Practice Exams stage says about time", () => {
  it("adds up a full test on the student's own clock, break included", () => {
    expect(testLine(35)).toBe("Three sections and a break, 1 h 55 min");
    expect(testLine(52.5)).toBe("Three sections and a break, about 2 h 48 min");
    expect(testLine(70)).toBe("Three sections and a break, 3 h 40 min");
  });
  it("promises no time while the profile clock is loading, and none when untimed", () => {
    expect(testLine(undefined)).toBe("Three sections and a break");
    expect(sectionLine(undefined)).toBe("Logical Reasoning or Reading Comprehension");
    expect(testLine(null)).toBe("Three sections and a break, untimed");
    expect(sectionLine(null)).toBe("Logical Reasoning or Reading Comprehension, untimed");
    expect(examSheets(undefined, null)[0].title).toBe("");
  });
  it("keeps the half minute of time and a half", () => {
    expect(sectionLine(52.5)).toBe("Logical Reasoning or Reading Comprehension, 52:30");
    expect(examSheets(52.5, null)[0].title).toBe("52:30");
  });
});

describe("what is engraved on the glass", () => {
  it("puts the chosen section's own number and question count on one sheet", () => {
    const [section] = examSheets(35, { kind: "section", pt: 127, section: 3, groups: [7, 6, 7, 7] });
    expect(section).toEqual({ groups: [7, 6, 7, 7], title: "127", note: "PrepTest\nSection 3" });
  });
  it("shows a test as its three real sections, in order", () => {
    const sheets = examSheets(35, { kind: "test", pt: 119, sections: [[5, 7, 7, 7], [25], [26]] });
    expect(sheets.slice(1).map((sheet) => [sheet.title, sheet.groups])).toEqual([["1", [5, 7, 7, 7]], ["2", [25]], ["3", [26]]]);
  });
  it.each([[[25]], [[28]], [[7, 7, 6, 7]], [[8, 8, 8, 8]], [[5, 5, 5, 5, 5, 5]]])("gives every question in %j its own place", (groups) => {
    const rows = layoutRows(groups), total = groups.reduce((sum, n) => sum + n, 0);
    expect(rows.map((row) => row.question)).toEqual(Array.from({ length: total }, (_, i) => i + 1));
    expect(new Set(rows.map((row) => row.slot)).size).toBe(total);
    expect(Math.max(...rows.map((row) => row.slot))).toBeLessThan(GRID.slots * 2);
  });
});
