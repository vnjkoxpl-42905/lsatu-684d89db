/**
 * The shape of one page of the open book, as pure numbers.
 *
 * A page is a strip that bends but never stretches, so it is described by the
 * angle it makes with the desk at each point along its width. Turn 0 rests on the
 * right, turn 1 rests on the left, and every step between is the same strip.
 */
export const PAGE_WIDTH = 1.5;
export const PAGE_HEIGHT = 2.1;
export const COLUMNS = 40;
export const ROWS = 10;
const GUTTER_HEIGHT = 0.075;

const restAngle = (u: number) => 1.08 * Math.exp(-u * 7.5) - 0.13 * u;
const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp = (t: number) => Math.min(1, Math.max(0, t));

/** Cross-section of the page at one height `v` (0 top, 1 bottom): x from the gutter, y above the desk. */
export function pageSection(turn: number, v = 0.5): { x: number; y: number }[] {
  const lift = Math.sin(Math.PI * turn);
  const points = [{ x: 0, y: GUTTER_HEIGHT }];
  let x = 0, y = GUTTER_HEIGHT;
  for (let i = 0; i < COLUMNS; i++) {
    const u = (i + 0.5) / COLUMNS;
    const rest = restAngle(u);
    // The outer edge trails the turn, and the bottom corner leads the top one.
    const t = clamp(smooth(clamp(turn)) - lift * 0.34 * (u - 0.3) + lift * 0.09 * (v - 0.5) * u);
    const angle = rest + (Math.PI - 2 * rest) * t;
    x += Math.cos(angle) * (PAGE_WIDTH / COLUMNS);
    y += Math.sin(angle) * (PAGE_WIDTH / COLUMNS);
    points.push({ x, y });
  }
  return points;
}

/** Write the page's grid into a flat xyz array. Top of the page is -z. */
export function writePage(positions: Float32Array, turn: number, raise = 0): void {
  let at = 0;
  for (let row = 0; row <= ROWS; row++) {
    const v = row / ROWS;
    const section = pageSection(turn, v);
    for (const point of section) {
      positions[at++] = point.x;
      positions[at++] = point.y + raise;
      positions[at++] = (v - 0.5) * PAGE_HEIGHT;
    }
  }
}
