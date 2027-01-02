import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Check, ChevronDown, Copy, Eye, EyeOff, X } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import QuestionScreen, { useQuestionSurface } from "@/components/drill/question/QuestionScreen";
import QuestionTopBar from "@/components/drill/question/QuestionTopBar";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { liveSessionsFor, startLive } from "./api";
import { CardPanel } from "./CardPanel";
import { canGoLive } from "./gate";
import { DrawTools } from "./DrawTools";
import { isDraw, type Tool } from "./Ink";
import { LiveQuestion } from "./LiveQuestion";
import { SaveStatus } from "./SaveStatus";
import { LiveRecord } from "./LiveRecord";
import { clock, freshItem, left, spent } from "./model";
import { LivePage, LrList, Menu, QuestionList, Wait, cardIn, useChoiceNotes } from "./parts";
import { CardList, teacherNameOf } from "./TeacherCards";
import { isOwnCard } from "./cardIdentity";
import { passageOf } from "./rc";
import { RcList } from "./RcList";
import { useAhead, useAsked } from "./useAsked";
import { useLive, useTick, useWire, type Live } from "./useLive";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { BoardPanel, useBoardReady } from "./BoardPanel";
import { activeLiveId, canActOnQuestion as canAct, explanationsFor } from "./teacherState";
import { lineUpStorageKey, readLineup, writeLineup, moveLineup, keepExample, teacherStorage, exampleStorageKey } from "./teacherStorage";
import "./live.css";

const TIMES: [string, number | null][] = [["1:00", 60_000], ["1:30", 90_000], ["1:45", 105_000], ["2:00", 120_000], ["Untimed", null]];
/** Four passages in 35 minutes. */
const PASSAGE_MS = 525_000;
async function copyLiveUrl() {
  try { if (!navigator.clipboard?.writeText) return false; await navigator.clipboard.writeText("https://lsatprep.study/live"); return true; }
  catch { return false; }
}
const sendKey = (live: Pick<Live, "send">, key: string) => { const card = cardIn(key); live.send(card ? { k: "card", id: card } : { k: "open", qid: key }); };

interface FirstItem { send: string | null; queue: string[]; storageKey?: string; example?: string }

/** /teacher/live/:studentId */
export default function TeacherLive() {
  const queryClient = useQueryClient();
  const { studentId = "" } = useParams();
  const teacherId = useAuth().user?.id ?? "";
  const { data: profile } = useQuery({
    queryKey: ["live-student", studentId],
    queryFn: async () => (await supabase.from("profiles").select("display_name").eq("class_id", studentId).maybeSingle()).data,
  });
  const name = profile?.display_name?.trim().split(/\s+/)[0] || "Student";
  // A refresh, or a second visit, comes back to the session still open.
  const open = useQuery({ queryKey: ["live-open", studentId, teacherId], queryFn: async () => activeLiveId(await liveSessionsFor(studentId, teacherId)), enabled: canGoLive(studentId) && !!teacherId, refetchOnWindowFocus: true, refetchOnMount: "always", staleTime: 0 });
  const [started, setStarted] = React.useState<{ studentId: string; id: string } | null>(null);
  const [first, setFirst] = React.useState<FirstItem & { studentId: string }>({ studentId: "", send: null, queue: [] });
  const localStarted = started?.studentId === studentId ? started.id : null;
  const id = localStarted ?? open.data ?? null;
  const firstForStudent = first.studentId === studentId ? first : { studentId, send: null, queue: [] };
  React.useEffect(() => {
    if (open.data && !localStarted) {
      setFirst({ studentId, send: null, queue: [] });
      setStarted({ studentId, id: open.data });
    }
  }, [open.data, localStarted, studentId]);

  if (!canGoLive(studentId)) return <LivePage className="live-still"><h1>Live Session is not open for this student yet</h1><p><Link className="q-pill" to={`/teacher/students/${studentId}`}>Back to student</Link></p></LivePage>;
  if (open.isPending) return <Wait>Loading…</Wait>;
  if (open.isError) return <LivePage className="live-still"><h1>This did not load</h1><p><button type="button" className="q-pill" onClick={() => void open.refetch()}>Try again</button></p></LivePage>;
  if (id) return <Room key={`${studentId}:${id}`} id={id} studentId={studentId} teacherId={teacherId} name={name} first={firstForStudent} />;
  return <Lobby key={studentId} name={name} studentId={studentId} teacherId={teacherId} onStart={async (send, queue, storageKey, example) => {
    const next = await startLive(studentId);
    setFirst({ studentId, send, queue, storageKey, example }); setStarted({ studentId, id: next });
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["live-open", studentId] }),
      queryClient.invalidateQueries({ queryKey: ["live-sessions", studentId] }),
    ]);
  }} />;
}

/** A passage brings the rest of its questions to the front of the line-up. */
const behind = (queue: string[], key: string, then: string[]) => [...then, ...queue.filter((x) => x !== key && !then.includes(x))];
const LISTS = { lr: { name: "Logical Reasoning", List: LrList }, rc: { name: "Reading Comprehension", List: RcList }, cards: { name: "Cards", List: CardList } };

function Lobby({ name, studentId, teacherId, onStart }: { name: string; studentId: string; teacherId: string; onStart: (send: string, queue: string[], storageKey?: string, example?: string) => Promise<void> }) {
  const [queue, setQueue] = React.useState<string[]>([]);
  const [storageError, setStorageError] = React.useState(false);
  const [copyStatus, setCopyStatus] = React.useState("");
  const storageKey = teacherId ? lineUpStorageKey(teacherId, studentId) : "";
  React.useEffect(() => {
    if (!storageKey) return;
    setQueue(readLineup(teacherStorage, storageKey));
  }, [storageKey]);
  const updateQueue = (next: string[]) => { setQueue(next); if (storageKey) setStorageError(!writeLineup(teacherStorage, storageKey, next)); };
  const [tab, setTab] = React.useState<keyof typeof LISTS>("lr");
  const [state, setState] = React.useState<"" | "busy" | "failed">("");
  const starting = React.useRef(false);
  const go = (key: string, then: string[] = [], example?: string) => {
    if (starting.current) return;
    starting.current = true; setState("busy");
    onStart(key, behind(queue, key, then), storageKey || undefined, example).catch(() => { starting.current = false; setState("failed"); });
  };
  const { List } = LISTS[tab];
  return (
    <LivePage className="live-lobby">
      <div className="live-lobby-tools">
        <Link className="live-back" to={`/teacher/students/${studentId}`}>Back to {name}</Link>
        <button type="button" className="live-word" aria-label="Copy live link" onClick={() => {
          void copyLiveUrl().then((copied) => setCopyStatus(copied ? "Copied" : "Select the link to copy it."));
        }}>
          <span>lsatprep.study/live</span>
          {copyStatus === "Copied" ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
        </button>
        <span role="status" className={copyStatus === "Copied" ? "sr-only" : undefined}>{copyStatus}</span>
      </div>
      <h1>Live session with {name}</h1>
      <p>Choose a question or card to start now. Use + to line up a few first.</p>
      {state === "failed" && <p className="live-bad" role="alert">The session did not start. Check your connection and choose again.</p>}
      <div className="live-plan-grid" aria-busy={state === "busy"}>
        <div className="live-box-card">
          <div className="live-tabs" role="group" aria-label="Questions or cards">
            {(Object.keys(LISTS) as (keyof typeof LISTS)[]).map((k) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>{LISTS[k].name}</button>)}
          </div>
          {tab === "cards"
            ? <CardList queue={queue} onSend={go} onQueue={updateQueue} teacherId={teacherId} onReopenExample={(text) => go(`card:own:${crypto.randomUUID()}`, [], text)} />
            : <List queue={queue} onSend={go} onQueue={updateQueue} />}
        </div>
        <div className="live-plan-queue">
          <div className="live-begin">
            <h2>Line-up{queue.length ? ` (${queue.length})` : ""}</h2>
            {queue.length > 0 && <button type="button" className="q-pill" data-main="true" disabled={state === "busy"} onClick={() => go(queue[0])}>Start session</button>}
          </div>
          {!queue.length && <p>When you start, {name} can join from any page on LSAT U or use the live link.</p>}
          {storageError && <p role="alert">Keep this tab open. Your line-up could not be saved for a refresh.</p>}
          <QueueOrder queue={queue} nameOf={teacherNameOf} onMove={(index, by) => updateQueue(moveLineup(queue, index, by))} onRemove={(key) => updateQueue(queue.filter((item) => item !== key))} />
        </div>
      </div>
    </LivePage>
  );
}

function QueueOrder({ queue, nameOf, onMove, onRemove }: { queue: string[]; nameOf: (key: string) => string; onMove: (index: number, by: -1 | 1) => void; onRemove: (key: string) => void }) {
  if (!queue.length) return null;
  return <section className="live-queue-order" aria-label="Line-up order"><ol aria-live="polite">
    {queue.map((key, index) => <li key={key}>
      <span>{nameOf(key)}</span>
      <button type="button" className="live-word" disabled={index === 0} aria-label={`Move up: ${nameOf(key)}`} onClick={() => onMove(index, -1)} title="Move up"><ArrowUp size={16} aria-hidden /></button>
      <button type="button" className="live-word" disabled={index === queue.length - 1} aria-label={`Move down: ${nameOf(key)}`} onClick={() => onMove(index, 1)} title="Move down"><ArrowDown size={16} aria-hidden /></button>
      <button type="button" className="live-word" aria-label={`Remove from line-up: ${nameOf(key)}`} onClick={() => onRemove(key)} title="Remove"><X size={16} aria-hidden /></button>
    </li>)}
  </ol></section>;
}

function QueueEditor(props: React.ComponentProps<typeof QueueOrder>) {
  const [editing, setEditing] = React.useState(false);
  return <div className="live-queue-editor"><button type="button" className="live-word" aria-expanded={editing} onClick={() => setEditing((value) => !value)}>{editing ? "Done editing line-up" : `Edit line-up (${props.queue.length})`}</button>{editing && <QueueOrder {...props} />}</div>;
}

function QuestionTools({ children, note }: { children: React.ReactNode; note: React.ReactNode }) {
  const [noteOpen, setNoteOpen] = React.useState(false);
  return <div className="live-question-tools">{children}<button type="button" className="live-word" aria-expanded={noteOpen} onClick={() => setNoteOpen((value) => !value)}>Private note</button>{noteOpen && <div className="live-question-note">{note}</div>}</div>;
}

function Room({ id, studentId, teacherId, name, first }: { id: string; studentId: string; teacherId: string; name: string; first: FirstItem }) {
  const queryClient = useQueryClient();
  const live = useLive(id, "t"), { state: s, send, sendBound, capture } = live, { wire, board, up, finish } = useWire(id, "t");
  const skin = useQuestionSurface();
  const [tool, setTool] = React.useState<Tool>("none"), [search, setSearch] = React.useState(""), [size, setSize] = React.useState(1);
  const [compactTab, setCompactTab] = React.useState<"questions" | "cards" | "note">("questions");
  const [open, setOpen] = React.useState(""), [secret, setSecret] = React.useState(false), [ending, setEnding] = React.useState(false);
  const [unconfirmed, setUnconfirmed] = React.useState(false);
  const [endingNow, setEndingNow] = React.useState(false), [endError, setEndError] = React.useState("");
  const [noteStatus, setNoteStatus] = React.useState(""), [copyStatus, setCopyStatus] = React.useState("");
  const [savedExamplesVersion, setSavedExamplesVersion] = React.useState(0);
  const [exampleStatus, setExampleStatus] = React.useState("");
  const [pendingExample, setPendingExample] = React.useState<{ id: string; text: string } | null>(null);
  const flushBoard = React.useRef<(() => void) | null>(null);
  const registerBoardFlush = React.useCallback((flush: (() => void) | null) => { flushBoard.current = flush; }, []);
  const item = s.cur ? s.items[s.cur] : null;
  // What he chose before the session began is on his screen from the click, not from when the session answers.
  const coming = first.send && !s.cur && !s.card && !s.board && !s.order.length ? first.send : null;
  const cur = s.cur ?? (coming && !cardIn(coming) ? coming : null), early = React.useMemo(() => (cur ? freshItem(cur) : null), [cur]);
  const now = useTick(live.now, !!item && item.since !== null);
  const { asked: q, loading } = useAsked(cur), passage = passageOf(cur);
  const notes = useChoiceNotes(q?.lr, !!item?.sent);
  const rcChoices = q?.rc ? Object.fromEntries(q.rc.question.choices.map((choice) => [choice.letter, { note: choice.explanation }])) : null;
  const explanationSource = q?.rc ? rcChoices : notes;
  const explanationBlocks = q?.rc?.question.explanationBlocks ?? undefined;
  const explains = !!explanationBlocks?.length || !!Object.values(explanationSource ?? {}).some((choice) => choice?.note);
  const explanationPayload = React.useMemo(() => explanationsFor(explanationSource, q?.answer), [explanationSource, q?.answer]);

  useBoardReady(live.ready);
  useAhead(s.queue[0] ?? first.queue[0]);
  React.useEffect(() => {
    if (s.phase !== "ended") return;
    void queryClient.invalidateQueries({ queryKey: ["live-open", studentId] });
    void queryClient.invalidateQueries({ queryKey: ["live-sessions", studentId] });
  }, [queryClient, s.phase, studentId]);

  const begun = React.useRef(false);
  const fresh = live.ready && !item && !s.card && !s.board && !s.order.length;
  React.useLayoutEffect(() => {
    if (!fresh || begun.current || !first.send) return;
    begun.current = true;
    if (first.queue.length) send({ k: "queue", list: first.queue });
    sendKey({ send }, first.send);
    if (first.example) send({ k: "own", text: first.example });
    void live.drain().then(() => { if (first.storageKey) localStorage.removeItem(first.storageKey); }).catch(() => {});
  }, [fresh, first, send, live]);
  const pageId = passage ?? cur;
  React.useEffect(() => { setSearch(""); setTool("none"); }, [pageId]);

  const setQueue = React.useCallback((list: string[]) => send({ k: "queue", list }), [send]);
  const go = React.useCallback((key: string, then: string[] = []) => {
    setOpen("");
    if (then.length || s.queue.includes(key)) setQueue(behind(s.queue, key, then));
    sendKey({ send }, key);
  }, [s.queue, send, setQueue]);
  const sendQuestion = React.useCallback((action: Parameters<typeof send>[0]) => sendBound(action, capture()), [sendBound, capture]);
  const reopenExample = (text: string) => {
    const id = `own:${crypto.randomUUID()}`;
    setPendingExample({ id, text });
    go(`card:${id}`);
  };
  React.useEffect(() => {
    if (!pendingExample || s.card !== pendingExample.id || !live.ready) return;
    sendQuestion({ k: "own", text: pendingExample.text });
    setPendingExample(null);
  }, [pendingExample, s.card, live.ready, sendQuestion]);
  React.useEffect(() => { setNoteStatus(""); }, [cur]);
  React.useEffect(() => {
    if (!live.waiting && !live.errors.some((e) => e.action === "note")) setNoteStatus((old) => old === "Saving privately…" ? "Saved privately." : old);
  }, [live.waiting, live.errors]);
  const editNote = (text: string) => {
    if (!cur || !item) return;
    const action = { k: "note" as const, qid: cur, text };
    if (new TextEncoder().encode(JSON.stringify(action)).byteLength > 8000) {
      setNoteStatus("This note is too large to save. Shorten it to continue.");
      return;
    }
    send(action);
    setNoteStatus("Saving privately…");
  };
  const endSession = async (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (endingNow) return;
    setEndingNow(true); setEndError("");
    try {
      flushBoard.current?.();
      await live.drain();
      if (s.phase === "live" && !unconfirmed && !(await finish.ask(live.peerTabs))) {
        setUnconfirmed(true);
        setEndError("We could not confirm that " + name + "’s work saved. Keep going to let them reconnect. Ending now may leave their last changes out of the record.");
        return;
      }
      send({ k: "end" });
      await live.drain();
      setEnding(false);
    } catch {
      const failure = live.errors.at(-1);
      setEndError(failure?.reason === "access-denied"
        ? "The session could not end because access was refused. The session is still open."
        : failure?.reason === "too-large"
          ? "A saved change is too large to send. The session is still open."
          : "The session has not ended yet. Check the connection, then try again.");
    } finally { setEndingNow(false); }
  };

  const l = item ? left(item, now) : null, over = l !== null && l < 0;
  const right = !!q && item?.pick === q.answer;
  const tries = item?.tries ?? [];
  const status = !live.online ? "Reconnecting" : !live.ready ? "Opening" : s.phase === "waiting" ? "Waiting to join" : !live.peer ? "Not connected" : !item ? "Here" : item.sent ? "Submitted" : s.held ? "Clock stopped" : item.pick ? "Choosing" : "Reading";
  const covered = !!s.card || s.board;
  const canActOnQuestion = canAct(item, covered);
  const next = s.queue[0];
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!live.ready || s.phase === "ended" || event.repeat || event.isComposing || !event.ctrlKey || !event.shiftKey || event.altKey || event.metaKey || covered) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.closest('[role="dialog"],[role="menu"],[data-state="open"]'))) return;
      if (event.key === "ArrowRight" && next) { event.preventDefault(); go(next); }
      if (event.code === "Space" && item && !item.sent && s.phase === "live") { event.preventDefault(); sendQuestion({ k: "hold", on: !s.held }); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [live.ready, covered, next, item, s.phase, s.held, go, sendQuestion]);
  const readError = live.errors.find((e) => e.action === "read");
  if (readError) return <LivePage className="live-still">
    <h1>{readError.reason === "access-denied" ? "This session is unavailable" : "This session did not load"}</h1>
    {readError.recoverable && <button type="button" className="q-pill" onClick={() => live.retry("read")}>Try again</button>}
    <p><Link to="/teacher/students">Back to students</Link></p>
  </LivePage>;
  if (s.phase === "ended") return <LivePage className="live-saved"><Link className="live-back" to={`/teacher/students/${studentId}/work`}>Back to {name}</Link><h1>{name}’s live session</h1>{!live.errors.length && !live.waiting && <p>Saved to {name}’s work.</p>}<SaveStatus live={live} /><LiveRecord state={s} name={name} send={send} drain={live.drain} board={`/teacher/whiteboard?student=${studentId}&session=${id}`} studentId={studentId} sessionId={id} /></LivePage>;
  if (!live.ready && !coming) return <Wait>{live.online ? "Opening the session…" : "No connection. Trying again…"}</Wait>;
  const noteError = live.errors.find((error) => error.action === "note");
  const noteEditor = <div className="live-private-note"><label htmlFor="live-private-note">Private note for this question</label><textarea id="live-private-note" value={item?.note ?? ""} maxLength={4000} onChange={(event) => editNote(event.target.value)} /><span role="status" aria-live="polite">{noteStatus}</span>{noteError && <span role="alert">{noteError.reason === "access-denied" ? "Access was refused. This note is not saved." : noteError.reason === "too-large" ? "This note is too large to save." : "This note did not save yet."}{noteError.recoverable && <button type="button" className="live-word" onClick={() => live.retry(noteError.cid)}>Retry note</button>}</span>}</div>;
  const copyLiveLink = () => { void copyLiveUrl().then((copied) => setCopyStatus(copied ? "Live link copied." : "Copy unavailable. The live link is https://lsatprep.study/live.")); };
  const times = (time: React.ReactNode) => (
    <Menu title="Timer" side="bottom" align="end" size="live-times" open={open === "time"} set={(on) => setOpen(on ? "time" : "")}
      trigger={<button type="button" className="q-btn live-clock" aria-label="Timer" title="Timer" disabled={!item || item.sent || covered}>{time}<ChevronDown size={14} aria-hidden /></button>}>
      {item?.limit && <button type="button" disabled={covered} onClick={() => { if (!canActOnQuestion) return; sendQuestion({ k: "more", ms: 30_000 }); setOpen(""); }}>Add 30 seconds</button>}
      {TIMES.map(([t, ms]) => <button key={t} type="button" disabled={covered} aria-pressed={!item?.limit?.of && (item?.limit?.ms ?? null) === ms} onClick={() => { if (!canActOnQuestion) return; sendQuestion({ k: "limit", ms }); setOpen(""); }}>{t}</button>)}
      {passage && <button type="button" disabled={covered} aria-pressed={!!item?.limit?.of} onClick={() => { if (!canActOnQuestion) return; sendQuestion({ k: "limit", ms: PASSAGE_MS, whole: true }); setOpen(""); }}>{clock(PASSAGE_MS)} for the whole passage</button>}
    </Menu>
  );
  const marked = !!item && [...item.marks, ...item.drawn].some((m) => m.by === "t");
  return (
    <div className="live-app" data-stopped={!!item && !item.sent && s.held}>
      <QuestionScreen
        subject={passage ? "rc" : "lr"}
        top={<QuestionTopBar
          crumbs={[{ label: cur ? q?.title ?? teacherNameOf(cur) : `Live session with ${name}` }]} mode={isDraw(tool) ? "none" : tool} setMode={setTool} search={search} setSearch={setSearch} fontScale={size} setFontScale={setSize} toolsDisabled={!item}
          extraTools={<DrawTools side="t" tool={tool} setTool={setTool} lit={item?.lit ?? []} send={send} points={up} disabled={!canActOnQuestion} />}
          more={[
            ...(item ? [
              { label: item.veil ? "Show my marks" : "Hide my marks", onSelect: () => sendQuestion({ k: "ink", op: "veil", on: !item.veil }), disabled: !marked || covered },
              { label: "Clear my marks", onSelect: () => sendQuestion({ k: "ink", op: "clear" }), disabled: !marked || covered },
              { label: item.hidden ? "Show answer choices" : "Hide answer choices", onSelect: () => { if (canActOnQuestion && !item.sent && !item.shown) sendQuestion({ k: "hide", on: !item.hidden }); }, disabled: covered || item.sent || item.shown },
            ] : []),
            { label: "Reopen this question", onSelect: () => { if (cur && !covered) sendKey(live, cur); }, disabled: !cur || covered },
            { label: copyStatus || "Copy live session link", onSelect: copyLiveLink },
          ]}
          clock={cur ? (item && l !== null ? { kind: "remaining", value: over ? `+${clock(-l)}` : clock(l), over, left: Math.max(0, Math.min(1, l / (item.limit!.of ?? item.limit!.ms))), wrap: times } : { kind: "elapsed", value: clock(item ? spent(item, now) : 0), wrap: times }) : undefined}
          // It keeps its place when there is nothing to stop, so the tools beside it never move.
          pause={cur ? { paused: s.held, label: s.held ? "Start the clock" : "Stop the clock", onToggle: () => { if (canActOnQuestion && item && !item.sent) sendQuestion({ k: "hold", on: !s.held }); }, disabled: !canActOnQuestion || item?.sent || s.phase !== "live" } : undefined}
          finish={{ label: "End session", onClick: () => { setUnconfirmed(false); setEndError(""); setEnding(true); } }}
        />}
        foot={
          <>
          <div className="live-device-help">For drawing tools, widen this window or use a laptop.</div>
          <footer className="q-foot live-foot live-desk" aria-label="Only you see this bar">
            {!ending && <SaveStatus live={live} floating />}
            <span className="live-here"><i data-on={live.online && live.peer} aria-hidden /><b>{name}</b>{status}</span>
            <span className="live-known" role="status">
              {item && q && <>
                {!item.pick ? <span>{secret ? "Result hidden" : `Answer is ${q.answer}`}</span>
                  : secret ? <span>Picked, result hidden</span>
                    : <>
                      <strong data-right={right}>{right ? <Check size={16} strokeWidth={2.8} aria-hidden /> : <X size={16} strokeWidth={2.8} aria-hidden />}{item.pick}, {right ? "correct" : "incorrect"}</strong>
                      {!right && <span>Answer is {q.answer}</span>}
                      {tries.length > 1 ? <span>First {tries[0].pick}, now {item.pick}</span> : item.sent ? <span>{clock(tries[0].ms)}</span> : item.log.length > 1 && <span>was {item.log[item.log.length - 2]}</span>}
                    </>}
                <button type="button" className="q-btn" onClick={() => setSecret(!secret)} aria-label={secret ? "Show the result on this bar" : "Hide the result on this bar"} title={secret ? "Show the result on this bar" : "Hide the result on this bar"}>
                  {secret ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
                </button>
              </>}
            </span>
            {/* What this question needs next. It opens and closes toward the middle, so what follows stays put. */}
            <div className="q-moves">
              <span className="sr-only">Keyboard shortcuts: Control Shift Right Arrow moves to the next lined-up item. Control Shift Space stops or starts the clock.</span>
              {item && !item.sent && !covered && (
                <Menu label="Said aloud" title={`Record an answer ${name} said aloud`} align="end" size="live-said" open={open === "said"} set={(on) => setOpen(on ? "said" : "")}>
                  <p>Submits it as {name}’s answer</p>
                  <div className="live-letters">{"ABCDE".split("").map((x) => <button key={x} type="button" aria-label={`${name} said ${x}`} onClick={() => { send({ k: "said", l: x }); setOpen(""); }}>{x}</button>)}</div>
                </Menu>
              )}
              {item?.sent && !covered && <>
                <button type="button" className="live-word" onClick={() => { if (!covered) send({ k: "again" }); }}>Try again</button>
                <button type="button" className="q-pill live-reveal" data-main={!item.shown} onClick={() => {
                  if (!canActOnQuestion) return;
                  if (!item.shown && q?.answer) sendQuestion({ k: "show", on: true, answer: q.answer });
                  else if (!item.why && explains && (explanationPayload || explanationBlocks?.length)) sendQuestion({ k: "why", on: true, explanations: explanationPayload, explanationBlocks });
                  else sendQuestion({ k: "show", on: false });
                }}>
                  {!item.shown ? "Show answer" : !item.why && explains ? "Show explanations" : "Hide answer"}
                </button>
              </>}
            </div>
            <div className="live-kit" role="group" aria-label={`Put on ${name}’s screen`}>
              <Menu label="Cards" on={!!s.card} title={`Put a card on ${name}’s screen`} align="end" size="live-pick" open={open === "cards"} set={(on) => setOpen(on ? "cards" : "")}><CardList state={s} queue={s.queue} onSend={go} onQueue={setQueue} onReopenExample={reopenExample} teacherId={teacherId} savedVersion={savedExamplesVersion} /></Menu>
              {s.card && isOwnCard(s.card) && s.cards[s.card]?.text?.trim() && teacherId && <><button type="button" className="live-word" onClick={() => { const kept = keepExample(teacherStorage, exampleStorageKey(teacherId), s.cards[s.card!].text); setExampleStatus(kept ? "Example saved for you." : "Could not save this example."); if (kept) setSavedExamplesVersion((version) => version + 1); }}>{exampleStatus === "Example saved for you." ? "Example saved" : "Keep example"}</button><span className="sr-only" role="status" aria-live="polite">{exampleStatus}</span></>}
              <button type="button" className="live-word" aria-pressed={s.board} disabled={!live.ready} onClick={() => send({ k: "board", on: !s.board })}>Whiteboard</button>
              <Menu label={<>Questions{s.queue.length > 0 && <small>{s.queue.length}</small>}</>} title={`Put a question on ${name}’s screen`} align="end" size="live-pick" open={open === "next"} set={(on) => setOpen(on ? "next" : "")}><QuestionTools note={noteEditor}><QuestionList state={s} queue={s.queue} onSend={go} onQueue={setQueue} /><QueueEditor queue={s.queue} nameOf={teacherNameOf} onMove={(index, by) => setQueue(moveLineup(s.queue, index, by))} onRemove={(key) => setQueue(s.queue.filter((item) => item !== key))} /></QuestionTools></Menu>
            </div>
            <Menu label="Tools" title={`Session tools for ${name}`} align="end" size="live-pick" open={open === "compact"} set={(on) => setOpen(on ? "compact" : "")} trigger={<button type="button" className="live-word live-compact-tools-trigger" aria-label={`Session tools for ${name}`}>Tools</button>}>
              <div className="live-compact-tools">
                <div className="live-compact-tabs" role="group" aria-label="Session tools">
                  <button type="button" aria-pressed={compactTab === "questions"} onClick={() => setCompactTab("questions")}>Questions</button>
                  <button type="button" aria-pressed={compactTab === "cards"} onClick={() => setCompactTab("cards")}>Cards</button>
                  {item && <button type="button" aria-pressed={compactTab === "note"} onClick={() => setCompactTab("note")}>Note</button>}
                  <button type="button" aria-pressed={s.board} onClick={() => { send({ k: "board", on: !s.board }); setOpen(""); }}>Whiteboard</button>
                </div>
                {compactTab === "questions"
                  ? <><QuestionList state={s} queue={s.queue} onSend={go} onQueue={setQueue} /><QueueEditor queue={s.queue} nameOf={teacherNameOf} onMove={(index, by) => setQueue(moveLineup(s.queue, index, by))} onRemove={(key) => setQueue(s.queue.filter((item) => item !== key))} /></>
                  : compactTab === "cards" ? <CardList state={s} queue={s.queue} onSend={go} onQueue={setQueue} onReopenExample={reopenExample} teacherId={teacherId} savedVersion={savedExamplesVersion} /> : noteEditor}
              </div>
            </Menu>
            {/* With nothing lined up it opens the list, so it is always the way on. */}
              <button type="button" className="q-pill live-next" aria-keyshortcuts={next ? "Control+Shift+ArrowRight" : undefined} data-main={live.ready && (!item || item.shown)} disabled={!live.ready} onClick={() => { if (next) go(next); else if (window.matchMedia("(max-width: 899px)").matches) { setCompactTab("questions"); setOpen("compact"); } else setOpen("next"); }} title={next ? teacherNameOf(next) : undefined}>{next ? `Next ${cardIn(next) ? "card" : "question"}` : "Choose next"}</button>
          </footer>
          </>
        }
      >
        {(item ?? early) && q ? (
          <LiveQuestion asked={q} item={(item ?? early)!} side="t" name={name} send={send} tool={tool} setTool={setTool} wire={wire} size={size} search={search} locked notes={notes} covered={covered} full={s.wide || !!s.card?.startsWith("page:")}>
            {s.card && <CardPanel key={s.card} state={s} send={send} side="t" name={name} />}
            {s.board && <BoardPanel state={s} side="t" send={send} wire={board} peer={name} onFlushReady={registerBoardFlush} />}
          </LiveQuestion>
        ) : (
          <div className="live-box" data-empty={!!cur}>
            {s.card ? <CardPanel key={s.card} state={s} send={send} side="t" name={name} alone={!item} />
              : s.board ? <BoardPanel state={s} side="t" send={send} wire={board} peer={name} alone onFlushReady={registerBoardFlush} />
              : cur || coming ? <p className="live-load" role="status">{loading ? "Loading the question…" : cur ? "This question did not load. Choose another one." : "Opening the session…"}</p>
              : <div className="live-nothing"><h2>Nothing is on {name}’s screen</h2><p>Choose a question or a card below, or open the whiteboard.</p></div>}
          </div>
        )}
      </QuestionScreen>
      <AlertDialog open={ending} onOpenChange={setEnding}>
        <AlertDialogContent className={cn(skin, "live-dialog")}>
          <AlertDialogHeader><AlertDialogTitle>End this live session?</AlertDialogTitle><AlertDialogDescription className="live-soft">It closes on {name}’s screen too. You can review the session after it ends.</AlertDialogDescription>{endError && <p className="live-end-error" role="alert">{endError}</p>}</AlertDialogHeader>
          <SaveStatus live={live} />
          <AlertDialogFooter><AlertDialogCancel className="q-pill" disabled={endingNow}>Keep going</AlertDialogCancel><AlertDialogAction className="q-pill" data-main="true" aria-busy={endingNow} disabled={endingNow} onClick={endSession}>{endingNow ? "Saving and ending…" : unconfirmed ? "End anyway" : endError ? "Try again" : "End session"}</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
