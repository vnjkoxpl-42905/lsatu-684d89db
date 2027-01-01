import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { EyeOff, Maximize2, Minimize2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { isOwnCard } from "./cardIdentity";
import { loadLiveCardFronts, type LiveCardFront, type LiveCardPiece } from "./studentData";
import type { Action, Side, State } from "./model";
import "./live.css";
import "./record.css";
import { pageId, SharedPage } from "./SharedPage";

interface Props { state: State; send: (e: Action) => void; side: Side; name: string; /** Nothing behind it to go back to. */ alone?: boolean }
type TeacherCard = LiveCardFront & { rows: { label: LiveCardPiece[]; answer: LiveCardPiece[] }[] };
const words = (list: LiveCardPiece[]) => list.map((x) => (x.not ? `not ${x.t}` : x.t)).join(" ");

/** Student card fronts come from the generated allowlist. Answer rows load only in the teacher's route chunk. */
export function CardPanel(props: Props) {
  const page = pageId(props.state.card ?? "");
  return page ? <SharedPage id={page} side={props.side} send={props.send} /> : <TeachingCard {...props} />;
}

function TeachingCard({ state, send, side, name, alone }: Props) {
  const id = state.card!;
  const mine = side === "t", own = isOwnCard(id), wide = alone || state.wide;
  const at = state.cards[id] ?? { rows: [], answers: {}, lit: null, reply: "", text: "" };
  const fronts = useQuery({ queryKey: ["live-card-fronts"], queryFn: loadLiveCardFronts, staleTime: Infinity });
  const front = own ? { id, set: "", title: "Your own example", ask: "", text: [], labels: [] } as LiveCardFront : fronts.data?.find((x) => x.id === id);
  const [teacher, setTeacher] = React.useState<TeacherCard | null>(null);
  React.useEffect(() => {
    let alive = true;
    setTeacher(null);
    if (mine && !own) void import("./cards").then(({ cardById }) => {
      if (alive) setTeacher(cardById(id) as TeacherCard | undefined ?? null);
    }).catch(() => {});
    return () => { alive = false; };
  }, [id, mine, own]);
  const rows = front?.labels ?? [];
  const pieces = (list: LiveCardPiece[], live = true) => list.map((x, i) => {
    const body = <>{x.not && <span className="sr-only">not </span>}<span data-not={x.not}>{x.t}</span></>;
    const on = live && !!x.p && at.lit === x.p;
    const look = { className: "live-bit", "data-lit": on, "data-dim": live && !!at.lit && !on };
    return <React.Fragment key={i}>{mine && live && x.p
      ? <button type="button" {...look} aria-pressed={on} onClick={() => send({ k: "lit", p: on ? null : x.p! })}>{body}</button>
      : <span {...look}>{body}</span>} </React.Fragment>;
  });
  return (
    <section className="live-side" aria-label={`Card: ${front?.title ?? "Card"}`} data-full={wide}>
      <header>
        <p>{own ? "Example" : front?.title ?? (fronts.isError ? "Card unavailable" : "Loading card…")}</p>
        {mine && !alone && <button type="button" className="q-btn" onClick={() => send({ k: "wide", on: !state.wide })} aria-label={state.wide ? "Show the question beside the card" : "Fill the page"} title={state.wide ? "Show the question beside the card" : "Fill the page"}>{state.wide ? <Minimize2 size={16} aria-hidden /> : <Maximize2 size={16} aria-hidden />}</button>}
        {mine && <button type="button" className="q-btn" onClick={() => send({ k: "card", id: null })} aria-label="Close card" title="Close card"><X size={18} aria-hidden /></button>}
      </header>
      <div className="live-card-body">
        {own ? mine
          ? <textarea className="live-own" autoFocus aria-label="Type an example" placeholder={`Type an example. ${name} sees it as you type.`} value={at.text} maxLength={2000} onChange={(e) => send({ k: "own", text: e.target.value })} />
          : <p className="live-card-text live-typed">{at.text}</p>
          : front && front.text.length > 0 && <p className="live-card-text">{pieces(front.text)}</p>}
        {front?.ask && <p className="live-ask">{front.ask}</p>}
        {rows.length > 0 && <dl className="live-rows">{rows.map((label, i) => {
          const shown = at.rows.includes(i), answer = at.answers[i];
          const teacherAnswer = teacher?.rows[i]?.answer;
          return <div key={i}><dt>{pieces(label)}</dt><dd>
            {shown && answer ? <span className="live-answer">{pieces(answer)}</span>
              : shown ? <span className="live-unseen">The answer isn’t available in this record.</span>
                : mine && teacherAnswer ? <span className="live-answer live-private" title="Only you see this"><EyeOff size={17} aria-hidden /><span className="sr-only">Only you see this: </span><span>{pieces(teacherAnswer, false)}</span></span>
                  : <span className="live-unseen">Not shown yet</span>}
            {mine && <button type="button" className="q-pill" aria-label={`${shown ? "Hide" : "Show"} answer: ${words(label)}`} onClick={() => send({ k: "row", i, on: !shown, ...(shown || !teacherAnswer ? {} : { answer: teacherAnswer }) })}>{shown ? "Hide" : "Show answer"}</button>}
          </dd></div>;
        })}</dl>}
        <label className="live-reply"><span>{mine ? `${name}’s answer` : <>Your answer<small>Joshua sees it as you type.</small></>}</span>
          {mine ? <output>{at.reply || <em>Nothing written yet</em>}</output> : <textarea rows={3} maxLength={2000} value={at.reply} onChange={(e) => send({ k: "reply", text: e.target.value })} />}
        </label>
      </div>
    </section>
  );
}
