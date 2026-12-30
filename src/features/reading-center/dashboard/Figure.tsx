import { useEffect, useRef, useState } from "react";
import { chartScale, dateLabel, median } from "../lib/shelf";

export interface FigurePoint { label: string; date: string; value: number; outline?: boolean }

/**
 * A small chart you read by moving along it. The headline is the reading: it
 * shows the latest value until you point at, drag to or arrow to another one.
 */
export function Figure({ kind, points, noun, unit, format = String, fixedTop, note }: {
  kind: "line" | "bars"; points: FigurePoint[]; noun: string; unit: string; format?: (value: number) => string; fixedTop?: number; note?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(340);
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => {
    const element = box.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => { if (entry.contentRect.width) setWidth(Math.round(entry.contentRect.width)); });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  if (!points.length) return null;

  const height = 128, top = 14, bottom = height - 8, gutter = 38, last = points.length - 1;
  const at = Math.min(picked ?? last, last), point = points[at];
  const { top: most, above } = chartScale(points.map((p) => p.value), fixedTop);
  const inner = width - gutter, slot = inner / points.length;
  const x = (i: number) => slot * (i + 0.5);
  const y = (value: number) => bottom - (Math.min(value, most) / most) * (bottom - top);
  const place = (i: number) => ({ x: x(i), y: above.includes(i) ? top - 7 : y(points[i].value) });
  const inScale = points.map((_, i) => i).filter((i) => !above.includes(i));
  const segments = points.slice(1).map((_, i) => [i, i + 1]);
  const bar = Math.min(26, slot - 6);
  const usual = Math.round(median(points.filter((p) => !p.outline).map((p) => p.value)));
  const spoken = `${point.label}, ${dateLabel(point.date)}: ${format(point.value)} ${unit}`;

  return <div className="rcd-figure">
    <p className="rcd-reading"><strong>{format(point.value)}</strong>{" "}<span>{unit}</span></p>
    <p className="rcd-when">{picked === null ? `Latest ${noun}` : `${point.label} · ${dateLabel(point.date)}`}{picked === null && points.length >= 5 ? `. Usually around ${format(usual)}.` : ""}</p>
    <div ref={box} className="rcd-plot" onPointerLeave={(event) => { if (event.pointerType === "mouse") setPicked(null); }}
      onPointerMove={(event) => {
        if (event.pointerType !== "mouse") return;
        const bounds = event.currentTarget.getBoundingClientRect();
        setPicked(Math.max(0, Math.min(last, Math.floor((event.clientX - bounds.left) / slot))));
      }}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        {[0, 0.5, 1].map((t) => <g key={t}><line className="rcd-grid" x1={0} x2={inner} y1={y(most * t)} y2={y(most * t)} /><text className="rcd-tick" x={width} y={y(most * t) + 4} textAnchor="end">{format(most * t)}</text></g>)}
        {kind === "line" && inScale.length > 1 && <path className="rcd-area" d={`M${x(inScale[0])} ${bottom}${inScale.map((i) => `L${x(i)} ${y(points[i].value)}`).join("")}L${x(inScale[inScale.length - 1])} ${bottom}Z`} />}
        <line className="rcd-cursor" x1={x(at)} x2={x(at)} y1={top - 8} y2={bottom} data-on={picked !== null || undefined} />
        {kind === "line" && segments.map(([a, b]) => { const from = place(a), to = place(b); return <line key={a} className="rcd-line" data-broken={above.includes(a) || above.includes(b) || undefined} x1={from.x} y1={from.y} x2={to.x} y2={to.y} />; })}
        {points.map((p, i) => {
          const spot = place(i);
          if (kind === "bars") {
            const tall = Math.max(3, bottom - y(p.value)), r = Math.min(4, tall / 2, bar / 2), left = spot.x - bar / 2;
            return <path key={i} className="rcd-bar" data-on={i === at || undefined} data-outline={p.outline || undefined}
              d={`M${left} ${bottom}V${bottom - tall + r}q0 ${-r} ${r} ${-r}H${left + bar - r}q${r} 0 ${r} ${r}V${bottom}Z`} />;
          }
          return above.includes(i)
            ? <g key={i}><path className="rcd-above" data-on={i === at || undefined} d={`M${spot.x - 5} ${spot.y + 5}L${spot.x} ${spot.y - 3}L${spot.x + 5} ${spot.y + 5}Z`} /><text className="rcd-tick" x={spot.x + 10} y={spot.y + 6}>{format(p.value)}</text></g>
            : <circle key={i} className="rcd-dot" data-on={i === at || undefined} cx={spot.x} cy={spot.y} r={i === at ? 5.5 : 3.5} />;
        })}
      </svg>
      {last > 0 && <input type="range" min={0} max={last} step={1} value={at} aria-label={`Look through your latest ${points.length} ${noun}s`} aria-valuetext={spoken}
        style={{ width: inner }} onChange={(event) => setPicked(Number(event.target.value))} onBlur={() => setPicked(null)} />}
    </div>
    {(note || above.length > 0) && <p className="rcd-note">{note}{above.length > 0 && `${note ? " " : ""}${above.length === 1 ? "The arrow marks a session" : "Arrows mark sessions"} above this scale.`}</p>}
    <div className="sr-only"><table><caption>{`Latest ${points.length} ${noun}s, oldest to newest`}</caption><tbody>
      {points.map((p, i) => <tr key={i}><th scope="row">{p.label}, {dateLabel(p.date)}</th><td>{format(p.value)} {unit}{p.outline ? ", ended early" : ""}</td></tr>)}
    </tbody></table></div>
  </div>;
}

/** A few recorded totals under a chart. */
export function Counts({ rows }: { rows: [string, string | number][] }) {
  return <dl className="rcd-counts">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}
