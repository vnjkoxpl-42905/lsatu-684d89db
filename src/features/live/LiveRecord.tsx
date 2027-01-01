import * as React from "react";
import { ChevronDown } from "lucide-react";
import { Link } from "react-router-dom";
import { useQuestionBank } from "@/contexts/QuestionBankContext";
import { questionBank } from "@/lib/questionLoader";
import { drawn } from "./board";
import { OWN, cardById } from "./cards";
import { LiveQuestion } from "./LiveQuestion";
import { clock, type Action, type State } from "./model";
import { Verdict, titleOf } from "./parts";
import "./live.css";

const nothing = () => {};

/** What happened in one live session, read back from its saved list. */
export function LiveRecord({ state: s, name, send, board }: { state: State; name: string; send?: (e: Action) => void; /** Where the saved whiteboard opens. */ board?: string }) {
  const [open, setOpen] = React.useState("");
  const { isLoading } = useQuestionBank();
  if (isLoading) return <p role="status">Loading…</p>;
  const cards = Object.entries(s.cards);
  return (
    <div className="live-record">
      {s.order.length > 0 ? (
        <table>
          <thead><tr><th>Question</th><th>First answer</th><th>Last answer</th><th>Time</th><th>Crossed out</th><th><span className="sr-only">Details</span></th></tr></thead>
          <tbody>
            {s.order.map((qid, i) => {
              const item = s.items[qid], q = questionBank.getQuestion(qid), a = item.tries[0], z = item.tries[item.tries.length - 1];
              const cell = (t?: typeof a) => (t ? (q ? <Verdict pick={t.pick} right={t.pick === q.correctAnswer} /> : t.pick) : <span className="live-soft">None</span>);
              return (
                <React.Fragment key={qid}>
                  <tr>
                    <td><b>{q ? titleOf(q) : qid}</b><small>{q?.qtype}{item.log.length > 1 && ` · changed ${item.log.join(" to ")}`}{a?.said && " · said aloud"}</small></td>
                    <td>{cell(a)}</td><td>{item.tries.length > 1 ? cell(z) : ""}</td><td>{a ? clock(a.ms) : ""}</td><td>{[...item.out].sort().join(", ")}</td>
                    <td><button type="button" className="live-more" aria-expanded={open === qid} onClick={() => setOpen(open === qid ? "" : qid)} aria-label={`Marked page: ${q ? titleOf(q) : qid}`}>Marked page<ChevronDown size={15} aria-hidden /></button></td>
                  </tr>
                  {open === qid && (
                    <tr><td colSpan={6} className="live-marked">
                      {q && <div className="live-shot"><div className="q-screen"><div className="q-stage"><LiveQuestion question={q} number={i + 1} item={{ ...item, pick: z?.pick ?? item.pick, shown: true, why: false, hidden: false, lit: [], veil: false }} side="t" name={name} send={nothing} tool="none" size={1} search="" locked notes={null} /></div></div></div>}
                      {send ? <label className="live-note">Your note<textarea defaultValue={item.note} maxLength={4000} placeholder="Only you see this" onBlur={(e) => { if (e.target.value !== item.note) send({ k: "note", qid, text: e.target.value }); }} /></label>
                        : item.note && <p className="live-note">Your note<span>{item.note}</span></p>}
                    </td></tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      ) : <p>No questions were opened.</p>}
      {cards.length > 0 && (
        <section className="live-used"><h2>Cards you used</h2>
          <ul>{cards.map(([id, c]) => <li key={id}><b>{id === OWN ? c.text || "Your own example" : `${cardById(id)?.set}: ${cardById(id)?.title}`}</b><span>{c.reply ? `${name} wrote: ${c.reply}` : "Nothing written"}</span></li>)}</ul>
        </section>
      )}
      {board && drawn(s.els).length > 0 && <section className="live-used"><h2>Whiteboard</h2><p><Link className="q-pill" to={board}>Open the whiteboard</Link></p></section>}
    </div>
  );
}
