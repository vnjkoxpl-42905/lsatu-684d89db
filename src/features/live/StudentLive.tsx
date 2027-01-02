import * as React from "react";
import { Check } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import QuestionScreen from "@/components/drill/question/QuestionScreen";
import QuestionTopBar from "@/components/drill/question/QuestionTopBar";
import { useAuth } from "@/contexts/AuthContext";
import { BoardPanel, useBoardReady } from "./BoardPanel";
import { CardPanel } from "./CardPanel";
import { DrawTools } from "./DrawTools";
import { isDraw, type Tool } from "./Ink";
import { LiveQuestion } from "./LiveQuestion";
import { clock, left, spent } from "./model";
import { LivePage, Wait, nameOf, useChoiceNotes } from "./parts";
import { passageOf } from "./rc";
import { useAsked } from "./useAsked";
import { useLive, useMyLive, useTick, useWire } from "./useLive";
import "./live.css";

/** lsatprep.study/live: the signed-in student's own session, whenever there is one. */
export default function StudentLive() {
  const { user } = useAuth();
  const mine = useMyLive(user?.id ?? null);
  // The Join button says which session, so the page need not ask first. The database still decides whether it is theirs.
  const [params, setParams] = useSearchParams(), told = params.get("s");
  React.useEffect(() => { if (told) setParams({}, { replace: true }); }, [told, setParams]);
  // Once in, stay on that session until the page says it ended.
  const [id, setId] = React.useState<string | null>(told), [inside, setInside] = React.useState(false);
  React.useEffect(() => { if (mine && mine.id !== id) setId(mine.id); else if (mine === null && id && !inside) setId(null); }, [mine, id, inside]);
  if (id) return <Room key={id} id={id} onIn={setInside} />;
  if (mine === undefined) return <Wait>Opening your session…</Wait>;
  return <LivePage className="live-still"><h1>No live session right now</h1><p>Keep this page open. Your session opens here when Joshua starts it.</p></LivePage>;
}

function Room({ id, onIn }: { id: string; onIn: (on: boolean) => void }) {
  const live = useLive(id, "s"), { state: s, send } = live, { wire, board, up } = useWire(id, "s");
  const [tool, setTool] = React.useState<Tool>("none"), [search, setSearch] = React.useState(""), [size, setSize] = React.useState(1);
  const item = s.cur ? s.items[s.cur] : null;
  const now = useTick(live.now, !!item && item.since !== null);
  const { asked: q, loading } = useAsked(s.cur), passage = passageOf(s.cur);
  const notes = useChoiceNotes(q?.lr, !!item?.why);

  useBoardReady(live.ready);

  // Opening the page is joining.
  const waiting = live.ready && s.phase === "waiting";
  React.useEffect(() => { if (waiting) send({ k: "join" }); }, [waiting, send]);
  React.useEffect(() => { setSearch(""); setTool("none"); }, [passage ?? s.cur]);
  React.useEffect(() => { onIn(live.ready); return () => onIn(false); }, [live.ready, onIn]);
  // One quiet page from Join to the first question, not three.
  const arrived = React.useRef(false);
  if (q || s.card || s.board) arrived.current = true;

  const lost = "Connection lost. Keep working. Everything you do is kept and sent when you’re back.", net = !live.online && <p className="live-net" role="status">{lost}</p>;
  if (s.phase === "ended") return <LivePage className="live-still"><h1>Session ended</h1><p>{s.order.length ? `You worked through ${s.order.length} ${s.order.length === 1 ? "question" : "questions"} with Joshua. ` : ""}Your work from today is saved.</p><p><a className="q-pill" href="/classroom">Go to Classroom</a></p></LivePage>;
  if (!live.ready && net) return <LivePage className="live-still">{net}</LivePage>;
  if (!live.ready || (item && loading && !arrived.current)) return <Wait>Opening your session…</Wait>;
  if (!item && !s.card && !s.board) return <>{net}<LivePage className="live-still"><h1>You’re in</h1><p>Joshua is choosing the first question. It opens here.</p>{live.peer && <p className="live-here"><i data-on="true" aria-hidden />Joshua is here</p>}</LivePage></>;

  const l = item && left(item, now), over = l !== null && l !== undefined && l < 0;
  // In the footer, because a bar above the page would move the words under a stroke being drawn.
  const status = !live.online ? lost : !item ? "" : item.sent ? "" : s.held ? "The clock is stopped." : over ? "Time is up. Keep going until Joshua stops you." : "";
  return (
    <div className="live-app" data-stopped={!!item && !item.sent && s.held}>
      <QuestionScreen
        subject={passage ? "rc" : "lr"}
        top={<QuestionTopBar
          crumbs={[{ label: s.cur ? q?.title ?? nameOf(s.cur) : "Live session" }]} mode={isDraw(tool) ? "none" : tool} setMode={setTool} search={search} setSearch={setSearch} fontScale={size} setFontScale={setSize} more={[]} extraTools={<DrawTools side="s" tool={tool} setTool={setTool} lit={[]} send={send} points={up} disabled={!item} />} toolsDisabled={!item}
          clock={item ? (l !== null ? { kind: "remaining", label: "Time remaining", value: over ? `+${clock(-l)}` : clock(l), over, left: Math.max(0, Math.min(1, l / (item.limit!.of ?? item.limit!.ms))) } : { kind: "elapsed", value: clock(spent(item, now)) }) : undefined}
        />}
        foot={
          <footer className="q-foot live-foot">
            <span className="live-here"><i data-on={live.online && live.peer} aria-hidden />{!live.online ? "Reconnecting" : live.peer ? "Joshua is here" : "Waiting for Joshua"}</span>
            <span className="live-status" role="status">{status}</span>
            {/* A card or the whiteboard covers the choices, so there is nothing to submit until it closes. */}
            <span className="live-turn">{item && !s.card && !s.board && (item.sent
              ? <span className="live-sent" role="status"><Check size={17} strokeWidth={2.4} aria-hidden />Submitted</span>
              : <button type="button" className="q-pill" data-main="true" disabled={!item.pick || s.held} onClick={() => send({ k: "send" })}>Submit</button>)}</span>
          </footer>
        }
      >
        {item && q ? (
          <LiveQuestion asked={q} item={item} side="s" name="Your answer" send={send} tool={tool} setTool={setTool} wire={wire} size={size} search={search} locked={item.sent || s.held} notes={notes}>
            {s.card && <CardPanel key={s.card} state={s} send={send} side="s" name="" />}
            {s.board && <BoardPanel state={s} side="s" send={send} wire={board} peer="Joshua" />}
          </LiveQuestion>
        ) : (
          <div className="live-box" data-empty={!!item}>
            {s.card ? <CardPanel key={s.card} state={s} send={send} side="s" name="" alone={!item} />
              : s.board ? <BoardPanel state={s} side="s" send={send} wire={board} peer="Joshua" alone />
              : <p className="live-load" role="status">{item && !loading ? "This question did not load. Refresh the page." : "Loading the question…"}</p>}
          </div>
        )}
      </QuestionScreen>
    </div>
  );
}
