import * as React from "react";
import { flushSync } from "react-dom";
import type { HighlightColor, HighlightMode, HighlightSection } from "@/lib/highlightUtils";
import type { Anchor, Drawing, InkAction, Pt, Spot } from "./marks";
import type { Item, Side } from "./model";
import { STALE_MS, type Flash, type Wire } from "./wire";
import { anchorAt, blockOf, charBox, emOf, lineBoxes, sentenceIn } from "./words";

export type DrawTool = "pen" | "arrow" | "text" | "point" | "light";
export type Tool = HighlightMode | DrawTool;
const DRAW = ["pen", "arrow", "text", "point", "light"];
export const isDraw = (tool: Tool): tool is DrawTool => DRAW.includes(tool);

/** One saved action holds 8,000 characters. A longer stroke goes on as another one, undone together. */
const FULL = 700;
const round = (n: number) => Math.round(n * 100) / 100;

interface Row { x: number; y: number; w: number; h: number }
type Shape = { id: string; by: Side; em: number } & ({ rows: Row[]; color: HighlightColor } | { d: string } | { at: Pt; text: string });
interface Props {
  /** The question page underneath. */
  host: HTMLElement | null; item: Item; side: Side; tool: Tool; setTool: (t: Tool) => void; send: (e: InkAction) => void; wire?: Wire;
  /** Changes whenever the words may have moved. */
  stamp: string;
  /** Joshua is teaching, so the student's page goes to what he marks. */
  follow: boolean;
}

/** Everything drawn on top of the question. Each mark is placed by the words it was made on. */
export function Ink({ host, item, side, tool, setTool, send, wire, stamp, follow }: Props) {
  const [turn, again] = React.useReducer((n: number) => n + 1, 0);
  const [mine, setMine] = React.useState<Drawing | null>(null);
  const [flash, setFlash] = React.useState<Partial<Flash>>({});
  const [typing, setTyping] = React.useState<{ id: string; a: Anchor; p: Pt } | null>(null);
  const [away, setAway] = React.useState<{ below: boolean; to: Anchor; x: number } | null>(null);
  const mask = React.useId();
  const other: Side = side === "t" ? "s" : "t";
  const { marks, drawn, lit, veil, qid } = item;

  /* Places are read once the page has laid out, so draw again whenever the words may have moved. */
  React.useLayoutEffect(() => { again(); }, [host, marks, drawn, lit, stamp]);
  React.useEffect(() => {
    if (!host) return;
    const now = () => flushSync(again);
    host.addEventListener("scroll", now, true);
    const ro = new ResizeObserver(() => requestAnimationFrame(again));
    ro.observe(host);
    void document.fonts?.ready.then(again);
    return () => { host.removeEventListener("scroll", now, true); ro.disconnect(); };
  }, [host]);

  const frame = () => { const b = host!.getBoundingClientRect(); return { b, k: b.width / host!.offsetWidth || 1 }; };
  const local = (x: number, y: number): Pt => { const { b, k } = frame(); return [(x - b.left) / k, (y - b.top) / k]; };
  const spot = (a: Anchor) => {
    const el = host && blockOf(host, a.sec), box = el && charBox(el, a.off);
    return el && box ? { at: local(box.left, box.top), em: emOf(el), el } : null;
  };
  const rowsOf = (sec: HighlightSection, a: number, b: number): Row[] => {
    const el = host && blockOf(host, sec);
    if (!el) return [];
    const { k } = frame();
    return lineBoxes(el, a, b).map((r) => { const [x, y] = local(r.left, r.top); return { x, y, w: r.width / k, h: r.height / k }; });
  };
  const place = (d: Drawing, by: Side): Shape | null => {
    const s = spot(d.a);
    if (!s) return null;
    const near = (from: { at: Pt; em: number }, [x, y]: Pt): Pt => [from.at[0] + x * from.em, from.at[1] + y * from.em];
    const base = { id: d.id, by, em: s.em };
    if (d.kind === "text") return { ...base, at: near(s, d.p), text: d.text };
    if (d.kind === "arrow") {
      const e = spot(d.b);
      if (!e) return null;
      const p = near(s, d.p), q = near(e, d.q), turn = Math.atan2(q[1] - p[1], q[0] - p[0]), h = s.em * 0.55;
      const barb = (by: number) => `${q[0] - h * Math.cos(turn + by)},${q[1] - h * Math.sin(turn + by)}`;
      return { ...base, d: `M${p}L${q}M${barb(-0.5)}L${q}L${barb(0.5)}` };
    }
    const pts: Pt[] = [];
    for (let i = 0; i < d.pts.length; i += 2) pts.push(near(s, [d.pts[i], d.pts[i + 1]]));
    let path = `M${pts[0]}`;
    for (let i = 1; i < pts.length - 1; i++) path += `Q${pts[i]} ${(pts[i][0] + pts[i + 1][0]) / 2},${(pts[i][1] + pts[i + 1][1]) / 2}`;
    return { ...base, d: `${path}L${pts[pts.length - 1]}` };
  };

  const saved = React.useMemo<Shape[]>(() => {
    if (!host) return [];
    const show = (x: { by: Side }) => !(veil && x.by === "t");
    return [
      // The student's own highlights are in the question page, as they always are.
      ...marks.filter((m) => m.by === "t" && show(m)).map((m) => { const el = blockOf(host, m.section); return el ? { id: m.id, by: m.by, em: emOf(el), rows: rowsOf(m.section, m.start, m.end), color: m.color } : null; }),
      ...drawn.filter(show).map((d) => place(d, d.by)),
    ].filter(Boolean) as Shape[];
    // `turn` stands for the page underneath having moved.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [host, marks, drawn, veil, turn]);

  const latest = React.useRef({ lit, saved, send, wire, qid, typing });
  latest.current = { lit, saved, send, wire, qid, typing };

  /* ---- drawing ---- */
  React.useEffect(() => {
    if (!host || !isDraw(tool)) return;
    let run: { d: Drawing; g: string; x: number; y: number; on: boolean; send: Props["send"] } | null = null;
    let drew = false, last = 0;
    const grab = (e: PointerEvent) => {
      const a = anchorAt(host, e.clientX, e.clientY), s = a && spot(a);
      if (!s) return null;
      const [x, y] = local(e.clientX, e.clientY);
      return { a: a!, p: [round((x - s.at[0]) / s.em), round((y - s.at[1]) / s.em)] as Pt };
    };
    const outside = (e: Event) => !!(e.target as HTMLElement).closest?.(".q-more");
    const begin = (e: PointerEvent, g?: string) => {
      const from = grab(e);
      if (!from) return;
      const id = crypto.randomUUID();
      run = {
        d: tool === "pen" ? { id, kind: "pen", a: from.a, pts: [...from.p] } : { id, kind: "arrow", a: from.a, p: from.p, b: from.a, q: from.p },
        g: g ?? id, x: e.clientX, y: e.clientY, on: !!g, send: latest.current.send,
      };
    };
    const keep = () => { const L = latest.current; L.wire?.drop("stroke"); run!.send({ k: "ink", op: "draw", g: run!.g, d: run!.d }); };
    const down = (e: PointerEvent) => {
      if (e.button || !e.isPrimary || outside(e)) return;
      drew = false;
      if (tool === "point") return;
      const L = latest.current;
      window.getSelection()?.removeAllRanges();
      if (tool === "text") {
        // A click elsewhere finishes what is being written.
        if (L.typing) return (document.activeElement as HTMLElement | null)?.blur();
        const from = grab(e);
        // On the page and focused before the next key, so the first letter is never lost.
        if (from) flushSync(() => setTyping({ id: crypto.randomUUID(), a: from.a, p: from.p }));
      } else if (tool === "light") {
        const a = anchorAt(host, e.clientX, e.clientY);
        if (!a) return;
        const letter = (e.target as HTMLElement).closest?.(".q-row")?.querySelector(".q-letter")?.textContent?.trim();
        const sec: HighlightSection = letter ? `choice:${letter}` : a.sec;
        const [start, end] = sec === "stimulus" ? sentenceIn(blockOf(host, sec)!, a.off) : [0, 1e6];
        const is = (s: Spot) => s.sec === sec && s.start === start;
        const beside = L.lit.filter((s) => (s.sec === "stimulus") === (sec === "stimulus"));
        L.send({ k: "ink", op: "light", list: L.lit.some(is) ? L.lit.filter((s) => !is(s)) : e.shiftKey || sec !== "stimulus" ? [...beside, { sec, start, end }] : [{ sec, start, end }] });
      } else begin(e);
    };
    const move = (e: PointerEvent) => {
      const L = latest.current;
      if (tool === "point") {
        if (e.timeStamp - last < 60) return;
        last = e.timeStamp;
        const to = grab(e);
        if (to) L.wire?.tell({ qid: L.qid, dot: { a: to.a, p: to.p } });
        return;
      }
      if (!run) return;
      if (!run.on) {
        // A still click is not a stroke: it picks or flags as it would with no pen.
        if (Math.hypot(e.clientX - run.x, e.clientY - run.y) < 4) return;
        run.on = true;
        host.setPointerCapture(e.pointerId);
      }
      if (run.d.kind === "pen") {
        // Measured from its first word each time, in case the page moved under the pen.
        const s = spot(run.d.a);
        if (!s) return;
        const [x, y] = local(e.clientX, e.clientY), px = round((x - s.at[0]) / s.em), py = round((y - s.at[1]) / s.em), { pts } = run.d;
        if (Math.hypot(px - pts[pts.length - 2], py - pts[pts.length - 1]) < 0.09) return;
        run.d = { ...run.d, pts: [...pts, px, py] };
        if (run.d.pts.length >= FULL) { keep(); begin(e, run.g); return setMine(null); }
      } else if (run.d.kind === "arrow") {
        const to = grab(e);
        if (to) run.d = { ...run.d, b: to.a, q: to.p };
      }
      setMine(run.d);
      L.wire?.tell({ qid: L.qid, stroke: run.d });
    };
    const up = () => {
      if (!run) return;
      const { on, d } = run;
      if (on) {
        drew = true;
        if (d.kind !== "pen" || d.pts.length > 4) keep(); else latest.current.wire?.tell({ qid: latest.current.qid, stroke: null });
      }
      run = null;
      setMine(null);
    };
    const gone = () => { if (tool === "point") latest.current.wire?.tell({ qid: latest.current.qid, dot: null }); };
    // Nothing gets selected under the pen, and the click that ends a stroke does not also pick an answer.
    const still = (e: MouseEvent) => { if (tool !== "point" && !outside(e)) e.preventDefault(); };
    const click = (e: MouseEvent) => { if (!outside(e) && (drew || tool === "text" || tool === "light")) { e.preventDefault(); e.stopPropagation(); } drew = false; };
    host.addEventListener("pointerdown", down); host.addEventListener("pointermove", move); host.addEventListener("pointerup", up); host.addEventListener("pointercancel", up);
    host.addEventListener("pointerleave", gone); host.addEventListener("mousedown", still, true); host.addEventListener("click", click, true);
    return () => {
      up(); gone();
      host.removeEventListener("pointerdown", down); host.removeEventListener("pointermove", move); host.removeEventListener("pointerup", up); host.removeEventListener("pointercancel", up);
      host.removeEventListener("pointerleave", gone); host.removeEventListener("mousedown", still, true); host.removeEventListener("click", click, true);
    };
    // The handlers read everything else from `latest` or from the page itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [host, tool]);

  /* ---- erasing ---- */
  const sweep = React.useRef("");
  const rub = (id: string) => send({ k: "ink", op: "remove", id, g: sweep.current ||= crypto.randomUUID() });
  React.useEffect(() => {
    if (!host || tool !== "erase") return;
    let from: Pt = [0, 0];
    const down = (e: PointerEvent) => { sweep.current = crypto.randomUUID(); from = [e.clientX, e.clientY]; };
    // His highlights are drawn here, not in the page, so a click on one is found by where it landed.
    const click = (e: MouseEvent) => {
      if (Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 4) return;
      const [x, y] = local(e.clientX, e.clientY);
      const hit = latest.current.saved.find((s) => s.by === side && "rows" in s && s.rows.some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h + 4));
      if (hit) rub(hit.id);
    };
    document.addEventListener("pointerdown", down, true);
    host.addEventListener("click", click);
    return () => { document.removeEventListener("pointerdown", down, true); host.removeEventListener("click", click); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [host, tool, side]);

  /* ---- what the other person is doing right now ---- */
  const done = React.useRef(new Set<string>());
  drawn.forEach((d) => done.current.add(d.id));
  React.useEffect(() => {
    if (!wire) return;
    const timers: Partial<Record<"stroke" | "dot", ReturnType<typeof setTimeout>>> = {};
    const stop = wire.listen((f) => {
      if (f.qid !== qid) return;
      for (const key of ["stroke", "dot"] as const) {
        if (!(key in f)) continue;
        clearTimeout(timers[key]);
        timers[key] = setTimeout(() => setFlash((p) => ({ ...p, [key]: null })), STALE_MS);
      }
      setFlash((p) => ({ ...p, ...f }));
    });
    return () => { stop(); clearTimeout(timers.stroke); clearTimeout(timers.dot); };
  }, [wire, qid]);

  /* ---- bringing a mark into view ---- */
  const bring = (to: Anchor) => {
    const s = spot(to);
    let col = s?.el.parentElement;
    while (col && col !== host && !(col.scrollHeight > col.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(col).overflowY))) col = col.parentElement;
    if (s && col && col !== host) col.scrollBy({ top: (s.at[1] - host!.offsetHeight * 0.32) * frame().k, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    setAway(null);
  };
  /** The middle of the column a mark is in. */
  const middle = (el: Element) => { const r = (el.closest(".q-left,.q-right") ?? host!).getBoundingClientRect(); return local(r.left + r.width / 2, 0)[0]; };
  const unseen = (to: Anchor) => { const s = spot(to); return s && (s.at[1] < 0 || s.at[1] > host!.offsetHeight - 40) ? s : null; };
  const known = React.useRef<Set<string> | null>(null);
  React.useEffect(() => {
    const his = [...marks.filter((m) => m.by === "t").map((m) => ({ id: m.id, a: { sec: m.section, off: m.start } })), ...drawn.filter((d) => d.by === "t").map((d) => ({ id: d.id, a: d.a }))];
    const fresh = known.current ? his.filter((m) => !known.current!.has(m.id)) : [];
    known.current = new Set(his.map((m) => m.id));
    if (!host || side !== "s" || veil) return;
    const to = fresh[fresh.length - 1]?.a, s = to && unseen(to);
    if (s) { if (follow) bring(to); else setAway({ below: s.at[1] > 0, to, x: middle(s.el) }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marks, drawn]);
  React.useEffect(() => {
    const to = lit[0] && { sec: lit[0].sec, off: lit[0].start };
    if (host && to && unseen(to)) bring(to);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lit]);

  if (!host) return null;
  const shown = [...saved];
  const live = mine && place(mine, side), theirs = flash.stroke && !done.current.has(flash.stroke.id) && !(veil && other === "t") ? place(flash.stroke, other) : null;
  if (live) shown.push(live);
  if (theirs) shown.push(theirs);
  const at = flash.dot ? spot(flash.dot.a) : null;
  const dot: Pt | null = at && [at.at[0] + flash.dot!.p[0] * at.em, at.at[1] + flash.dot!.p[1] * at.em];
  const W = host.offsetWidth, H = host.offsetHeight;
  const holes = lit.flatMap((s): Row[] => {
    if (s.sec === "stimulus") return rowsOf(s.sec, s.start, s.end).map((r) => ({ x: r.x - 2, y: r.y - 4, w: r.w + 4, h: r.h + 8 }));
    const el = blockOf(host, s.sec)?.closest(".q-row,.q-head");
    if (!el) return [];
    const r = el.getBoundingClientRect(), [x, y] = local(r.left, r.top), { k } = frame();
    return [{ x: x - 4, y: y - 1, w: r.width / k + 8, h: r.height / k + 2 }];
  });
  const can = (s: Shape) => tool === "erase" && s.by === side;
  const eraser = (s: Shape) => can(s) ? {
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); rub(s.id); },
    onPointerEnter: (e: React.PointerEvent) => { if (e.buttons === 1) rub(s.id); },
  } : {};
  const typed = typing && spot(typing.a);

  return (
    <div className="live-ink">
      <svg width={W} height={H} aria-hidden>
        {holes.length > 0 && <>
          <defs><mask id={mask}><rect width={W} height={H} fill="#fff" />{holes.map((r, i) => <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} rx={7} fill="#000" />)}</mask></defs>
          <rect className="live-dim" width={W} height={H} mask={`url(#${mask})`} />
        </>}
        {shown.map((s) => "rows" in s ? (
          <g key={s.id} className="live-mark" data-by={s.by} data-mark="range">
            {s.rows.map((r, i) => (
              <React.Fragment key={i}>
                {s.color !== "underline" && <rect x={r.x} y={r.y} width={r.w} height={r.h} data-color={s.color} />}
                <line x1={r.x} x2={r.x + r.w} y1={r.y + r.h + 1} y2={r.y + r.h + 1} strokeWidth={s.color === "underline" ? 2.4 : 1.4} />
              </React.Fragment>
            ))}
          </g>
        ) : "d" in s ? (
          <g key={s.id} className="live-mark" data-by={s.by} data-mark="drawn" data-can={can(s)} {...eraser(s)}>
            <path d={s.d} strokeWidth={s.em * 0.125} />
            {can(s) && <path d={s.d} stroke="transparent" strokeWidth={16} pointerEvents="stroke" />}
          </g>
        ) : null)}
        {dot && <g className="live-dot" data-by={other} style={{ transform: `translate(${dot[0]}px,${dot[1]}px)` }}><circle r={13} /><circle r={4.5} /></g>}
      </svg>
      {shown.map((s) => "at" in s && <div key={s.id} className="live-words" data-by={s.by} data-can={can(s)} style={{ left: s.at[0], top: s.at[1], fontSize: s.em * 0.92 }} {...eraser(s)}>{s.text}</div>)}
      {typing && typed && (
        <Typing
          key={typing.id} by={side} size={typed.em * 0.92} at={[typed.at[0] + typing.p[0] * typed.em, typed.at[1] + typing.p[1] * typed.em]}
          tell={(text) => wire?.tell({ qid, stroke: text.trim() ? { id: typing.id, kind: "text", a: typing.a, p: typing.p, text } : null })}
          done={(text) => {
            setTyping(null);
            if (text.trim()) { wire?.drop("stroke"); send({ k: "ink", op: "draw", d: { id: typing.id, kind: "text", a: typing.a, p: typing.p, text: text.trim() } }); } else wire?.tell({ qid, stroke: null });
            setTool("none");
          }}
        />
      )}
      {away && <button type="button" className="live-away" data-below={away.below} style={{ left: away.x }} onClick={() => bring(away.to)}>Joshua marked {away.below ? "below" : "above"}</button>}
    </div>
  );
}

function Typing({ at, size, by, tell, done }: { at: Pt; size: number; by: Side; tell: (text: string) => void; done: (text: string) => void }) {
  const ref = React.useRef<HTMLTextAreaElement>(null), over = React.useRef(false);
  const end = (text: string) => { if (over.current) return; over.current = true; done(text); };
  React.useLayoutEffect(() => ref.current?.focus(), []);
  return (
    <textarea
      ref={ref} className="live-typing" data-by={by} rows={1} maxLength={300} aria-label="Write on the page" style={{ left: at[0], top: at[1], fontSize: size }}
      onBlur={(e) => end(e.target.value)} onInput={(e) => tell(e.currentTarget.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); end(e.currentTarget.value); }
        if (e.key === "Escape") { e.preventDefault(); end(""); }
      }}
    />
  );
}
