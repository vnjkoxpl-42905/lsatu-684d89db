import * as React from "react";
import { CaptureUpdateAction, Excalidraw, reconcileElements } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import { Maximize2, Minimize2, PanelRight, SlidersHorizontal, X } from "lucide-react";
import { useTheme } from "@/contexts/ThemeContext";
import { TemplatePalette, type ExcalidrawTemplateApi } from "@/components/whiteboard/TemplatePalette";
import { beats, canShare, drawn, fit, glimpse, keyOf, parcels, replaced, type El, type Rect } from "./board";
import type { Action, Side } from "./model";
import { STALE_MS, type BoardFlash, type Wire } from "./wire";

interface Look { width: number; height: number; scrollX: number; scrollY: number; zoom: { value: number }; cursorButton: string; newElement: unknown; multiElement: unknown; editingTextElement: unknown }
interface Api {
  getSceneElements(): El[]; getSceneElementsIncludingDeleted(): El[]; getAppState(): Look;
  updateScene(d: object): void; scrollToContent(target?: unknown, how?: object): void;
}
interface Props {
  els: Record<string, El>; side: Side; send: (e: Action) => void; wire: Wire<BoardFlash>; wide: boolean;
  /** No question is open, so there is nothing to show beside it. */
  alone: boolean;
  /** The other person, as their pointer is labelled here. */
  peer: string;
  onFlushReady?: (flush: (() => void) | null) => void;
}

const COLOR = { t: "#1c6dd0", s: "#191c1e" };
/** The library picks a pointer's colour from its id: blue for him, amber for her. */
const POINTER = { t: "_", s: "N" };
const UI = { canvasActions: { loadScene: false, saveToActiveFile: false, export: false, toggleTheme: false, changeViewBackgroundColor: false, clearCanvas: false, saveAsImage: false }, tools: { image: false } } as const;
/** A long stroke is a lot to copy, so not on every movement of the pen. */
const SHOW_MS = 100;
const SETTLE_MS = 120;
const TYPING_MS = 600;
/** Longer than it takes to catch up on a missed message, so a finished drawing never blinks out. */
const LOST_MS = 12_000;

/** The whiteboard, with both people on it. Each finished drawing is saved; the rest is only shown. */
function Whiteboard({ els, side, send, wire, wide, alone, peer, onFlushReady }: Props) {
  const api = React.useRef<Api | null>(null);
  const [ready, setReady] = React.useState(false);
  const [templates, setTemplates] = React.useState(false);
  const [penOptions, setPenOptions] = React.useState(false);
  const dark = useTheme().theme === "dark";
  const now = React.useRef({ els, send, wire });
  now.current = { els, send, wire };
  /** The copy of each thing the other laptop has already, or sent us. */
  const known = React.useRef(new Map(Object.values(els).map((e) => [e.id, keyOf(e)])));
  /** Shown here but not saved by the other laptop yet, and when we last heard of it. */
  const unsaved = React.useRef(new Map<string, number>());
  const scene = React.useRef<readonly El[]>([]);
  const open = React.useRef(true);
  const timer = React.useRef<ReturnType<typeof setTimeout>>();
  const show = React.useRef<ReturnType<typeof setTimeout>>();
  const view = React.useRef<{ told: string; want: Rect | null; size: string }>({ told: "", want: null, size: "" });

  const put = React.useCallback((elements: unknown) => api.current!.updateScene({ elements, captureUpdate: CaptureUpdateAction.NEVER }), []);

  /** Take in what the other laptop drew. */
  const take = React.useCallback((list: El[], saved: boolean) => {
    const a = api.current!, here = a.getSceneElementsIncludingDeleted(), mine = new Map(here.map((e) => [e.id, e]));
    const fresh = list.filter((e) => {
      const m = mine.get(e.id);
      if (!m) return !e.isDeleted;
      // What was shown early may have been a lighter copy of this same one.
      return keyOf(m) === keyOf(e) ? saved && unsaved.current.has(e.id) : beats(e, m);
    });
    for (const e of list) {
      const m = mine.get(e.id);
      if (!saved) { if (fresh.includes(e) || unsaved.current.has(e.id)) unsaved.current.set(e.id, Date.now()); }
      else if (!m || !beats(m, e)) unsaved.current.delete(e.id);
    }
    if (!fresh.length) return;
    fresh.forEach((e) => known.current.set(e.id, keyOf(e)));
    put(reconcileElements(here as never, fresh.map((e) => ({ ...e })) as never, a.getAppState() as never));
  }, [put]);

  const changed = () => scene.current.filter((e) => canShare(e) && known.current.get(e.id) !== keyOf(e));

  const save = React.useCallback(() => {
    clearTimeout(timer.current);
    clearTimeout(show.current);
    show.current = undefined;
    const all = changed(), L = now.current;
    const mine = all.filter((e) => beats(e, L.els[e.id]));
    mine.forEach((e) => known.current.set(e.id, keyOf(e)));
    parcels(mine).forEach((part) => L.send({ k: "els", els: part }));
    L.wire.drop("els");
    // Changed on both laptops at once, and theirs was the newer.
    const theirs = all.filter((e) => !mine.includes(e)).map((e) => L.els[e.id]);
    if (theirs.length && open.current) take(theirs, true);
  }, [take]);

  React.useEffect(() => {
    onFlushReady?.(save);
    return () => onFlushReady?.(null);
  }, [onFlushReady, save]);

  const look = React.useCallback(() => {
    const a = api.current, r = view.current.want;
    if (!a || !r) return;
    const s = a.getAppState(), to = fit(r, s.width, s.height);
    view.current.size = `${s.width},${s.height}`;
    a.updateScene({ appState: { zoom: { value: to.zoom }, scrollX: to.scrollX, scrollY: to.scrollY }, captureUpdate: CaptureUpdateAction.NEVER });
  }, []);

  const onChange = React.useCallback((list: readonly unknown[], state: unknown) => {
    const s = state as Look, L = now.current;
    scene.current = list as readonly El[];
    setReady(true);
    if (side === "t") {
      const r = { x: -s.scrollX, y: -s.scrollY, w: s.width / s.zoom.value, h: s.height / s.zoom.value }, told = JSON.stringify(r);
      if (told !== view.current.told) { view.current.told = told; L.wire.tell({ view: r }); }
    } else if (view.current.want && view.current.size !== `${s.width},${s.height}`) look();
    if (!changed().length) return;
    clearTimeout(timer.current);
    show.current ??= setTimeout(() => { show.current = undefined; L.wire.tell({ els: glimpse(changed()) }); }, SHOW_MS);
    // Still being drawn or moved. Letting go brings us back here.
    if (s.cursorButton === "down" || s.newElement || s.multiElement) return;
    timer.current = setTimeout(save, s.editingTextElement ? TYPING_MS : SETTLE_MS);
  }, [side, save, look]);

  // Closing the board in the middle of something still keeps it.
  React.useEffect(() => { const w = wire; open.current = true; return () => { open.current = false; save(); w.tell({ at: null, view: null }); }; }, [save, wire]);

  React.useEffect(() => { if (ready) take(Object.values(els), true); }, [els, ready, take]);

  const first = React.useRef(true);
  React.useEffect(() => {
    if (!ready || !first.current) return;
    first.current = false;
    const a = api.current!;
    if (a.getSceneElements().length && !view.current.want) a.scrollToContent(a.getSceneElements(), { fitToContent: true, animate: false });
  }, [ready]);

  React.useEffect(() => {
    if (!ready) return;
    let seen = 0;
    const point = (at: { x: number; y: number } | null) => api.current?.updateScene({
      collaborators: new Map(at ? [["peer", { id: POINTER[side === "t" ? "s" : "t"], username: peer, pointer: { ...at, tool: "pointer" } }]] : []),
      captureUpdate: CaptureUpdateAction.NEVER,
    });
    const stop = wire.listen((f) => {
      if (f.els) take(f.els, false);
      if (f.at !== undefined) { seen = f.at ? Date.now() : 0; point(f.at); }
      if (side === "t" && f.hi && view.current.told) wire.tell({ view: JSON.parse(view.current.told) });
      // Only when he moves: until then she can look around by herself.
      if (side === "s" && f.view && JSON.stringify(f.view) !== JSON.stringify(view.current.want)) { view.current.want = f.view; look(); }
    });
    if (side === "s") { wire.tell({ hi: true }); setTimeout(() => wire.drop("hi"), 200); }
    const tidy = setInterval(() => {
      const old = Date.now() - LOST_MS;
      if (seen && seen < Date.now() - STALE_MS) { seen = 0; point(null); }
      const lost = [...unsaved.current].filter(([, at]) => at < old).map(([id]) => id);
      if (!lost.length || !api.current) return;
      // It was never finished, or the connection went. The saved copy comes back; a finished one will arrive.
      lost.forEach((id) => unsaved.current.delete(id));
      put(api.current.getSceneElementsIncludingDeleted().flatMap((e) => {
        const was = now.current.els[e.id];
        if (!lost.includes(e.id) || known.current.get(e.id) !== keyOf(e)) return [e];
        if (was) known.current.set(e.id, keyOf(was));
        return was ? [{ ...was }] : [];
      }));
    }, 1000);
    return () => { stop(); clearInterval(tidy); };
  }, [ready, wire, take, look, put, side, peer]);

  const start = React.useMemo(() => ({
    elements: drawn(now.current.els).map((e) => ({ ...e })),
    appState: { currentItemStrokeColor: COLOR[side], currentItemRoughness: 0, currentItemFontFamily: 2, viewBackgroundColor: "#ffffff", activeTool: { type: "freedraw", customType: null, locked: false, lastActiveTool: null } },
  }) as never, [side]);
  const getApi = React.useCallback((): ExcalidrawTemplateApi | null => {
    const a = api.current;
    return a && {
      getSceneElements: () => a.getSceneElements(), getAppState: () => a.getAppState(),
      updateScene: ({ elements }) => a.updateScene({ elements: replaced(a.getSceneElementsIncludingDeleted(), elements as El[]), captureUpdate: CaptureUpdateAction.IMMEDIATELY }),
    };
  }, []);
  const onApi = React.useCallback((a: unknown) => { api.current = a as Api; }, []);
  const onPointer = React.useCallback(({ pointer }: { pointer: { x: number; y: number } }) => now.current.wire.tell({ at: { x: Math.round(pointer.x * 10) / 10, y: Math.round(pointer.y * 10) / 10 } }), []);

  const teacher = side === "t", full = wide || alone;
  return (
    // The board has its own keys. Left to reach the page, they would also undo marks on the question.
    <section className="live-side live-board" aria-label="Whiteboard" data-full={full} data-pen-options={penOptions} onKeyDown={(e) => e.stopPropagation()}>
      <header>
        <p>Whiteboard</p>
        {teacher && !full && (
          <button
            type="button"
            className="q-btn live-board-pen-options"
            aria-label={penOptions ? "Hide pen options" : "Show pen options"}
            aria-expanded={penOptions}
            title={penOptions ? "Hide pen options" : "Show pen options"}
            onClick={() => setPenOptions((open) => !open)}
          >
            <SlidersHorizontal size={16} aria-hidden />
          </button>
        )}
        {teacher && <>
          <button type="button" className="q-btn" aria-pressed={templates} onClick={() => setTemplates(!templates)} aria-label="Templates" title="Templates"><PanelRight size={17} aria-hidden /></button>
          {!alone && (
            <button type="button" className="q-btn" onClick={() => send({ k: "wide", on: !wide })} aria-label={wide ? "Show the question beside the board" : "Fill the page"} title={wide ? "Show the question beside the board" : "Fill the page"}>
              {wide ? <Minimize2 size={16} aria-hidden /> : <Maximize2 size={16} aria-hidden />}
            </button>
          )}
          <button type="button" className="q-btn" onClick={() => send({ k: "board", on: false })} aria-label="Close whiteboard" title="Close whiteboard"><X size={18} aria-hidden /></button>
        </>}
      </header>
      <div className="live-canvas" data-ready={ready}>
        <div onPointerLeave={() => wire.tell({ at: null })}>
          <Excalidraw theme={dark ? "dark" : "light"} excalidrawAPI={onApi} initialData={start} onChange={onChange as never} onPointerUpdate={onPointer} UIOptions={UI as never} />
        </div>
        {templates && <TemplatePalette getApi={getApi} className="live-templates" />}
      </div>
    </section>
  );
}

// The clock redraws the page four times a second, and the board has no part in that.
export default React.memo(Whiteboard);
