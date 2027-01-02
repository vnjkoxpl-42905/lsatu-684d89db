import * as React from "react";
import { ChevronDown } from "lucide-react";
import { Link } from "react-router-dom";
import { useQuestionBank } from "@/contexts/QuestionBankContext";
import { drawn } from "./board";
import { OWN, cardById } from "./cards";
import { LiveQuestion } from "./LiveQuestion";
import { clock, type Action, type Item, type State } from "./model";
import { Verdict, nameOf } from "./parts";
import { useAsked } from "./useAsked";
import "./live.css";

const nothing = () => {};
/** The columns there is something to put in. */
interface Cols { again: boolean; out: boolean }

function Row({ item, cols, name, send, open, toggle }: { item: Item; cols: Cols; name: string; send?: (e: Action) => void; open: boolean; toggle: () => void }) {
  const { qid } = item, { asked: q } = useAsked(qid), a = item.tries[0], z = item.tries[item.tries.length - 1], title = nameOf(qid);
  const cell = (t?: typeof a) => (t ? (q ? <Verdict pick={t.pick} right={t.pick === q.answer} /> : t.pick) : <span className="live-soft">Not answered</span>);
  return (
    <>
      <tr>
        <td><b>{title}</b><small>{q?.type}{item.log.length > 1 && ` · changed ${item.log.join(" to ")}`}{a?.said && " · said aloud"}</small></td>
        <td>{cell(a)}</td>{cols.again && <td>{item.tries.length > 1 ? cell(z) : ""}</td>}<td>{a ? clock(a.ms) : ""}</td>{cols.out && <td>{[...item.out].sort().join(", ")}</td>}
        <td><button type="button" className="live-more" aria-expanded={open} onClick={toggle} aria-label={`Marked page: ${title}`}>Marked page<ChevronDown size={15} aria-hidden /></button></td>
      </tr>
      {open && (
        <tr><td colSpan={4 + +cols.again + +cols.out} className="live-marked">
          {q && <div className="live-shot"><div className="q-screen" data-subject={q.rc ? "rc" : "lr"}><div className="q-stage"><LiveQuestion asked={q} item={{ ...item, pick: z?.pick ?? item.pick, shown: true, why: false, hidden: false, lit: [], veil: false }} side="t" name={name} send={nothing} tool="none" size={1} search="" locked notes={null} /></div></div></div>}
          {send ? <label className="live-note">Your note<textarea defaultValue={item.note} maxLength={4000} placeholder="Only you see this" onBlur={(e) => { if (e.target.value !== item.note) send({ k: "note", qid, text: e.target.value }); }} /></label>
            : item.note && <p className="live-note">Your note<span>{item.note}</span></p>}
        </td></tr>
      )}
    </>
  );
}

/** What happened in one live session, read back from its saved list. */
export function LiveRecord({ state: s, name, send, board }: { state: State; name: string; send?: (e: Action) => void; /** Where the saved whiteboard opens. */ board?: string }) {
  const [open, setOpen] = React.useState("");
  const { isLoading } = useQuestionBank();
  if (isLoading) return <p role="status">Loading…</p>;
  const cards = Object.entries(s.cards), items = s.order.map((qid) => s.items[qid]);
  const cols = { again: items.some((i) => i.tries.length > 1), out: items.some((i) => i.out.length > 0) };
  return (
    <div className="live-record">
      {s.order.length > 0 ? (
        <table>
          <thead><tr><th>Question</th><th>{cols.again ? "First answer" : "Answer"}</th>{cols.again && <th>Last answer</th>}<th>Time</th>{cols.out && <th>Crossed out</th>}<th><span className="sr-only">Details</span></th></tr></thead>
          <tbody>
            {items.map((item) => <Row key={item.qid} item={item} cols={cols} name={name} send={send} open={open === item.qid} toggle={() => setOpen(open === item.qid ? "" : item.qid)} />)}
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
