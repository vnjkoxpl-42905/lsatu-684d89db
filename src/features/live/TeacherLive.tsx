import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { Check, ChevronDown, Eye, EyeOff, X } from "lucide-react";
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
import { clock, freshItem, left, spent } from "./model";
import { CardList, LivePage, LrList, Menu, QuestionList, Wait, cardIn, nameOf, useChoiceNotes } from "./parts";
import { passageOf } from "./rc";
import { RcList } from "./RcList";
import { useAhead, useAsked } from "./useAsked";
import { useLive, useTick, useWire, type Live } from "./useLive";
import { cn } from "@/lib/utils";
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
  if (open.isPending) return <Wait>Loading…</Wait>;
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
    <LivePage className="live-lobby">
      <Link className="live-back" to={`/teacher/students/${studentId}`}>Back to {name}</Link>
      <h1>Live session with {name}</h1>
      <p>Click what opens first. The session starts, and {name} sees a Join button on LSAT U. Use + to line up what comes after.</p>
      {state === "failed" && <p className="live-bad" role="alert">The session did not start. Check your connection and choose again.</p>}
      <div className="live-box-card" aria-busy={state === "busy"}>
        <div className="live-tabs" role="group" aria-label="Questions or cards">
          {(Object.keys(LISTS) as (keyof typeof LISTS)[]).map((k) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>{LISTS[k].name}</button>)}
        </div>
        <List queue={queue} onSend={go} onQueue={setQueue} />
        {queue.length > 0 && (
          <div className="live-begin">
            <p><b>{queue.length} lined up.</b> {nameOf(queue[0])} opens first.</p>
            <button type="button" className="q-pill" data-main="true" onClick={() => go(queue[0])}>Start session</button>
          </div>
        )}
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
  // What he chose before the session began is on his screen from the click, not from when the session answers.
  const coming = first.send && !s.cur && !s.card && !s.board && !s.order.length ? first.send : null;
  const cur = s.cur ?? (coming && !cardIn(coming) ? coming : null), early = React.useMemo(() => (cur ? freshItem(cur) : null), [cur]);
  const now = useTick(live.now, !!item && item.since !== null);
  const { asked: q, loading } = useAsked(cur), passage = passageOf(cur);
  const notes = useChoiceNotes(q?.lr, !!item?.sent), explains = q?.rc ? q.rc.question.hasWrittenExplanation : !!notes;

  useBoardReady(live.ready);
  useAhead(s.queue[0] ?? first.queue[0]);

  const begun = React.useRef(false);
  const fresh = live.ready && !item && !s.card && !s.board && !s.order.length;
  React.useLayoutEffect(() => {
    if (!fresh || begun.current || !first.send) return;
    begun.current = true;
    if (first.queue.length) send({ k: "queue", list: first.queue });
    sendKey({ send } as Live, first.send);
  }, [fresh, first, send]);
  React.useEffect(() => { setSearch(""); setTool("none"); }, [passage ?? cur]);

  const setQueue = (list: string[]) => send({ k: "queue", list });
  const go = (key: string, then: string[] = []) => { setOpen(""); if (then.length || s.queue.includes(key)) setQueue(behind(s.queue, key, then)); sendKey(live, key); };

  if (s.phase === "ended") return <LivePage className="live-saved"><Link className="live-back" to={`/teacher/students/${studentId}/work`}>Back to {name}</Link><h1>{name}’s live session</h1><p>{format(new Date(), "EEEE, MMMM d")}. Saved to {name}’s work.</p><LiveRecord state={s} name={name} send={send} board={`/teacher/whiteboard?student=${studentId}&session=${id}`} /></LivePage>;
  if (!live.ready && !coming) return <Wait>{live.online ? "Opening the session…" : "No connection. Trying again…"}</Wait>;

  const l = item ? left(item, now) : null, over = l !== null && l < 0;
  const right = !!q && item?.pick === q.answer;
  const tries = item?.tries ?? [];
  const status = !live.online ? "Reconnecting" : !live.ready ? "Opening" : s.phase === "waiting" ? "Waiting to join" : !live.peer ? "Not connected" : !item ? "Here" : item.sent ? "Submitted" : s.held ? "Clock stopped" : item.pick ? "Choosing" : "Reading";
  const next = s.queue[0];
  const times = (time: React.ReactNode) => (
    <Menu title="Timer" side="bottom" align="end" size="live-times" open={open === "time"} set={(on) => setOpen(on ? "time" : "")}
      trigger={<button type="button" className="q-btn live-clock" aria-label="Timer" title="Timer" disabled={!item || item.sent}>{time}<ChevronDown size={14} aria-hidden /></button>}>
      {item?.limit && <button type="button" onClick={() => { send({ k: "more", ms: 30_000 }); setOpen(""); }}>Add 30 seconds</button>}
      {TIMES.map(([t, ms]) => <button key={t} type="button" aria-pressed={!item?.limit?.of && (item?.limit?.ms ?? null) === ms} onClick={() => { send({ k: "limit", ms }); setOpen(""); }}>{t}</button>)}
      {passage && <button type="button" aria-pressed={!!item?.limit?.of} onClick={() => { send({ k: "limit", ms: PASSAGE_MS, whole: true }); setOpen(""); }}>{clock(PASSAGE_MS)} for the whole passage</button>}
    </Menu>
  );
  const marked = !!item && [...item.marks, ...item.drawn].some((m) => m.by === "t");
  return (
    <div className="live-app" data-stopped={!!item && !item.sent && s.held}>
      <QuestionScreen
        subject={passage ? "rc" : "lr"}
        top={<QuestionTopBar
          crumbs={[{ label: cur ? q?.title ?? nameOf(cur) : `Live session with ${name}` }]} mode={isDraw(tool) ? "none" : tool} setMode={setTool} search={search} setSearch={setSearch} fontScale={size} setFontScale={setSize} toolsDisabled={!item}
          extraTools={<DrawTools side="t" tool={tool} setTool={setTool} lit={item?.lit ?? []} send={send} points={up} disabled={!item} />}
          more={item ? [
            { label: item.veil ? "Show my marks" : "Hide my marks", onSelect: () => send({ k: "ink", op: "veil", on: !item.veil }), disabled: !marked },
            { label: "Clear my marks", onSelect: () => send({ k: "ink", op: "clear" }), disabled: !marked },
            { label: item.hidden ? "Show answer choices" : "Hide answer choices", onSelect: () => send({ k: "hide", on: !item.hidden }), disabled: item.shown }] : []}
          clock={cur ? (item && l !== null ? { kind: "remaining", value: over ? `+${clock(-l)}` : clock(l), over, left: Math.max(0, Math.min(1, l / (item.limit!.of ?? item.limit!.ms))), wrap: times } : { kind: "elapsed", value: clock(item ? spent(item, now) : 0), wrap: times }) : undefined}
          // It keeps its place when there is nothing to stop, so the tools beside it never move.
          pause={cur ? { paused: s.held, label: s.held ? "Start the clock" : "Stop the clock", onToggle: () => send({ k: "hold", on: !s.held }), disabled: !item || item.sent || s.phase !== "live" } : undefined}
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
            {/* What this question needs next. It opens and closes toward the middle, so what follows stays put. */}
            <div className="q-moves">
              {item && !item.sent && (
                <Menu label="Said aloud" title={`Record an answer ${name} said aloud`} align="end" size="live-said" open={open === "said"} set={(on) => setOpen(on ? "said" : "")}>
                  <p>Submits it as {name}’s answer</p>
                  <div className="live-letters">{"ABCDE".split("").map((x) => <button key={x} type="button" aria-label={`${name} said ${x}`} onClick={() => { send({ k: "said", l: x }); setOpen(""); }}>{x}</button>)}</div>
                </Menu>
              )}
              {item?.sent && <>
                <button type="button" className="live-word" onClick={() => send({ k: "again" })}>Try again</button>
                <button type="button" className="q-pill live-reveal" data-main={!item.shown} onClick={() => send(!item.shown ? { k: "show", on: true } : !item.why && explains ? { k: "why", on: true } : { k: "show", on: false })}>
                  {!item.shown ? "Show answer" : !item.why && explains ? "Show explanations" : "Hide answer"}
                </button>
              </>}
            </div>
            <div className="live-kit" role="group" aria-label={`Put on ${name}’s screen`}>
              <Menu label="Cards" on={!!s.card} title={`Put a card on ${name}’s screen`} align="end" size="live-pick" open={open === "cards"} set={(on) => setOpen(on ? "cards" : "")}><CardList state={s} queue={s.queue} onSend={go} onQueue={setQueue} /></Menu>
              <button type="button" className="live-word" aria-pressed={s.board} disabled={!live.ready} onClick={() => send({ k: "board", on: !s.board })}>Whiteboard</button>
              <Menu label={<>Questions{s.queue.length > 0 && <small>{s.queue.length}</small>}</>} title={`Put a question on ${name}’s screen`} align="end" size="live-pick" open={open === "next"} set={(on) => setOpen(on ? "next" : "")}><QuestionList state={s} queue={s.queue} onSend={go} onQueue={setQueue} /></Menu>
            </div>
            {/* With nothing lined up it opens the list, so it is always the way on. */}
            <button type="button" className="q-pill live-next" data-main={live.ready && (!item || item.shown)} disabled={!live.ready} onClick={() => (next ? go(next) : setOpen("next"))} title={next ? nameOf(next) : undefined}>{next ? `Next ${cardIn(next) ? "card" : "question"}` : "Choose next"}</button>
          </footer>
        }
      >
        {(item ?? early) && q ? (
          <LiveQuestion asked={q} item={(item ?? early)!} side="t" name={name} send={send} tool={tool} setTool={setTool} wire={wire} size={size} search={search} locked notes={notes}>
            {s.card && <CardPanel key={s.card} state={s} send={send} side="t" name={name} />}
            {s.board && <BoardPanel state={s} side="t" send={send} wire={board} peer={name} />}
          </LiveQuestion>
        ) : (
          <div className="live-box" data-empty={!!cur}>
            {s.card ? <CardPanel key={s.card} state={s} send={send} side="t" name={name} alone={!item} />
              : s.board ? <BoardPanel state={s} side="t" send={send} wire={board} peer={name} alone />
              : cur || coming ? <p className="live-load" role="status">{loading ? "Loading the question…" : cur ? "This question did not load. Choose another one." : "Opening the session…"}</p>
              : <div className="live-nothing"><h2>Nothing is on {name}’s screen</h2><p>Choose a question or a card below, or open the whiteboard.</p></div>}
          </div>
        )}
      </QuestionScreen>
      <AlertDialog open={ending} onOpenChange={setEnding}>
        <AlertDialogContent className={cn(skin, "live-dialog")}>
          <AlertDialogHeader><AlertDialogTitle>End this live session?</AlertDialogTitle><AlertDialogDescription className="live-soft">It closes on {name}’s screen too. Everything {name} did is saved.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel className="q-pill">Keep going</AlertDialogCancel><AlertDialogAction className="q-pill" data-main="true" onClick={() => send({ k: "end" })}>End session</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
