import { describe, expect, it } from "vitest";
import { bookArt, plankArt, setTitle } from "./shelfArt";

const activities = ["LR Training", "RC Training", "Speed Reading"] as const;

describe("books on the shelf", () => {
  it("has a picture for every book, plain and ribboned, and for a shelf holding none to five", () => {
    const seen = new Set<string>();
    for (const activity of activities) {
      for (let n = 0; n <= 5; n++) seen.add(plankArt(activity, n));
      for (let slot = 0; slot < 5; slot++) for (const unfinished of [false, true]) seen.add(bookArt(activity, slot, "PT149.S1", unfinished).src);
    }
    expect(seen.has(undefined as never)).toBe(false);
    expect(seen.size).toBe(48);
  });

  it("sets a short name on one line and a long title on more, always inside the spine", () => {
    expect(setTitle("PT149.S1", 0.6, 1.3).lines).toEqual(["PT149.S1"]);
    expect(setTitle("Bees and the Shape of Cities", 0.6, 1.28).lines).toEqual(["Bees and the", "Shape of Cities"]);
    expect(setTitle("PT140 · Section 4", 0.5, 0.7).lines).toEqual(["PT140", "Section\u00a04"]);
    // A shorter spine cuts a long title rather than shrinking it past reading.
    const long = "The Weight of Glass and Other Notes on Medieval Workshops";
    expect(setTitle(long, 0.6, 1.28).lines.join(" ")).toBe("The Weight of Glass and Other Notes on…");
    const cut = setTitle(long, 0.6, 0.78);
    expect(cut.lines.join(" ").length).toBeLessThan(38);
    expect(cut.size).toBeGreaterThanOrEqual(0.15);
    for (const title of ["A", "Supercalifragilisticexpialidocious", "PT140 Section 4", "Why Rivers Change Course"]) {
      const { lines, size } = setTitle(title, 0.5, 0.78);
      expect(size).toBeGreaterThan(0.03);
      expect(lines.length * size * 0.96).toBeLessThanOrEqual(0.5);
    }
  });

  it("stands the middle book in front, so it hides the sides of the others", () => {
    expect([0, 1, 2, 3, 4].map((slot) => bookArt("LR Training", slot, "PT149.S1", false).place.zIndex)).toEqual([3, 4, 5, 4, 3]);
  });
});
