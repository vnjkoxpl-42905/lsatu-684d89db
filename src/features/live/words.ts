import { choiceSection, type HighlightSection } from "@/lib/highlightUtils";
import { sentenceEnds } from "@/lib/trainingSittings";
import type { Anchor } from "./marks";

/** Where the words of a question are on the screen. Offsets are into the text the question was written from, the ones highlights use. */
export interface Block { sec: HighlightSection; el: HTMLElement }

export function blocks(root: Element): Block[] {
  const out: Block[] = [];
  const stim = root.querySelector<HTMLElement>(".q-stim,.rc-passage-text"), stem = root.querySelector<HTMLElement>(".q-stem");
  if (stim) out.push({ sec: "stimulus", el: stim });
  if (stem) out.push({ sec: "stem", el: stem });
  root.querySelectorAll<HTMLElement>(".q-row").forEach((row) => {
    const el = row.querySelector<HTMLElement>(".q-text"), letter = row.querySelector(".q-letter")?.textContent?.trim();
    if (el && letter) out.push({ sec: choiceSection(letter), el });
  });
  return out;
}
export const blockOf = (root: Element, sec: HighlightSection) => blocks(root).find((b) => b.sec === sec)?.el;
export const emOf = (el: Element) => parseFloat(getComputedStyle(el).fontSize);

interface Part { el: HTMLElement; start: number; size: number }
/** Each paragraph, and the character of the text it starts at. */
function parts(el: HTMLElement): Part[] {
  const said = Array.from(el.querySelectorAll<HTMLElement>("[data-para-start]"));
  if (said.length) return said.map((p) => ({ el: p, start: Number(p.dataset.paraStart), size: p.textContent!.length }));
  // Reading Comprehension counts the words as they are printed, so its paragraphs follow one another.
  const out: Part[] = [];
  let seen = 0;
  for (const n of texts(el)) {
    const p = n.parentElement!.closest<HTMLElement>("p,li"), last = out[out.length - 1];
    if (p && el.contains(p)) { if (last?.el === p) last.size = seen + n.length - last.start; else out.push({ el: p, start: seen, size: n.length }); }
    seen += n.length;
  }
  return out;
}
function* texts(el: Element) {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) yield walk.currentNode as Text;
}
export function textOf(el: HTMLElement) {
  let out = "";
  for (const p of parts(el)) out = out.padEnd(p.start, " ") + p.el.textContent;
  return out;
}

const partAt = (el: HTMLElement, off: number) => { const all = parts(el); return [...all].reverse().find((p) => p.start <= off) ?? all[0]; };

/** The box of one character, or of the next one that takes up room. */
export function charBox(el: HTMLElement, off: number): DOMRect | null {
  const part = partAt(el, off);
  if (!part) return null;
  const want = Math.max(0, Math.min(off - part.start, part.size - 1));
  let seen = 0, last: DOMRect | null = null;
  for (const n of texts(part.el)) {
    for (let i = Math.max(0, want - seen); i < n.length; i++) {
      const r = document.createRange();
      r.setStart(n, i); r.setEnd(n, i + 1);
      const box = r.getClientRects()[0];
      if (box?.width) return box;
    }
    if (n.length) { const r = document.createRange(); r.selectNodeContents(n); const rows = r.getClientRects(); last = rows[rows.length - 1] ?? last; }
    seen += n.length;
  }
  return last;
}

/** One box for each line the characters from `start` to `end` sit on. */
export function lineBoxes(el: HTMLElement, start: number, end: number): DOMRect[] {
  const rows: DOMRect[] = [];
  for (const part of parts(el)) {
    let seen = part.start;
    for (const n of texts(part.el)) {
      const a = Math.max(0, start - seen), b = Math.min(n.length, end - seen);
      seen += n.length;
      if (b <= a) continue;
      const r = document.createRange();
      r.setStart(n, a); r.setEnd(n, b);
      for (const box of r.getClientRects()) {
        if (box.width < 1) continue;
        const p = rows[rows.length - 1];
        if (p && Math.abs(p.top - box.top) < 3) { const x = Math.min(p.left, box.left); rows[rows.length - 1] = new DOMRect(x, p.top, Math.max(p.right, box.right) - x, p.height); } else rows.push(box);
      }
    }
  }
  return rows;
}

/** Safari and Chrome answer one of these, Firefox the other. */
function caretAt(x: number, y: number): { node: Node; off: number } | null {
  const d = document as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null };
  const r = d.caretRangeFromPoint?.(x, y);
  if (r) return { node: r.startContainer, off: r.startOffset };
  const p = d.caretPositionFromPoint?.(x, y);
  return p ? { node: p.offsetNode, off: p.offset } : null;
}
function anchorHit(all: Block[], x: number, y: number): Anchor | null {
  const c = caretAt(x, y);
  const block = c && all.find((b) => b.el.contains(c.node));
  const part = block && parts(block.el).find((p) => p.el.contains(c.node));
  if (!part) return null;
  const r = document.createRange();
  r.setStart(part.el, 0); r.setEnd(c!.node, c!.off);
  return { sec: block!.sec, off: part.start + r.toString().length };
}
/** The character nearest a point on the screen. */
export function anchorAt(root: Element, x: number, y: number): Anchor | null {
  const all = blocks(root);
  const hit = anchorHit(all, x, y);
  if (hit) return hit;
  const near = all.map((b) => {
    const r = b.el.getBoundingClientRect();
    return { b, r, far: Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom)) };
  }).sort((p, q) => p.far - q.far)[0];
  if (!near) return null;
  const { r } = near;
  return anchorHit([near.b], Math.max(r.left + 3, Math.min(r.right - 3, x)), Math.max(r.top + 3, Math.min(r.bottom - 3, y)))
    ?? { sec: near.b.sec, off: y > r.bottom ? Math.max(0, textOf(near.b.el).length - 1) : 0 };
}

/** The sentence a character is in, without the space before it. */
export function sentenceAt(text: string, off: number): [number, number] {
  let a = 0;
  for (const end of sentenceEnds(text)) {
    while (/\s/.test(text[a] ?? "")) a++;
    if (off < end) return [a, end];
    a = end;
  }
  const last = sentenceEnds(text.trimEnd());
  return [last[last.length - 2] ?? 0, text.length];
}
/** The same, on the page. A sentence ends with its paragraph. */
export function sentenceIn(el: HTMLElement, off: number): [number, number] {
  const p = partAt(el, off);
  if (!p) return [0, 0];
  const [a, b] = sentenceAt(p.el.textContent!, off - p.start);
  return [p.start + a, p.start + b];
}
