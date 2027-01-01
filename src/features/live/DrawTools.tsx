import * as React from "react";
import { ArrowUpRight, Focus, MousePointer2, PenLine, Presentation, Type, type LucideIcon } from "lucide-react";
import type { DrawTool, Tool } from "./Ink";
import type { Spot } from "./marks";
import type { Action, Side } from "./model";

const TOOLS: { tool: DrawTool; label: string; icon: LucideIcon; his?: boolean }[] = [
  { tool: "pen", label: "Pen", icon: PenLine },
  { tool: "arrow", label: "Arrow", icon: ArrowUpRight, his: true },
  { tool: "text", label: "Write on the page", icon: Type },
  { tool: "point", label: "Point", icon: MousePointer2 },
  { tool: "light", label: "Light up a sentence or choice", icon: Focus, his: true },
];

interface Props { side: Side; tool: Tool; setTool: (t: Tool) => void; lit: Spot[]; send: (e: Action) => void; /** The other laptop can be shown where he points. */ points: boolean; disabled: boolean; /** His whiteboard button. */ board?: { on: boolean; toggle: () => void } }

/** The pen and its neighbours, beside the reading tools the page already has. */
export function DrawTools({ side, tool, setTool, lit, send, points, disabled, board }: Props) {
  const now = React.useRef({ setTool, send });
  now.current = { setTool, send };
  React.useEffect(() => {
    if (disabled) return;
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || (e.target as HTMLElement).closest?.("input,textarea,[contenteditable],[role=dialog],[role=alertdialog]")) return;
      const k = e.key.toLowerCase();
      if (k === "escape") return now.current.setTool("none");
      if (!(e.ctrlKey || e.metaKey) || (k !== "z" && k !== "y")) return;
      e.preventDefault();
      now.current.send({ k: "ink", op: k === "y" || e.shiftKey ? "redo" : "undo" });
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [disabled]);

  return (
    <span className="live-draw">
      <span className="q-rule" aria-hidden />
      {TOOLS.filter((t) => (side === "t" || !t.his) && (t.tool !== "point" || points)).map(({ tool: t, label, icon: Icon }) => {
        // A light stays on while he marks inside it. Its button is how it goes off.
        const on = tool === t || (t === "light" && lit.length > 0);
        return (
          <button
            key={t} type="button" className="q-btn" aria-label={label} title={label} aria-pressed={on} disabled={disabled}
            onClick={() => { if (on && lit.length && t === "light") send({ k: "ink", op: "light", list: [] }); setTool(on ? "none" : t); }}
          ><Icon size={18} strokeWidth={1.8} aria-hidden /></button>
        );
      })}
      {board && <button type="button" className="q-btn" aria-label="Whiteboard" title="Whiteboard" aria-pressed={board.on} onClick={board.toggle}><Presentation size={18} strokeWidth={1.8} aria-hidden /></button>}
      <span className="q-rule" aria-hidden />
    </span>
  );
}
