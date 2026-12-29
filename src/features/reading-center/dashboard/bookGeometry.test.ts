import { describe, expect, it } from "vitest";
import { COLUMNS, PAGE_HEIGHT, PAGE_WIDTH, ROWS, pageSection, writePage } from "./bookGeometry";

describe("the turning page", () => {
  it("bends without stretching at every point of the turn", () => {
    for (const turn of [0, 0.2, 0.5, 0.8, 1]) {
      const section = pageSection(turn);
      const length = section.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - section[i].x, p.y - section[i].y), 0);
      expect(length).toBeCloseTo(PAGE_WIDTH, 6);
    }
  });
  it("rests on the right, passes overhead and rests mirrored on the left", () => {
    const right = pageSection(0)[COLUMNS], over = pageSection(0.5)[COLUMNS], left = pageSection(1)[COLUMNS];
    expect(right.x).toBeGreaterThan(1.3);
    expect(over.y).toBeGreaterThan(0.9);
    expect(left.x).toBeCloseTo(-right.x, 6);
    expect(left.y).toBeCloseTo(right.y, 6);
  });
  it("never passes through the desk", () => {
    for (let turn = 0; turn <= 1; turn += 0.05) for (const point of pageSection(turn)) expect(point.y).toBeGreaterThan(0);
  });
  it("writes the whole sheet from top to bottom", () => {
    const positions = new Float32Array((COLUMNS + 1) * (ROWS + 1) * 3);
    writePage(positions, 0);
    expect(positions[2]).toBeCloseTo(-PAGE_HEIGHT / 2);
    expect(positions[positions.length - 1]).toBeCloseTo(PAGE_HEIGHT / 2);
  });
});
