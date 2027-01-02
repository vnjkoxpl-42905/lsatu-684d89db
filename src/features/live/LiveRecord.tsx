import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { createPortal } from "react-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/contexts/ThemeContext";
import { ChevronDown } from "lucide-react";
import { Link } from "react-router-dom";
import { useQuestionBank } from "@/contexts/QuestionBankContext";
import { drawn } from "./board";
import { cardById } from "./cards";
import { isOwnCard } from "./cardIdentity";
import { liveTransport } from "./api";
import { recapDraft } from "./recap";
import { LiveQuestion } from "./LiveQuestion";
import { clock, type Action, type Item, type State } from "./model";
import { Verdict, nameOf } from "./parts";
import { useAsked } from "./useAsked";
import "./live.css";
import "./record.css";

const RecapComposer = React.lazy(() => import("@/components/teacher/RecapComposer"));

const nothing = () => {};
/** The columns there is something to put in. */
interface Cols { again: boolean; out: boolean }

type SaveNote = (qid: string, text: string) => Promise<void>;

function Row({ item, cols, name, save, edit, open, toggle }: { item: Item; cols: Cols; name: string; save?: SaveNote; edit: boolean; open: boolean; toggle: () => void }) {
  const { theme } = useTheme();
  const [editing, setEditing] = React.useState(edit || !item.note);
  const [draft, setDraft] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<"saving" | "saved" | "error">();
  const request = React.useRef(Promise.resolve());
  const version = React.useRef(0);
  function commit() {
    if (!save || draft === null || (draft === item.note && status !== "error")) return;
    const id = ++version.current;
    setStatus("saving");
    request.current = request.current.then(() => save(item.qid, draft)).then(() => {
      if (version.current !== id) return;
      setStatus("saved");
      setDraft((text) => text === draft ? null : text);
    }, () => { if (version.current === id) setStatus("error"); });
  }
  const { qid } = item, { asked: q } = useAsked(qid), a = item.tries[0], z = item.tries[item.tries.length - 1], title = nameOf(qid);
  const cell = (t?: typeof a) => (t ? (q ? <Verdict pick={t.pick} right={t.pick === q.answer} /> : t.pick) : <span className="live-soft">Not answered</span>);
  return (
    <>
      <tr>
        <td><b>{title}</b>{!open && status === "error" && <small role="alert">Note not saved. Open the marked page to retry.</small>}<small>{q?.type}{item.log.length > 1 && ` · changed ${item.log.join(" to ")}`}{a?.said && " · said aloud"}</small></td>
        <td>{cell(a)}</td>{cols.again && <td>{item.tries.length > 1 ? cell(z) : ""}</td>}<td>{a ? clock(a.ms) : ""}</td>{cols.out && <td>{[...item.out].sort().join(", ")}</td>}
        <td><button type="button" className="live-more" aria-expanded={open} onClick={toggle} aria-label={`Marked page: ${title}`}>Marked page<ChevronDown size={15} aria-hidden /></button></td>
      </tr>
      {open && (
        <tr><td colSpan={4 + +cols.again + +cols.out} className="live-marked">
          {q && <div className="live-shot"><div className={theme === "dark" ? "q-screen dark" : "q-screen"} data-subject={q.rc ? "rc" : "lr"}><div className="q-stage"><LiveQuestion asked={q} item={{ ...item, pick: z?.pick ?? item.pick, shown: true, why: false, hidden: false, lit: [], veil: false }} side="t" name={name} send={nothing} tool="none" size={1} search="" locked notes={null} /></div></div></div>}
          {save && editing ? (
            <div className="live-note">
              <label>Private note<textarea value={draft ?? item.note} maxLength={4000} placeholder="Only you see this" onBlur={commit} onChange={(e) => { setDraft(e.target.value); setStatus(undefined); }} /></label>
              {status === "error" ? <p role="alert">Note not saved. <button type="button" className="live-more" onClick={commit}>Try again</button></p>
                : <small role="status">{status === "saving" ? "Saving…" : status === "saved" && draft === null ? "Saved privately." : ""}</small>}
            </div>
          ) : item.note && <div className="live-note">Private note<span>{item.note}</span>{save && <button type="button" className="live-more" onClick={() => setEditing(true)}>Edit private note</button>}</div>}
        </td></tr>
      )}
    </>
  );
}

/** What happened in one live session, read back from its saved list. */
interface RecordProps {
  state: State;
  name: string;
  sessionId: string;
  studentId: string;
  send?: (e: Action) => void;
  drain?: () => Promise<void>;
  board?: string;
}

export function LiveRecord({ state: s, name, send, drain, board, studentId, sessionId }: RecordProps) {
  const client = useQueryClient();
  const teacherId = useAuth().user?.id;
  const { theme } = useTheme();
  const [recap, setRecap] = React.useState(false);
  const canEdit = !!teacherId && s.phase === "ended";
  const saveNote: SaveNote = async (qid, text) => {
    const body = { k: "note" as const, qid, text };
    if (send && drain) {
      send(body);
      await drain();
    } else {
      await liveTransport(sessionId).act([{ cid: crypto.randomUUID(), ago: 0, body }]);
    }
    client.setQueryData<State>(["live-record", sessionId, teacherId], (old) => old && old.items[qid]
      ? { ...old, items: { ...old.items, [qid]: { ...old.items[qid], note: text } } } : old);
  };
  const [open, setOpen] = React.useState("");
  const { isLoading } = useQuestionBank();
  if (isLoading) return <p role="status">Loading…</p>;
  const cards = Object.entries(s.cards).filter(([id]) => !id.startsWith("page:")), items = s.order.map((qid) => s.items[qid]);
  const cols = { again: items.some((i) => i.tries.length > 1), out: items.some((i) => i.out.length > 0) };
  return (
    <div className="live-record">
      {canEdit && <div className="live-record-actions">
        <button type="button" className="q-pill" onClick={() => setRecap(true)}>Start recap</button>
        {board && drawn(s.els).length > 0 && <Link className="live-more" to={board}>Open the whiteboard</Link>}
      </div>}
      {recap && teacherId && canEdit && createPortal(
        <React.Suspense fallback={<p role="status">Opening the recap…</p>}>
          <RecapComposer key={sessionId} studentId={studentId} adminUserId={teacherId} initialDraft={{ ...recapDraft(s), theme }} onClose={() => setRecap(false)} />
        </React.Suspense>, document.body,
      )}
      {s.order.length > 0 ? (
        <table>
          <thead><tr><th>Question</th><th>{cols.again ? "First answer" : "Answer"}</th>{cols.again && <th>Last answer</th>}<th>Time</th>{cols.out && <th>Crossed out</th>}<th><span className="sr-only">Details</span></th></tr></thead>
          <tbody>
            {items.map((item) => <Row key={item.qid} item={item} cols={cols} name={name} save={canEdit ? saveNote : undefined} edit={!!send} open={open === item.qid} toggle={() => setOpen(open === item.qid ? "" : item.qid)} />)}
          </tbody>
        </table>
      ) : <p>No questions were opened.</p>}
      {cards.length > 0 && (
        <section className="live-used"><h2>Cards you used</h2>
          <ul>{cards.map(([id, c]) => <li key={id}><b>{isOwnCard(id) ? c.text || "Your own example" : cardById(id)?.title ?? "Card"}</b><span>{c.reply ? `${name} wrote: ${c.reply}` : "Nothing written"}</span></li>)}</ul>
        </section>
      )}
    </div>
  );
}
