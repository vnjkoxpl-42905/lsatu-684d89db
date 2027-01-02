import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { useTheme } from "@/contexts/ThemeContext";
import { useAuth } from "@/contexts/AuthContext";
import type { State } from "./model";
import { LiveQuestion } from "./LiveQuestion";
import { accountLiveHistory, liveRecord } from "./api";
import { replay } from "./sync";
import { titleOf, useStudentAsked } from "./useAsked";
import { rcIn } from "./rc";
import { accountHistoryEnabled, mergeLiveHistory, recentLiveSessions } from "./studentHistoryStore";
import { loadLiveCardFronts } from "./studentData";
import { isOwnCard } from "./cardIdentity";
import { pageId } from "./SharedPage";
import { drawn } from "./board";
import { clock } from "./model";
import "./live.css";
import "./student-history.css";
import "@excalidraw/excalidraw/index.css";

const ReadOnlyCanvas = React.lazy(() => import("@excalidraw/excalidraw").then((module) => ({ default: module.Excalidraw })));

export default function StudentLiveHistory() {
  const { theme } = useTheme();
  const { user } = useAuth();
  const serial = React.useRef(0);
  const [picked, setSelection] = React.useState<{ owner: string; id: string; nonce: number } | null>(null);
  const selection = picked?.owner === user?.id ? picked : null;
  const local = React.useMemo(() => user?.id ? recentLiveSessions(user.id) : [], [user?.id]);
  const account = useQuery({ queryKey: ["live-history-index", user?.id], queryFn: accountLiveHistory,
    enabled: accountHistoryEnabled && !!user?.id, refetchOnMount: "always", retry: false });
  const sessions = accountHistoryEnabled ? mergeLiveHistory(local, account.data) : local;
  const saved = useQuery({ queryKey: ["live-student-history", user?.id, selection?.id, selection?.nonce], enabled: !!user?.id && !!selection,
    queryFn: async () => { const rows = await liveRecord(selection!.id); return { state: replay(rows), startedAt: rows[0]?.at ?? null }; }, staleTime: 0, retry: false });
  if (!user || !sessions.length) return null;
  return <section className="live-student-history" data-theme={theme} aria-label="Live sessions">
    <h2>Live sessions</h2>
    <ul className="live-history-list">{sessions.map(({ id, joinedAt }) => <li key={id}>
      <button type="button" aria-expanded={selection?.id === id} onClick={() => setSelection(selection?.id === id ? null : { owner: user.id, id, nonce: ++serial.current })}>{joinedAt ? `Review session from ${format(new Date(joinedAt), "EEE, MMM d, yyyy, h:mm a")}` : "Review saved session"}</button>
    </li>)}</ul>
    {selection && <div className="live-history-detail">
      {saved.isPending ? <p role="status">Checking this session…</p>
        : saved.isError ? <p role="alert">This session could not be checked. <button type="button" onClick={() => void saved.refetch()}>Try again</button></p>
          : saved.data && <History key={selection.id} state={saved.data.state} startedAt={saved.data.startedAt} />}
    </div>}
  </section>;
}

function questionTitle(qid: string) {
  const rc = rcIn(qid);
  if (rc) return titleOf(rc);
  const match = /^PT(\d+)-S(\d+)-Q(\d+)$/.exec(qid);
  return match ? titleOf({ pt: Number(match[1]), section: Number(match[2]), qnum: Number(match[3]) }) : "Question";
}

function History({ state, startedAt }: { state: State; startedAt: number | null }) {
  const { theme } = useTheme();
  const fronts = useQuery({ queryKey: ["live-card-fronts"], queryFn: loadLiveCardFronts, staleTime: Infinity });
  const [open, setOpen] = React.useState<string | null>(null);
  const items = state.order.map((id) => state.items[id]).filter(Boolean);
  const cards = Object.entries(state.cards).filter(([id]) => !pageId(id));
  return <div className="live-history-content">
    <p>{startedAt ? format(new Date(startedAt), "EEE, MMM d, h:mm a") : "Saved session"}{state.phase === "ended" ? " · Session ended" : ""}</p>
    {items.length > 0 && <table><thead><tr><th>Question</th><th>First answer</th><th>Last answer</th><th>Time</th><th>Crossed out</th><th>Page</th></tr></thead><tbody>
      {items.map((item) => <tr key={`${item.qid}:${item.instanceId ?? "old"}`}>
        <td>{questionTitle(item.qid)}</td><td>{item.tries[0]?.pick ?? "Not answered"}</td><td>{item.tries.at(-1)?.pick ?? ""}</td><td>{item.tries[0] ? clock(item.tries[0].ms) : ""}</td><td>{item.out.join(", ")}</td>
        <td><button type="button" aria-expanded={open === item.qid} onClick={() => setOpen(open === item.qid ? null : item.qid)}>{open === item.qid ? "Close page" : "Open page"}</button></td>
      </tr>)}
    </tbody></table>}
    {open && state.items[open] && <HistoryQuestion key={open} item={state.items[open]} />}
    {cards.length > 0 && <section><h3>Cards and examples</h3>{cards.map(([id, card]) => {
      const front = fronts.data?.find((item) => item.id === id || (isOwnCard(id) && item.id === "own"));
      return <article key={id}><h4>{isOwnCard(id) ? "Your own example" : front?.title ?? "Card"}</h4>
        {isOwnCard(id) && card.text && <p>{card.text}</p>}
        {front?.labels.map((label, row) => <CardRow key={row} label={label.map((p) => p.t).join(" ")} answer={card.answers[row]} recorded={card.rows.includes(row)} />)}
        {card.reply && <p>Your answer <span>{card.reply}</span></p>}
      </article>;
    })}</section>}
    {drawn(state.els).length > 0 && <section><h3>Whiteboard</h3><div className="live-history-board" aria-label="Saved whiteboard, read only"><React.Suspense fallback={<p role="status">Opening the whiteboard…</p>}><ReadOnlyCanvas theme={theme === "dark" ? "dark" : "light"} initialData={{ elements: drawn(state.els) as never }} viewModeEnabled UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, export: false, toggleTheme: false, changeViewBackgroundColor: false, clearCanvas: false, saveAsImage: false }, tools: { image: false } }} /></React.Suspense></div></section>}
  </div>;
}

function CardRow({ label, answer, recorded }: { label: string; answer?: { t: string; p?: string; not?: boolean }[]; recorded: boolean }) {
  const [shown, setShown] = React.useState(false);
  return <p><b>{label}</b> {recorded && answer ? <><button type="button" onClick={() => setShown((value) => !value)}>{shown ? "Hide answer" : "Show answer"}</button>{shown && <span>{answer.map((piece) => `${piece.not ? "not " : ""}${piece.t}`).join(" ")}</span>}</> : recorded ? "The answer isn’t available in this record." : "Not shown in the session."}</p>;
}

function HistoryQuestion({ item }: { item: import("./model").Item }) {
  const { theme } = useTheme();
  const { asked, error } = useStudentAsked(item.qid), [answerShown, setAnswerShown] = React.useState(false), [whyShown, setWhyShown] = React.useState(false);
  if (error) return <p role="alert">This question could not be opened. Close the page and try again.</p>;
  if (!asked) return <p role="status">Loading this question…</p>;
  const reveal = answerShown && item.shown && !!item.answer;
  const snapshot = { ...item, shown: reveal, why: reveal && whyShown && item.why, answer: reveal ? item.answer : undefined,
    explanations: reveal && whyShown ? item.explanations : undefined, explanationBlocks: reveal && whyShown ? item.explanationBlocks : undefined };
  return <section className="live-history-question"><div className="live-history-controls">
    {item.shown && (item.answer ? <button type="button" onClick={() => { setAnswerShown((value) => !value); setWhyShown(false); }}>{answerShown ? "Hide answer" : "Show answer"}</button> : <p>The answer isn’t available in this record.</p>)}
    {reveal && item.why && (item.explanations || item.explanationBlocks) && <button type="button" onClick={() => setWhyShown((value) => !value)}>{whyShown ? "Hide explanations" : "Show explanations"}</button>}
  </div><div className={theme === "dark" ? "q-screen dark" : "q-screen"} data-subject={asked.rc ? "rc" : "lr"}><div className="q-stage"><LiveQuestion asked={asked} item={snapshot} side="s" name="Your answer" send={() => {}} tool="none" size={1} search="" locked notes={null} /></div></div></section>;
}
