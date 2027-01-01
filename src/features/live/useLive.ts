import * as React from "react";
import { supabase } from "@/integrations/supabase/client";
import { liveTransport, myLive } from "./api";
import { lookout } from "./lookout";
import { START, type Action, type Side } from "./model";
import { LiveSync, type Row, type View } from "./sync";
import { Wire, type BoardFlash, type Flash } from "./wire";

export interface Live extends View { send: (e: Action) => void; now: () => number; peer: boolean }

/** One laptop's end of a live session. */
export function useLive(id: string | null, side: Side): Live {
  const [view, setView] = React.useState<View>({ state: START, ready: false, online: true, waiting: 0 });
  const [peer, setPeer] = React.useState(false);
  const sync = React.useRef<LiveSync | null>(null);

  React.useEffect(() => {
    if (!id) return;
    const s = new LiveSync(liveTransport(id), side, setView, `live:${id}:${side}`);
    sync.current = s;
    let joined = false, gone = false;
    const channel = supabase.channel(`live:${id}`, { config: { private: true, presence: { key: side } } });
    const here = () => setPeer((side === "t" ? "s" : "t") in channel.presenceState());
    channel
      .on("broadcast", { event: "rows" }, ({ payload }) => {
        const rows = payload.rows as Row[];
        // His private actions are blanked in the broadcast, so he reads those back from the database.
        const plain = side === "t" ? rows.filter((r) => r.body.k !== "private") : rows;
        s.receive(plain);
        if (plain.length < rows.length) void s.pull();
      })
      .on("presence", { event: "sync" }, here);
    void supabase.realtime.setAuth().then(() => {
      if (gone) return;
      channel.subscribe((status) => {
        joined = status === "SUBSCRIBED";
        if (joined) { void channel.track({}); s.wake(); } else setPeer(false);
      });
    });

    const wake = () => { if (document.visibilityState === "visible") s.wake(); };
    void s.pull();
    // Broadcasts can be missed, and a browser may drop the connection behind Meet. Without it this still works, only slower.
    let beat = 0;
    const timer = setInterval(() => { beat += 1; if (!joined || beat % 4 === 0) void s.pull(); }, 2500);
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    return () => {
      gone = true; s.stop(); sync.current = null;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      void supabase.removeChannel(channel);
    };
  }, [id, side]);

  const send = React.useCallback((e: Action) => sync.current?.send(e), []);
  const now = React.useCallback(() => sync.current?.now() ?? Date.now(), []);
  return { ...view, send, now, peer };
}

/** The unsaved side of a session: pointing, and strokes as they are drawn. Without it, each mark still arrives once it is finished. */
export function useWire(id: string, side: Side) {
  const wire = React.useMemo(() => new Wire(), []), board = React.useMemo(() => new Wire<BoardFlash>(), []);
  const [up, setUp] = React.useState(false);
  React.useEffect(() => {
    let gone = false;
    const channel = supabase.channel(`ink:${id}`, { config: { private: true, broadcast: { self: false } } })
      .on("broadcast", { event: "ink" }, ({ payload }) => { if (payload.by !== side) wire.hear(payload as Flash); })
      .on("broadcast", { event: "board" }, ({ payload }) => { if (payload.by !== side) board.hear(payload as BoardFlash); });
    void supabase.realtime.setAuth().then(() => {
      if (gone) return;
      channel.subscribe((status) => {
        const on = status === "SUBSCRIBED";
        wire.push = on ? (f) => void channel.send({ type: "broadcast", event: "ink", payload: { ...f, by: side } }) : null;
        board.push = on ? (f) => void channel.send({ type: "broadcast", event: "board", payload: { ...f, by: side } }) : null;
        if (!gone) setUp(on);
      });
    });
    return () => { gone = true; wire.stop(); board.stop(); void supabase.removeChannel(channel); };
  }, [id, side, wire, board]);
  return { wire, board, up };
}

/** The signed-in student's open session, if there is one. `undefined` until the first answer. */
export function useMyLive(userId: string | null) {
  const [mine, setMine] = React.useState<{ id: string; status: string } | null | undefined>(undefined);
  React.useEffect(() => {
    setMine(undefined);
    if (!userId) return;
    let gone = false;
    const watch = lookout(myLive, setMine);
    const look = () => { if (document.visibilityState === "visible") watch.look(); };
    const channel = supabase.channel(`user:${userId}`, { config: { private: true } }).on("broadcast", { event: "live" }, look);
    void supabase.realtime.setAuth().then(() => { if (!gone) channel.subscribe((status) => { if (status === "SUBSCRIBED") look(); }); });
    look();
    // The signal can be missed, so ask as well: he is waiting on the call.
    const timer = setInterval(look, 10_000);
    document.addEventListener("visibilitychange", look);
    return () => { gone = true; watch.stop(); clearInterval(timer); document.removeEventListener("visibilitychange", look); void supabase.removeChannel(channel); };
  }, [userId]);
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
