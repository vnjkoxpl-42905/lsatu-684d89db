import * as React from "react";
import { safeLazy } from "@/lib/safeLazy";
import type { Action, Side, State } from "./model";
import type { BoardFlash, Wire } from "./wire";

/** Once it is here it is used at once. A lazy one waits up to half a second behind its loading line, even then. */
let here: typeof import("./Whiteboard").default | null = null;
const load = () => import("./Whiteboard").then((m) => { here = m.default; return m; });
const Later = safeLazy(load);

interface Props { state: State; side: Side; send: (e: Action) => void; wire: Wire<BoardFlash>; peer: string; alone?: boolean; onFlushReady?: (flush: (() => void) | null) => void }

/** The whiteboard, over the choices. It is a large download, so it comes only to a live session. */
export function BoardPanel({ state: s, alone = false, ...rest }: Props) {
  const [Whiteboard] = React.useState(() => here ?? Later);
  return (
    <React.Suspense fallback={<section className="live-side live-board" aria-label="Whiteboard" data-full={s.wide || alone}><header><p>Whiteboard</p></header><p className="live-load" role="status">Opening the whiteboard…</p></section>}>
      <Whiteboard els={s.els} wide={s.wide} alone={alone} {...rest} />
    </React.Suspense>
  );
}

/** Fetch it once the session is open, so it is there when he opens it. */
export function useBoardReady(ready: boolean) {
  React.useEffect(() => {
    if (!ready) return;
    const go = () => void load().catch(() => {});
    // When the page has nothing else to do. Safari has no way to ask.
    if (!window.requestIdleCallback) { const t = setTimeout(go, 1000); return () => clearTimeout(t); }
    const t = requestIdleCallback(go, { timeout: 2000 });
    return () => cancelIdleCallback(t);
  }, [ready]);
}
