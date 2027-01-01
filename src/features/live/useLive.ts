import * as React from "react";
import { supabase } from "@/integrations/supabase/client";
import { liveTransport, myLive } from "./api";
import { liveActiveFallbackMs, livePendingPollMs, livePollDelay, lookout } from "./lookout";
import { START, type Action, type Side } from "./model";
import { LiveSync, type Row, type View } from "./sync";
import { FinishCheck, type SaveMessage } from "./finish";
import { Wire, type BoardFlash, type Flash } from "./wire";

export interface Live extends View { send: (e: Action) => void; sendBound: (e: Action, target: ReturnType<LiveSync["capture"]>) => void; capture: () => ReturnType<LiveSync["capture"]>; drain: () => Promise<void>; now: () => number; peer: boolean; peerTabs: number; unsaved: (cid: string) => Action | undefined; retry: (cid: string) => void; discard: (cid: string) => void }

/** One laptop's end of a live session. */
export function useLive(id: string | null, side: Side): Live {
  const [view, setView] = React.useState<View>({ state: START, ready: false, online: true, waiting: 0, ending: false, errors: [] });
  const [peerTabs, setPeerTabs] = React.useState(0);
  const [viewerId, setViewerId] = React.useState<string | null>(null);
  const sync = React.useRef<LiveSync | null>(null);

  React.useEffect(() => {
    let gone = false;
    void supabase.auth.getUser().then(({ data }) => { if (!gone) setViewerId(data.user?.id ?? null); }).catch(() => { if (!gone) setViewerId(null); });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setViewerId(session?.user.id ?? null));
    return () => { gone = true; data.subscription.unsubscribe(); };
  }, []);

  React.useEffect(() => {
    setView({ state: START, ready: false, online: true, waiting: 0, ending: false, errors: [] });
    if (!id || !viewerId) return;
    let s: LiveSync | null = null;
    let joined = false, gone = false;
    const channel = supabase.channel(`live:${id}`, { config: { private: true, presence: { key: side } } });
    const here = () => setPeerTabs(channel.presenceState()[side === "t" ? "s" : "t"]?.length ?? 0);
    channel
      .on("broadcast", { event: "rows" }, ({ payload }) => {
        const rows = payload.rows as Row[];
        // His private actions are blanked in the broadcast, so he reads those back from the database.
        const plain = side === "t" ? rows.filter((r) => r.body.k !== "private") : rows;
        s?.receive(plain);
        if (plain.length < rows.length) void s?.pull();
      })
      .on("presence", { event: "sync" }, here);
    {
      if (gone) return;
      s = new LiveSync(liveTransport(id), side, setView, `live:${viewerId}:${id}:${side}`);
      sync.current = s;
      void s.pull();
      void supabase.realtime.setAuth().then(() => {
        if (gone) return;
        channel.subscribe((status) => {
          joined = status === "SUBSCRIBED";
          if (joined) { void channel.track({}); s?.wake(); } else { setPeerTabs(0); s?.wake(); }
        });
      }, () => { joined = false; s?.wake(); });
    }

    const wake = () => { if (document.visibilityState === "visible") s?.wake(); };
    // A missed broadcast needs a 10 second catch-up while this session is open. Pending work and a lost channel retry faster.
    let beat = 0;
    const timer = setInterval(() => { if (document.visibilityState !== "visible") return; beat += 1; if (!joined || s?.pending || beat % (liveActiveFallbackMs / livePendingPollMs) === 0) void s?.pull(); }, livePendingPollMs);
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    return () => {
      gone = true; s?.stop(); sync.current = null;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      void supabase.removeChannel(channel);
    };
  }, [id, side, viewerId]);

  const send = React.useCallback((e: Action) => sync.current?.send(e), []);
  const { cur, instanceId, attemptId, card, cardInstanceId } = view.state;
  const capture = React.useCallback(() => ({ qid: cur ?? undefined, instanceId, attemptId, cardId: card ?? undefined, cardInstanceId }), [cur, instanceId, attemptId, card, cardInstanceId]);
  const sendBound = React.useCallback((e: Action, binding: ReturnType<LiveSync["capture"]>) => sync.current?.sendBound(e, binding), []);
  const unsaved = React.useCallback((cid: string) => sync.current?.unsaved(cid), []);
  const retry = React.useCallback((cid: string) => sync.current?.retry(cid), []), discard = React.useCallback((cid: string) => sync.current?.discard(cid), []);
  const drain = React.useCallback(() => sync.current?.drain() ?? Promise.resolve(), []);
  const now = React.useCallback(() => sync.current?.now() ?? Date.now(), []);
  return { ...view, send, sendBound, capture, drain, retry, discard, unsaved, now, peerTabs, peer: peerTabs > 0 };
}

/** The unsaved side of a session: pointing, and strokes as they are drawn. Without it, each mark still arrives once it is finished. */
export function useWire(id: string, side: Side) {
  const wire = React.useMemo(() => new Wire(), []), board = React.useMemo(() => new Wire<BoardFlash>(), []);
  const [up, setUp] = React.useState(false);
  const finish = React.useMemo(() => new FinishCheck(), []);
  React.useEffect(() => {
    let gone = false;
    const channel = supabase.channel(`ink:${id}`, { config: { private: true, broadcast: { self: false } } })
      .on("broadcast", { event: "ink" }, ({ payload }) => { if (payload.by !== side) wire.hear(payload as Flash); })
      .on("broadcast", { event: "save-check" }, ({ payload }) => void finish.hear(side, payload as SaveMessage))
      .on("broadcast", { event: "board" }, ({ payload }) => { if (payload.by !== side) board.hear(payload as BoardFlash); });
    void supabase.realtime.setAuth().then(() => {
      if (gone) return;
      channel.subscribe((status) => {
        const on = status === "SUBSCRIBED";
        wire.push = on ? (f) => void channel.send({ type: "broadcast", event: "ink", payload: { ...f, by: side } }) : null;
        board.push = on ? (f) => void channel.send({ type: "broadcast", event: "board", payload: { ...f, by: side } }) : null;
        finish.push = on ? (payload) => { void channel.send({ type: "broadcast", event: "save-check", payload }); } : undefined;
        if (!gone) setUp(on);
      });
    }).catch(() => { if (!gone) setUp(false); });
    return () => { gone = true; wire.stop(); board.stop(); finish.stop(); void supabase.removeChannel(channel); };
  }, [id, side, wire, board, finish]);
  return { wire, board, up, finish };
}

/** The signed-in student's open session, if there is one. `undefined` until the first answer. */
export function useMyLive(userId: string | null, waitingPage = false) {
  const [mine, setMine] = React.useState<{ id: string; status: string } | null | undefined>(undefined);
  React.useEffect(() => {
    setMine(undefined);
    if (!userId) return;
    let gone = false, healthy = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let watch: ReturnType<typeof lookout<{ id: string; status: string } | null>> | null = null;
    const enabled = () => !gone && document.visibilityState === "visible";
    const found = (answer: { id: string; status: string } | null) => {
      setMine(answer); clearTimeout(timer);
      timer = setTimeout(() => watch?.look(), livePollDelay(healthy, waitingPage));
    };
    watch = lookout(myLive, found, enabled);
    const look = () => { if (enabled()) { clearTimeout(timer); watch?.look(); } };
    const channel = supabase.channel(`user:${userId}`, { config: { private: true } }).on("broadcast", { event: "live" }, look);
    void supabase.realtime.setAuth().then(() => { if (!gone) channel.subscribe((status) => { healthy = status === "SUBSCRIBED"; look(); }); }).catch(() => { healthy = false; look(); });
    look();
    document.addEventListener("visibilitychange", look);
    window.addEventListener("online", look);
    return () => { gone = true; watch?.stop(); clearTimeout(timer); document.removeEventListener("visibilitychange", look); window.removeEventListener("online", look); void supabase.removeChannel(channel); };
  }, [userId, waitingPage]);
  return mine;
}

/** The time by the session's clock, redrawn while a clock is running. */
export function useTick(now: () => number, on: boolean) {
  const [, redraw] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    if (!on) return;
    const t = setInterval(redraw, 250);
    return () => clearInterval(t);
  }, [on]);
  return now();
}
