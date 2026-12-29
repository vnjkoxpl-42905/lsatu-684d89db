import { useEffect, useRef, useState, type MutableRefObject } from "react";
import type { ShelfActivity, ShelfBook } from "../lib/shelf";
import type { OpenBook } from "./bookScene";
import { drawFigures, drawPlate } from "./pageArt";

export type BookState = "loading" | "live" | "flat";
const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/**
 * The open book on the desk. Decorative to assistive technology: the same title,
 * figures and action are real text beside it. Without WebGL the panel says "flat",
 * the same two pages lie still, and the figures are shown as text as well.
 */
export function StageBook({ book, activity, order, onState, near }: {
  book: ShelfBook | null; activity: ShelfActivity; order: number; onState: (state: BookState) => void;
  /** Filled in with a way to paint a book early, for a spine the reader is about to pick. */
  near: MutableRefObject<(book: ShelfBook) => void>;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<OpenBook | null>(null);
  const [flat, setFlat] = useState(false);
  const shown = useRef<{ id: string | null; order: number } | null>(null);
  const report = useRef(onState);
  report.current = onState;

  useEffect(() => {
    const element = host.current;
    if (!element || !("WebGL2RenderingContext" in window)) { setFlat(true); report.current("flat"); return; }
    let live: OpenBook | null = null, stopped = false;
    const fonts = Promise.all(["420 100px News693", "italic 420 46px News693", "450 50px Inter693"].map((font) => document.fonts.load(font))).catch(() => []);
    void Promise.all([import("three"), import("./bookScene"), fonts]).then(([three, { createOpenBook }]) => {
      if (stopped) return;
      live = createOpenBook(three, element, reduced, () => { element.dataset.rendered = "true"; });
      shown.current = null;
      setScene(live);
      near.current = live.prepare;
      report.current("live");
    }).catch(() => { if (!stopped) { setFlat(true); report.current("flat"); } });
    return () => { stopped = true; near.current = () => {}; live?.dispose(); setScene(null); };
  }, [near]);

  useEffect(() => {
    if (!scene) return;
    const before = shown.current;
    shown.current = { id: book?.id ?? null, order };
    if (!book || before?.id === book.id) { scene.open(book, activity, 0); return; }
    // The first book arrives as a page turned over from a blank one.
    if (!before?.id) scene.open(null, activity, 0);
    scene.open(book, activity, before?.id && order < before.order ? -1 : 1);
  }, [scene, book, activity, order]);

  useEffect(() => {
    const element = host.current;
    if (!flat || !element) return;
    const spread = document.createElement("div");
    spread.className = "rcd-spread";
    spread.append(drawPlate(activity, book?.id ?? activity, !!book), drawFigures(book));
    element.replaceChildren(spread);
  }, [flat, book, activity]);

  return <div ref={host} className="rcd-scene" aria-hidden="true" />;
}
