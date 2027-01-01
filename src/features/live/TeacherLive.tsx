import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Eye, EyeOff, X } from "lucide-react";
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
import { LiveRecord } from "./LiveRecord";
import { clock, left, spent } from "./model";
import { CardList, LivePage, LrList, Menu, QuestionList, cardIn, nameOf, useChoiceNotes } from "./parts";
import { passageOf } from "./rc";
import { RcList } from "./RcList";
import { useAsked } from "./useAsked";
import { useLive, useTick, useWire, type Live } from "./useLive";
import { BoardPanel, useBoardReady } from "./BoardPanel";
import "./live.css";

const TIMES: [string, number | null][] = [["1:00", 60_000], ["1:30", 90_000], ["1:45", 105_000], ["2:00", 120_000], ["Untimed", null]];
/** Four passages in 35 minutes. */
const PASSAGE_MS = 525_000;
const sendKey = (live: Live, key: string) => { const card = cardIn(key); live.send(card ? { k: "card", id: card } : { k: "open", qid: key }); };

/** /teacher/live/:studentId */
export default function TeacherLive() {
  const { studentId = "" } = useParams();
  const { data: profile } = useQuery({
    queryKey: ["live-student", studentId],
    queryFn: async () => (await supabase.from("profiles").select("display_name").eq("class_id", studentId).maybeSingle()).data,
  });
  const name = profile?.display_name?.trim().split(/\s+/)[0] || "Student";
  // A refresh, or a second visit, comes back to the session still open.
  const open = useQuery({ queryKey: ["live-open", studentId], queryFn: async () => (await liveSessionsFor(studentId)).find((s) => s.status !== "ended")?.id ?? null, enabled: canGoLive(studentId), refetchOnWindowFocus: false, staleTime: Infinity });
  const [started, setStarted] = React.useState<string | null>(null);
  const [first, setFirst] = React.useState<{ send: string | null; queue: string[] }>({ send: null, queue: [] });
  const id = started ?? open.data ?? null;

  if (!canGoLive(studentId)) return <LivePage className="live-still"><h1>Live Session is not open for this student yet</h1><p><Link className="q-pill" to={`/teacher/students/${studentId}`}>Back to student</Link></p></LivePage>;
  if (open.isPending) return <LivePage className="live-still"><p role="status">Loading…</p></LivePage>;
  if (open.isError) return <LivePage className="live-still"><h1>This did not load</h1><p><button type="button" className="q-pill" onClick={() => void open.refetch()}>Try again</button></p></LivePage>;
  if (id) return <Room key={id} id={id} studentId={studentId} name={name} first={first} />;
  return <Lobby name={name} studentId={studentId} onStart={async (send, queue) => { const next = await startLive(studentId); setFirst({ send, queue }); setStarted(next); }} />;
}

/** A passage brings the rest of its questions to the front of the line-up. */
const behind = (queue: string[], key: string, then: string[]) => [...then, ...queue.filter((x) => x !== key && !then.includes(x))];
const LISTS = { lr: { name: "Logical Reasoning", List: LrList }, rc: { name: "Reading Comprehension", List: RcList }, cards: { name: "Cards", List: CardList } };

function Lobby({ name, studentId, onStart }: { name: string; studentId: string; onStart: (send: string, queue: string[]) => Promise<void> }) {
  const [queue, setQueue] = React.useState<string[]>([]);
  const [tab, setTab] = React.useState<keyof typeof LISTS>("lr");
  const [state, setState] = React.useState<"" | "busy" | "failed">("");
  const go = (key: string, then: string[] = []) => { if (state === "busy") return; setState("busy"); onStart(key, behind(queue, key, then)).catch(() => setState("failed")); };
  const { List } = LISTS[tab];
  return (
    <LivePage>
      <Link className="live-back" to={`/teacher/students/${studentId}`}>Back to {name}</Link>
      <h1>Live session with {name}</h1>
      <p>Choose what opens first. {name} sees a Join button on LSAT U as soon as you do.</p>
      {state === "failed" && <p className="live-bad" role="alert">The session did not start. Check your connection and choose again.</p>}
      <div className="live-box-card" aria-busy={state === "busy"}>
        <div className="live-tabs" role="group" aria-label="Questions or cards">
          {(Object.keys(LISTS) as (keyof typeof LISTS)[]).map((k) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>{LISTS[k].name}</button>)}
        </div>
        <List queue={queue} onSend={go} onQueue={setQueue} />
      </div>
    </LivePage>
  );
}

function Room({ id, studentId, name, first }: { id: string; studentId: string; name: string; first: { send: string | null; queue: string[] } }) {
  const live = useLive(id, "t"), { state: s, send } = live, { wire, board, up } = useWire(id, "t");
  const skin = useQuestionSurface();
  const [tool, setTool] = React.useState<Tool>("none"), [search, setSearch] = React.useState(""), [size, setSize] = React.useState(1);
  const [open, setOpen] = React.useState(""), [secret, setSecret] = React.useState(false), [ending, setEnding] = React.useState(false);
  const item = s.cur ? s.items[s.cur] : null;
  const now = useTick(live.now, !!item && item.since !== null);
  const { asked: q, loading } = useAsked(s.cur), passage = passageOf(s.cur);
  const notes = useChoiceNotes(q?.lr, !!item?.sent), explains = q?.rc ? q.rc.question.hasWrittenExplanation : !!notes;

  useBoardReady(live.ready);

  const begun = React.useRef(false);
  const fresh = live.ready && !item && !s.card && !s.board && !s.order.length;
  React.useEffect(() => {
    if (!fresh || begun.current || !first.send) return;
    begun.current = true;
    if (first.queue.length) send({ k: "queue", list: first.queue });
    sendKey({ send } as Live, first.send);
  }, [fresh, first, send]);
  React.useEffect(() => { setSearch(""); setTool("none"); }, [passage ?? s.cur]);

  const setQueue = (list: string[]) => send({ k: "queue", list });
  const go = (key: string, then: string[] = []) => { setOpen(""); if (then.length || s.queue.includes(key)) setQueue(behind(s.queue, key, then)); sendKey(live, key); };

  if (s.phase === "ended") return <LivePage className="live-saved"><Link className="live-back" to={`/teacher/students/${studentId}/work`}>Back to {name}</Link><h1>{name}’s live session</h1><p>Saved to {name}’s work.</p><LiveRecord state={s} name={name} send={send} board={`/teacher/whiteboard?student=${studentId}&session=${id}`} /></LivePage>;
  if (!live.ready) return <LivePage className="live-still"><p role="status">{live.online ? "Opening the session…" : "No connection. Trying again…"}</p></LivePage>;

  const l = item ? left(item, now) : null, over = l !== null && l < 0;
  const right = !!q && item?.pick === q.answer;
  const tries = item?.tries ?? [];
  const status = !live.online ? "Reconnecting" : s.phase === "waiting" ? "Waiting to join" : !live.peer ? "Not connected" : !item ? "Here" : item.sent ? "Submitted" : s.held ? "Clock stopped" : item.pick ? "Choosing" : "Reading";
  const next = s.queue[0];
  const marked = !!item && [...item.marks, ...item.drawn].some((m) => m.by === "t");
  return (
    <div className="live-app">
      <QuestionScreen
        subject={passage ? "rc" : "lr"}
        top={<QuestionTopBar
          crumbs={[{ label: q ? q.title : `Live session with ${name}` }]} mode={isDraw(tool) ? "none" : tool} setMode={setTool} search={search} setSearch={setSearch} fontScale={size} setFontScale={setSize} toolsDisabled={!item}
          extraTools={<DrawTools side="t" tool={tool} setTool={setTool} lit={item?.lit ?? []} send={send} points={up} disabled={!item} board={{ on: s.board, toggle: () => send({ k: "board", on: !s.board }) }} />}
          more={item ? [
            { label: item.veil ? "Show my marks" : "Hide my marks", onSelect: () => send({ k: "ink", op: "veil", on: !item.veil }), disabled: !marked },
            { label: "Clear my marks", onSelect: () => send({ k: "ink", op: "clear" }), disabled: !marked },
            { label: item.hidden ? "Show answer choices" : "Hide answer choices", onSelect: () => send({ k: "hide", on: !item.hidden }), disabled: item.shown }] : []}
          clock={item ? (l !== null ? { kind: "remaining", label: "Time remaining", value: over ? `+${clock(-l)}` : clock(l), over, left: Math.max(0, Math.min(1, l / (item.limit!.of ?? item.limit!.ms))) } : { kind: "elapsed", value: clock(spent(item, now)) }) : undefined}
          pause={item && s.phase === "live" && !item.sent ? { paused: s.held, label: s.held ? "Start the clock" : "Stop the clock", onToggle: () => send({ k: "hold", on: !s.held }) } : undefined}
          finish={{ label: "End session", onClick: () => setEnding(true) }}
        />}
        foot={
          <footer className="q-foot live-foot live-desk" aria-label="Only you see this bar">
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
            <div className="q-moves">
              {item && !item.sent && <>
                <Menu label="Timer" title="Timer" open={open === "time"} set={(on) => setOpen(on ? "time" : "")}>
                  {item.limit && <button type="button" onClick={() => { send({ k: "more", ms: 30_000 }); setOpen(""); }}>Add 30 seconds</button>}
                  {TIMES.map(([t, ms]) => <button key={t} type="button" aria-pressed={!item.limit?.of && (item.limit?.ms ?? null) === ms} onClick={() => { send({ k: "limit", ms }); setOpen(""); }}>{t}</button>)}
                  {passage && <button type="button" aria-pressed={!!item.limit?.of} onClick={() => { send({ k: "limit", ms: PASSAGE_MS, whole: true }); setOpen(""); }}>{clock(PASSAGE_MS)} for the whole passage</button>}
                </Menu>
                <Menu label="Said aloud" title={`Record an answer ${name} said aloud`} open={open === "said"} set={(on) => setOpen(on ? "said" : "")}>
                  <div className="live-letters">{"ABCDE".split("").map((x) => <button key={x} type="button" aria-label={`${name} said ${x}`} onClick={() => { send({ k: "said", l: x }); setOpen(""); }}>{x}</button>)}</div>
                </Menu>
              </>}
              {item?.sent && <>
                <button type="button" className="q-pill" onClick={() => send({ k: "again" })}>Try again</button>
                <button type="button" className="q-pill" onClick={() => send(!item.shown ? { k: "show", on: true } : !item.why && explains ? { k: "why", on: true } : { k: "show", on: false })}>
                  {!item.shown ? "Show answer" : !item.why && explains ? "Show explanations" : "Hide answer"}
                </button>
              </>}
              <Menu label="Cards" title={`Put a card on ${name}’s screen`} align="end" wide open={open === "cards"} set={(on) => setOpen(on ? "cards" : "")}><CardList state={s} queue={s.queue} onSend={go} onQueue={setQueue} /></Menu>
              <Menu label="Questions" title={`Put a question on ${name}’s screen`} main={!next && (!item || item.sent)} align="end" wide open={open === "next"} set={(on) => setOpen(on ? "next" : "")}><QuestionList state={s} queue={s.queue} onSend={go} onQueue={setQueue} /></Menu>
              {next && <button type="button" className="q-pill" data-main={!item || item.sent} onClick={() => go(next)} title={nameOf(next)}>Next {cardIn(next) ? "card" : "question"}</button>}
            </div>
          </footer>
        }
      >
        {item && q ? (
          <LiveQuestion asked={q} number={s.order.indexOf(item.qid) + 1} item={item} side="t" name={name} send={send} tool={tool} setTool={setTool} wire={wire} size={size} search={search} locked notes={notes}>
            {s.card && <CardPanel key={s.card} state={s} send={send} side="t" name={name} />}
            {s.board && <BoardPanel state={s} side="t" send={send} wire={board} peer={name} title={q.stem} />}
          </LiveQuestion>
        ) : (
          <div className="live-box">
            {s.card ? <CardPanel key={s.card} state={s} send={send} side="t" name={name} alone={!item} />
              : s.board ? <BoardPanel state={s} side="t" send={send} wire={board} peer={name} title="Whiteboard" alone />
              : <p className="live-load" role="status">{!item ? `Nothing is on ${name}’s screen. Choose a question or a card below, or open the whiteboard above.` : loading ? "Loading the question…" : "This question did not load. Choose another one."}</p>}
          </div>
        )}
      </QuestionScreen>
      <AlertDialog open={ending} onOpenChange={setEnding}>
        <AlertDialogContent className={skin}>
          <AlertDialogHeader><AlertDialogTitle>End this live session?</AlertDialogTitle><AlertDialogDescription className="live-soft">It closes on {name}’s screen too. Everything {name} did is saved.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Keep going</AlertDialogCancel><AlertDialogAction onClick={() => send({ k: "end" })}>End session</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
