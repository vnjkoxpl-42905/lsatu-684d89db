import { describe, expect, it } from "vitest";
import { closedLibraryTarget } from "./closedLibrary";

const student = { is_admin: false, has_analytics_access: true };
const joshua = { is_admin: true, has_analytics_access: false };

describe("where a closed Library address goes", () => {
  it.each([
    ["library", "/my-work/courses", "/teacher/library/bootcamps"],
    ["courses", "/my-work/courses", "/teacher/library/bootcamps"],
    ["activities", "/my-work/to-do?kind=Activity", "/teacher/library/activities"],
    ["lessons", "/review/strengths", "/review/strengths"],
  ] as const)("%s", (page, forStudent, forJoshua) => {
    expect(closedLibraryTarget(page, student)).toBe(forStudent);
    expect(closedLibraryTarget(page, joshua)).toBe(forJoshua);
  });

  it("never sends an account without analytics to a locked page", () => {
    expect(closedLibraryTarget("lessons", { is_admin: false, has_analytics_access: false })).toBe("/my-work");
  });
});
