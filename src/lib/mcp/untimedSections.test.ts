import { describe, expect, it } from "vitest";
import sections from "./sectionCatalog.generated.json";
import { prepareTeachingAssignment, teachingAssignmentEmailType, teachingAssignmentSettings } from "./teachingAssignment";
import { untimedSectionSetRefusal, wholeSectionOf } from "./untimedSectionSet";

type CatalogSection = { prep_test: number; section_number: number; section_type: "LR" | "RC"; question_ids: string[] };
const catalog = sections as CatalogSection[];
const rcSection = catalog.find((entry) => entry.section_type === "RC")!;
const lrSection = catalog.find((entry) => entry.section_type === "LR")!;

function sectionItem(entry: CatalogSection) {
  return {
    kind: "prep_test_section" as const,
    id: `PT${entry.prep_test}.S${entry.section_number}`,
    prep_test: entry.prep_test,
    section_type: entry.section_type,
    section_number: entry.section_number,
    question_ids: entry.question_ids,
  };
}

describe("untimed PrepTest sections through the hosted connector", () => {
  it("accepts unlimited as a timing mode and tells the model it means untimed", () => {
    expect(teachingAssignmentSettings.parse({ timing_mode: "unlimited" })).toEqual({ timing_mode: "unlimited" });
    expect(teachingAssignmentSettings.safeParse({ timing_mode: "untimed" }).success).toBe(false);
    expect(teachingAssignmentSettings.shape.timing_mode.description).toMatch(/untimed/i);
  });

  it.each([["LR", lrSection], ["RC", rcSection]] as const)("prepares an untimed %s section for the database plan", async (type, entry) => {
    const settings = teachingAssignmentSettings.parse({ timing_mode: "unlimited" });
    const draft = await prepareTeachingAssignment(sectionItem(entry), settings, false);
    expect(draft).toEqual({
      kind: "prep_test_section",
      pt: entry.prep_test,
      section: entry.section_number,
      section_type: type.toLowerCase(),
      question_ids: entry.question_ids,
    });
  });

  it("still refuses a timing mode on work that is not a section", async () => {
    await expect(prepareTeachingAssignment({ kind: "guided_drill", id: "x" }, { timing_mode: "unlimited" }, false))
      .rejects.toThrow("Timing mode applies only to PrepTest sections.");
  });

  it("does not email 'timed section' for untimed work", () => {
    expect(teachingAssignmentEmailType("timed section", { timing_mode: "unlimited" })).toBe("untimed section");
    expect(teachingAssignmentEmailType("timed section", { timing_mode: "70" })).toBe("timed section");
    expect(teachingAssignmentEmailType("timed section", {})).toBe("timed section");
    expect(teachingAssignmentEmailType("guided drill", { timing_mode: "unlimited" })).toBe("guided drill");
  });
});

describe("assign_homework refuses an untimed section set", () => {
  it("recognises LR sets drawn from one section, and RC sets that are one whole catalog section", () => {
    expect(wholeSectionOf(["PT101-S3-Q1", "PT101-S3-Q2"])).toEqual({ pt: 101, section: 3 });
    expect(wholeSectionOf(["PT101-S3-Q1", "PT101-S4-Q2"])).toBeNull();
    expect(wholeSectionOf([...rcSection.question_ids].reverse()))
      .toEqual({ pt: rcSection.prep_test, section: rcSection.section_number });
    expect(wholeSectionOf(rcSection.question_ids.slice(1))).toBeNull();
    expect(wholeSectionOf([])).toBeNull();
  });

  it("refuses the 2026-12-11 set and points to the call that saves the clock", () => {
    const refusal = untimedSectionSetRefusal({
      title: "PT101.S3 (LR) · Untimed",
      description: null,
      question_qids: Array.from({ length: 25 }, (_, i) => `PT101-S3-Q${i + 1}`),
    });
    expect(refusal).toContain("Nothing was assigned");
    expect(refusal).toContain("assign_teaching_work");
    expect(refusal).toContain("prep_test: 101");
    expect(refusal).toContain("section_number: 3");
    expect(refusal).toContain('"unlimited"');
  });

  it("refuses an RC section set labelled untimed in its description", () => {
    const refusal = untimedSectionSetRefusal({
      title: `PT${rcSection.prep_test}.S${rcSection.section_number} (RC)`,
      description: "No time limit. Work carefully.",
      question_qids: rcSection.question_ids,
    });
    expect(refusal).toContain(`PrepTest ${rcSection.prep_test}, Section ${rcSection.section_number}`);
  });

  it("lets timed sections and mixed sets through", () => {
    expect(untimedSectionSetRefusal({ title: "PT101.S3 (LR)", question_qids: ["PT101-S3-Q1"] })).toBeNull();
    expect(untimedSectionSetRefusal({ title: "Untimed flaw mix", question_qids: ["PT101-S3-Q1", "PT102-S2-Q4"] })).toBeNull();
    expect(untimedSectionSetRefusal({ title: "Timed drill", question_qids: ["PT101-S3-Q1"] })).toBeNull();
  });
});
