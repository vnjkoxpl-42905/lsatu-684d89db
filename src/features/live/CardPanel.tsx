import * as React from "react";
import { EyeOff, Maximize2, Minimize2, X } from "lucide-react";
import { OWN, cardById, words, type Piece } from "./cards";
import type { Action, Side, State } from "./model";

interface Props { state: State; send: (e: Action) => void; side: Side; name: string; /** Nothing behind it to go back to. */ alone?: boolean }

/** A rule, an example or a list beside the question. He shows each answer when he wants it, and lights a piece by clicking it. */
export function CardPanel({ state, send, side, name, alone }: Props) {
  const id = state.card!;
  const card = cardById(id);
  const at = state.cards[id];
  const mine = side === "t";
  const wide = alone || state.wide;

  const pieces = (list: Piece[], live = true) => list.map((x, i) => {
    const body = <>{x.not && <span className="sr-only">not </span>}<span data-not={x.not}>{x.t}</span></>;
    const on = live && !!x.p && at.lit === x.p;
    const look = { className: "live-bit", "data-lit": on, "data-dim": live && !!at.lit && !on };
    return (
      <React.Fragment key={i}>
        {mine && live && x.p
          ? <button type="button" {...look} aria-pressed={on} onClick={() => send({ k: "lit", p: on ? null : x.p! })}>{body}</button>
          : <span {...look}>{body}</span>}{" "}
      </React.Fragment>
    );
  });

  return (
    <section className="live-side" aria-label={`Card: ${card?.title ?? "Card"}`} data-full={wide}>
      <header>
        <p>{id === OWN ? "Example" : card?.title}</p>
        {mine && !alone && (
          <button type="button" className="q-btn" onClick={() => send({ k: "wide", on: !state.wide })} aria-label={state.wide ? "Show the question beside the card" : "Fill the page"} title={state.wide ? "Show the question beside the card" : "Fill the page"}>
            {state.wide ? <Minimize2 size={16} aria-hidden /> : <Maximize2 size={16} aria-hidden />}
          </button>
        )}
        {mine && <button type="button" className="q-btn" onClick={() => send({ k: "card", id: null })} aria-label="Close card" title="Close card"><X size={18} aria-hidden /></button>}
      </header>
      <div className="live-card-body">
        {id === OWN ? (
          mine
            ? <textarea className="live-own" autoFocus aria-label="Type an example" placeholder={`Type an example. ${name} sees it as you type.`} value={at.text} maxLength={2000} onChange={(e) => send({ k: "own", text: e.target.value })} />
            : <p className="live-card-text live-typed">{at.text}</p>
        ) : card && card.text.length > 0 && <p className="live-card-text">{pieces(card.text)}</p>}
        {card?.ask && <p className="live-ask">{card.ask}</p>}
        {card && card.rows.length > 0 && (
          <dl className="live-rows">
            {card.rows.map((r, i) => {
              const shown = at.rows.includes(i);
              return (
                <div key={i}>
                  <dt>{pieces(r.label)}</dt>
                  <dd>
                    {shown ? <span className="live-answer">{pieces(r.answer)}</span>
                      : mine ? <span className="live-answer live-private" title="Only you see this"><EyeOff size={17} aria-hidden /><span className="sr-only">Only you see this: </span><span>{pieces(r.answer, false)}</span></span>
                        : <span className="live-unseen">Not shown yet</span>}
                    {mine && (
                      <button type="button" className="q-pill" aria-label={`${shown ? "Hide" : "Show"} answer: ${words(r.label)}`} onClick={() => send({ k: "row", i, on: !shown })}>
                        {shown ? "Hide" : "Show answer"}
                      </button>
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        )}
        <label className="live-reply">
          <span>{mine ? `${name}’s answer` : <>Your answer<small>Joshua sees it as you type.</small></>}</span>
          {mine ? <output>{at.reply || <em>Nothing written yet</em>}</output>
            : <textarea rows={3} maxLength={2000} value={at.reply} onChange={(e) => send({ k: "reply", text: e.target.value })} />}
        </label>
      </div>
    </section>
  );
}
