import * as React from "react";
import QuestionScreen from "@/components/drill/question/QuestionScreen";
import QuestionTopBar from "@/components/drill/question/QuestionTopBar";
import { useAuth } from "@/contexts/AuthContext";
import { useQuestionBank } from "@/contexts/QuestionBankContext";
import { questionBank } from "@/lib/questionLoader";
import { BoardPanel, useBoardReady } from "./BoardPanel";
import { CardPanel } from "./CardPanel";
import { DrawTools } from "./DrawTools";
import { isDraw, type Tool } from "./Ink";
import { LiveQuestion } from "./LiveQuestion";
import { clock, left, spent } from "./model";
import { LivePage, titleOf, useChoiceNotes } from "./parts";
import { useLive, useMyLive, useTick, useWire } from "./useLive";
import "./live.css";

/** lsatprep.study/live: the signed-in student's own session, whenever there is one. */
export default function StudentLive() {
  const { user } = useAuth();
  const mine = useMyLive(user?.id ?? null);
  // Once in, stay on that session until the page says it ended.
  const [id, setId] = React.useState<string | null>(null);
  React.useEffect(() => { if (mine && mine.id !== id) setId(mine.id); }, [mine, id]);
  if (id) return <Room key={id} id={id} />;
  return (
    <LivePage className="live-still">
      {mine === undefined ? <p role="status">Looking for your session…</p> : <><h1>No live session right now</h1><p>Keep this page open. Your session opens here when Joshua starts it.</p></>}
    </LivePage>
  );
}

function Room({ id }: { id: string }) {
  const live = useLive(id, "s"), { state: s, send } = live, { wire, board, up } = useWire(id, "s");
  const { isLoading, error } = useQuestionBank();
  const [tool, setTool] = React.useState<Tool>("none"), [search, setSearch] = React.useState(""), [size, setSize] = React.useState(1);
  const item = s.cur ? s.items[s.cur] : null;
  const now = useTick(live.now, !!item && item.since !== null);
  const q = item && !isLoading ? questionBank.getQuestion(item.qid) : undefined;
  const notes = useChoiceNotes(q, !!item?.why);

  useBoardReady(live.ready);

  // Opening the page is joining.
  const waiting = live.ready && s.phase === "waiting";
  React.useEffect(() => { if (waiting) send({ k: "join" }); }, [waiting, send]);
  React.useEffect(() => { setSearch(""); setTool("none"); }, [s.cur]);

  const net = !live.online && <p className="live-net" role="status">Connection lost. Keep working. Everything you do is kept and sent when you’re back.</p>;
  if (s.phase === "ended") return <LivePage className="live-still"><h1>Session ended</h1><p>Your work from today is saved.</p><p><a className="q-pill" href="/classroom">Go to Classroom</a></p></LivePage>;
  if (!live.ready) return <LivePage className="live-still">{net || <p role="status">Opening your session…</p>}</LivePage>;
  if (!item && !s.card && !s.board) return <>{net}<LivePage className="live-still"><h1>You’re in</h1><p>Joshua is choosing the first question. It opens here.</p></LivePage></>;

  const l = item && left(item, now), over = l !== null && l !== undefined && l < 0;
  const status = !item ? "" : item.sent ? (item.shown ? "" : "Answer sent") : s.held ? "The clock is stopped." : over ? "Time is up. Keep going until Joshua stops you." : "";
  return (
    <div className="live-app">
      {net}
      <QuestionScreen
        top={<QuestionTopBar
          crumbs={[{ label: q ? titleOf(q) : "Live session" }]} mode={isDraw(tool) ? "none" : tool} setMode={setTool} search={search} setSearch={setSearch} fontScale={size} setFontScale={setSize} more={[]} extraTools={<DrawTools side="s" tool={tool} setTool={setTool} lit={[]} send={send} points={up} disabled={!item} />} toolsDisabled={!item}
          clock={item ? (l !== null ? { kind: "remaining", label: "Time remaining", value: over ? `+${clock(-l)}` : clock(l), over, left: Math.max(0, Math.min(1, l / item.limit!.ms)) } : { kind: "elapsed", value: clock(spent(item, now)) }) : undefined}
        />}
        foot={
          <footer className="q-foot live-foot">
            <span className="live-here"><i data-on={live.online && live.peer} aria-hidden />{!live.online ? "Reconnecting" : live.peer ? "Joshua is here" : "Waiting for Joshua"}</span>
            <span className="live-status" role="status">{status}</span>
            {item && <button type="button" className="q-pill" data-main="true" disabled={!item.pick || item.sent || s.held} onClick={() => send({ k: "send" })}>{item.sent ? "Submitted" : "Submit"}</button>}
          </footer>
        }
      >
        {item && q ? (
          <LiveQuestion question={q} number={s.order.indexOf(item.qid) + 1} item={item} side="s" name="Your answer" send={send} tool={tool} setTool={setTool} wire={wire} size={size} search={search} locked={item.sent || s.held} notes={notes}>
            {s.card && <CardPanel key={s.card} state={s} send={send} side="s" name="" />}
            {s.board && <BoardPanel state={s} side="s" send={send} wire={board} peer="Joshua" title={q.questionStem} />}
          </LiveQuestion>
        ) : (
          <div className="live-box">
            {s.card ? <CardPanel key={s.card} state={s} send={send} side="s" name="" alone={!item} />
              : s.board ? <BoardPanel state={s} side="s" send={send} wire={board} peer="Joshua" title="Whiteboard" alone />
              : <p className="live-load" role="status">{error || (!isLoading && item) ? "This question did not load. Refresh the page." : "Loading the question…"}</p>}
          </div>
        )}
      </QuestionScreen>
    </div>
  );
}
