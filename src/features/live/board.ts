/** One thing on the whiteboard, as the whiteboard library stores it. Every change gives it a higher version. */
export interface El { id: string; type: string; version: number; versionNonce: number; x: number; y: number; isDeleted?: boolean; index?: string | null; [more: string]: unknown }
/** A part of the board, in the board's own units. */
export interface Rect { x: number; y: number; w: number; h: number }

/** What both laptops and the database accept. Pictures and embedded pages are left out. */
const TYPES = new Set(["rectangle", "diamond", "ellipse", "arrow", "line", "freedraw", "text", "frame"]);
/** The database takes 100,000, and writes the same thing with more spaces. */
const SAVE = 60_000;
/** Shown while it is being drawn, ten times a second, so it is kept small. */
const SHOW = 16_000;

export const keyOf = (e: El) => `${e.version}:${e.versionNonce}`;

/** Two changes to the same thing: both laptops and the saved board have to pick the same one. */
export const beats = (a: El, b: El | undefined) => !b || a.version > b.version || (a.version === b.version && a.versionNonce < b.versionNonce);

export function merge(els: Record<string, El>, next: El[]): Record<string, El> {
  const changes = new Map<string, El>();
  for (const e of next) {
    const previous = changes.get(e.id) ?? (Object.prototype.hasOwnProperty.call(els, e.id) ? els[e.id] : undefined);
    if (beats(e, previous)) changes.set(e.id, e);
  }
  return changes.size ? { ...els, ...Object.fromEntries(changes) } : els;
}

/** What is on the board now, back to front. */
export const drawn = (els: Record<string, El>) =>
  Object.values(els).filter((e) => !e.isDeleted).sort((a, b) => ((a.index ?? "") < (b.index ?? "") ? -1 : (a.index ?? "") > (b.index ?? "") ? 1 : a.id < b.id ? -1 : 1));

const encoder = new TextEncoder();
const bytes = (v: unknown) => encoder.encode(JSON.stringify(v)).length;
const round = (v: unknown, k: number): unknown =>
  typeof v === "number" ? Math.round(v * k) / k
    : Array.isArray(v) ? v.map((x) => round(x, k))
      : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([key, x]) => [key, round(x, key === "points" || key === "pressures" ? 100 : k)])) : v;

/** Take the same points as repeated halving without reading the whole stroke on every preview. */
function sample(values: unknown[], stride: number) {
  const kept = [];
  for (let i = 0; i < values.length - 1; i += stride) kept.push(values[i]);
  if (values.length) kept.push(values[values.length - 1]);
  return kept;
}

function tidy(e: El, max: number): El {
  // Even the smallest [0,0] pair needs six bytes with its comma. The saved
  // stroke keeps full detail if it fits. Only the moving preview is coarser.
  const limit = max === SAVE ? SAVE / 6 : 512;
  let source = e;
  if (Array.isArray(e.points) && e.points.length > limit) {
    const stride = 2 ** Math.ceil(Math.log2(e.points.length / limit));
    source = { ...e, points: sample(e.points, stride), ...(Array.isArray(e.pressures) ? { pressures: sample(e.pressures, stride) } : {}) };
  }
  let out: El = { ...(round(source, 10_000) as El), link: null };
  while (bytes(out) > max && Array.isArray(out.points) && out.points.length > 40) {
    const keep = (_: unknown, i: number, all: unknown[]) => i % 2 === 0 || i === all.length - 1;
    out = { ...out, points: out.points.filter(keep), ...(Array.isArray(out.pressures) ? { pressures: out.pressures.filter(keep) } : {}) };
  }
  return out;
}

export const canShare = (e: El) => TYPES.has(e.type);

/** What to save, in parts the database accepts. */
export function parcels(list: El[]): El[][] {
  const out: El[][] = [];
  let size = Infinity;
  for (const e of list.filter(canShare)) {
    const copy = tidy(e, SAVE), n = bytes(copy);
    if (size + n > SAVE) { out.push([]); size = 0; }
    out[out.length - 1].push(copy);
    size += n;
  }
  return out;
}

/** What to show before it is saved. Whatever does not fit arrives once it is finished. */
export function glimpse(list: El[]): El[] {
  let room = SHOW;
  const preview = [];
  for (const e of list) {
    if (!canShare(e)) continue;
    const copy = tidy(e, SHOW / 2);
    room -= bytes(copy);
    if (room <= 0) break;
    preview.push(copy);
  }
  return preview;
}

/** The position that shows all of `r` on a screen `w` by `h`, in the middle. */
export function fit(r: Rect, w: number, h: number) {
  const zoom = Math.min(30, Math.max(0.1, Math.min(w / r.w, h / r.h)));
  return { zoom, scrollX: w / zoom / 2 - (r.x + r.w / 2), scrollY: h / zoom / 2 - (r.y + r.h / 2) };
}

/**
 * The templates hand back a whole new list. Anything left out of it has to be marked as erased,
 * and anything changed needs a higher version, or the other laptop would never hear of it.
 */
export function replaced(before: readonly El[], after: El[]): El[] {
  const next = new Map(after.map((e) => [e.id, e]));
  const nonce = () => Math.floor(Math.random() * 2 ** 31);
  const kept = before.map((e) => {
    const n = next.get(e.id);
    next.delete(e.id);
    if (n === e || (!n && e.isDeleted)) return e;
    return { ...(n ?? e), isDeleted: !n, version: e.version + 1, versionNonce: nonce() };
  });
  return [...kept, ...next.values()];
}
