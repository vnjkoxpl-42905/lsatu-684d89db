import { REVIEW_HUB_ROUTES, REVIEW_HUB_ALIASES } from './reviewHubRoutes';
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  RAIL_CATALOG,
  migrateLegacyRailPrefs,
  normalizeRailPrefs,
  resolveRailGroups,
} from "./railCatalog";

const app = readFileSync(resolve(process.cwd(), "src/App.tsx"), "utf8");

describe("six destination rail", () => {
  it("has exactly six top-level destinations with canonical routes", () => {
    expect(RAIL_CATALOG.map((item) => item.id)).toEqual([
      "home", "my-work", "practice", "testing", "review", "schedule",
    ]);
    for (const path of ["/classroom", "/my-work", "/practice", "/testing", "/schedule"]) {
      expect(app).toContain(`path="${path}"`);
    }
  });

  it("registers every URL-backed tab", () => {
    const tabs = readFileSync(resolve(process.cwd(), "src/lib/destinationAccess.ts"), "utf8");
    for (const path of [
      "/my-work/to-do", "/my-work/courses", "/my-work/completed", "/my-work/notes",
      "/practice/drills", "/practice/exams", "/practice/exams/all", "/practice/exams/attempts",
      "/review/to-review", "/review/strengths", "/review/history",
    ]) expect(tabs).toContain(path);
    expect(app).toContain('path="drills/saved" element={<ProtectedRoute flag="has_drill_access"><SavedSets />');
  });

  it("keeps each parent available while locking individual tabs and Admissions", () => {
    expect(app).toContain('path="admissions" element={<ProtectedRoute requireAdmin><AdmissionsPage />');
    expect(REVIEW_HUB_ROUTES.flagged.flag).toBe('has_flagged_access');
    expect(app).toContain('flag={REVIEW_HUB_ROUTES.flagged.flag}');
    expect(REVIEW_HUB_ROUTES.journal.flag).toBe('has_journal_access');
    expect(app).toContain('flag={REVIEW_HUB_ROUTES.journal.flag}');
    // Courses are assignment-only under Classroom access (student tier
    // defaults, 5b5d5b0); the retired category flag no longer gates them.
    expect(app).toContain('path="courses" element={<ProtectedRoute flag="has_classroom_access">');
  });
});

describe("versioned rail preference migration", () => {
  it("orders each new parent by the first visible old member", () => {
    const migrated = migrateLegacyRailPrefs({
      order: { classroom: ["work", "drill", "home"], study: ["activities", "notes"], review: ["history", "review"] },
      hidden: [],
    });
    expect(migrated.order.classroom?.slice(0, 5)).toEqual(["my-work", "practice", "home", "testing", "progress"]);
  });

  it("migrates visibility of drills and tests independently", () => {
    expect(migrateLegacyRailPrefs({ hidden: ["drill"] }).hidden).toEqual(["practice"]);
    expect(migrateLegacyRailPrefs({ hidden: ["drill", "testing"] }).hidden).toEqual(["practice", "testing"]);
    expect(migrateLegacyRailPrefs({ hidden: ["home"] }).hidden).not.toContain("home");
  });

  it("normalizes v2 once and always keeps Home visible", () => {
    const prefs = normalizeRailPrefs({ order: { classroom: ["progress", "home", "progress", "unknown"] }, hidden: ["home", "schedule"] });
    expect(prefs.order.classroom).toEqual(["progress", "home"]);
    expect(prefs.hidden).toEqual(["schedule"]);
    expect(resolveRailGroups(prefs)[0].items.map((item) => item.id)).not.toContain("schedule");
    expect(resolveRailGroups(prefs)[0].items.map((item) => item.id)).toContain("home");
  });

  it("drops the closed Library from a saved layout without touching the rest", () => {
    const prefs = normalizeRailPrefs({ order: { classroom: ["library", "practice", "my-work"] }, hidden: ["library", "testing"] });
    expect(prefs.order.classroom).toEqual(["practice", "my-work"]);
    expect(prefs.hidden).toEqual(["testing"]);
    expect(resolveRailGroups(prefs)[0].items.map((item) => item.id)).not.toContain("library");
  });

  it("keeps My Work visible for a layout that hid only the old Bootcamps and Activities links", () => {
    expect(migrateLegacyRailPrefs({ hidden: ["bootcamps", "activities"] }).hidden).not.toContain("my-work");
  });
});
