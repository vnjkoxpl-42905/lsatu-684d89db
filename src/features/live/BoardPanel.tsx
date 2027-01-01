import * as React from "react";
import { safeLazy } from "@/lib/safeLazy";
import type { Action, Side, State } from "./model";
import type { BoardFlash, Wire } from "./wire";

const load = () => import("./Whiteboard");
const Whiteboard = safeLazy(load);

interface Props { state: State; side: Side; send: (e: Action) => void; wire: Wire<BoardFlash>; peer: string; title: string; alone?: boolean }

/** The whiteboard, over the choices. It is a large download, so it comes only to a live session. */
export function BoardPanel({ state: s, alone = false, ...rest }: Props) {
  return (
    <React.Suspense fallback={<section className="live-side live-board" aria-label="Whiteboard" data-full={s.wide || alone}><p className="live-load" role="status">Opening the whiteboard…</p></section>}>
      <Whiteboard els={s.els} wide={s.wide} alone={alone} {...rest} />
    </React.Suspense>
  );
}

/** Fetch it once the session is open, so it is there when he opens it. */
export function useBoardReady(ready: boolean) {
  React.useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => void load().catch(() => {}), 2000);
    return () => clearTimeout(t);
  }, [ready]);
}
