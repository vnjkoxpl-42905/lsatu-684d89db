import type { ShelfActivity } from "../lib/shelf";
import { spineTitle } from "../lib/shelf";
import layout from "./shelf-art/layout.json";

/**
 * The shelves are pictures of real 3D books with blank spines (see shelf-art/README.md).
 * Each book is its own layer, so a shelf can hold any number of them, and the student's
 * own title is live text set where the foil stamping goes.
 */
type Box = [left: number, top: number, right: number, bottom: number];
interface BookLayer { crop: Box; title: Box; marked: Box }

const files = import.meta.glob<string>("./shelf-art/*.webp", { eager: true, query: "?url", import: "default" });
const picture = (name: string) => files[`./shelf-art/${name}.webp`];
const KEY: Record<ShelfActivity, "lr" | "rc" | "sr"> = { "LR Training": "lr", "RC Training": "rc", "Speed Reading": "sr" };
const [ACROSS, DOWN] = layout.size;
const pct = (value: number) => `${+value.toFixed(3)}%`;

/** The shelf with the shadows that this many books throw on it and on the wall. */
export const plankArt = (activity: ShelfActivity, books: number) => picture(`${KEY[activity]}-s${Math.min(books, 5)}`);

/** Letter widths of Cormorant Garamond Bold in ems, so a line can be sized without measuring it on screen. */
const WIDTHS: [number, string][] = [[0.26, " \u00a0.,:;'’!ijl"], [0.36, "IJfrst?()-"], [0.47, "acegkvxyz0123456789"], [0.54, "bdhnopquEFLPS"], [0.69, "BCDKRTUVXYZw…"], [0.78, "AGHNOQm&"], [0.91, "MW"]];
const SPACING = 0.02;
const lineWidth = (text: string) => [...text].reduce((n, c) => n + SPACING + (WIDTHS.find(([, letters]) => letters.includes(c))?.[0] ?? 0.6), 0);

/** Every way to break the words into this many lines, keeping the one whose longest line is shortest. */
function breakInto(words: string[], lines: number): string[] | null {
  if (words.length < lines) return null;
  if (lines === 1) return [words.join(" ")];
  let best: string[] | null = null;
  for (let i = 1; i <= words.length - lines + 1; i++) {
    const rest = breakInto(words.slice(i), lines - 1);
    if (!rest) continue;
    const tried = [words.slice(0, i).join(" "), ...rest];
    if (!best || Math.max(...tried.map(lineWidth)) < Math.max(...best.map(lineWidth))) best = tried;
  }
  return best;
}

/** Below this a title is too small to read, so it is cut shorter instead. The full title is always the button's name. */
const SMALLEST = 0.15;

/** The largest setting of a title that fits a spine `across` by `along`, in the same units as the font size. */
export function setTitle(title: string, across: number, along: number): { lines: string[]; size: number } {
  const plain = title.replace(/\s+·\s+/g, " ");
  // A short last word, such as the 4 in "Section 4", stays with the word before it.
  const tries = [44, 32, 24].map((room) => fit(spineTitle(plain, room).replace(/ (?=\S{1,2}$)/, "\u00a0"), across, along));
  return tries.find(({ size }) => size >= SMALLEST) ?? tries[2];
}

function fit(title: string, across: number, along: number): { lines: string[]; size: number } {
  const words = title.split(/ +/).filter(Boolean);
  let best = { lines: [""], size: 0 };
  [0.285, 0.235, 0.18].forEach((most, i) => {
    const lines = breakInto(words, i + 1);
    if (!lines) return;
    const size = Math.min(most, (along * 0.97) / Math.max(...lines.map(lineWidth)), across / (lines.length * 0.98));
    if (size > best.size * 1.04) best = { lines, size };
  });
  return best;
}

/** Where a book stands, how it comes forward, and how its title is set. */
export function bookArt(activity: ShelfActivity, slot: number, title: string, unfinished: boolean) {
  const key = KEY[activity], book = (layout.books[key] as unknown as BookLayer[])[slot];
  const [left, top, right, bottom] = book.crop, width = right - left, height = bottom - top;
  const box = unfinished ? book.marked : book.title;
  const { lines, size } = setTitle(title, ((box[2] - box[0]) / 100) * ACROSS, ((box[3] - box[1]) / 100) * DOWN);
  return {
    src: picture(`${key}-${unfinished ? "r" : "b"}${slot}`),
    lines,
    place: {
      left: pct(left), top: pct(top), width: pct(width), height: pct(height),
      // Books nearer the middle hide the sides of the ones further out.
      zIndex: 5 - Math.abs(slot - 2),
      // Growing from the camera's own vanishing point is what coming forward looks like.
      transformOrigin: `${pct(((layout.vanish[0] - left) / width) * 100)} ${pct(((layout.vanish[1] - top) / height) * 100)}`,
    },
    lettering: {
      left: pct(((box[0] - left) / width) * 100), top: pct(((box[1] - top) / height) * 100),
      width: pct(((box[2] - box[0]) / width) * 100), height: pct(((box[3] - box[1]) / height) * 100),
      fontSize: `${+((size / ACROSS) * 100).toFixed(3)}cqw`,
    },
  };
}
