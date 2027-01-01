import * as React from "react";
import type { Action } from "./model";
import type { Live } from "./useLive";
import "./recovery.css";

const names: Partial<Record<Action["k"], string>> = {
  els: "Whiteboard change", ink: "Mark", note: "Private note", reply: "Card reply",
  own: "Example", send: "Answer", pick: "Choice", out: "Cross-out", queue: "Line-up",
  end: "End session", join: "Join session", flag: "Flag",
};

function keepCopy(action: Action) {
  const text = "text" in action && typeof action.text === "string" ? action.text : JSON.stringify(action, null, 2);
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "unsaved-session-work.txt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/** Only this person's rejected changes are recoverable on this tab. */
export function SaveStatus({ live, floating = false }: { live: Live; floating?: boolean }) {
  const [confirm, setConfirm] = React.useState("");
  const issues = live.errors.filter((error) => error.cid !== "read" &&
    (error.cid !== "storage" || live.waiting > 0 || !live.online));
  if (!issues.length) return null;
  return (
    <div className="live-recovery" data-floating={floating} role="alert">
      {issues.map((error) => {
        if (error.action === "read") return null;
        if (error.action === "storage") return <p key={error.cid}>Keep this tab open until your work saves. <button type="button" onClick={() => live.retry(error.cid)}>Try again</button></p>;
        const work = live.unsaved(error.cid);
        return (
          <div key={error.cid}>
            <span>{names[error.action] ?? "Change"} {error.reason === "too-large" ? "is too large to save." : "was not saved."}</span>
            {error.recoverable && live.state.phase !== "ended" && <button type="button" onClick={() => live.retry(error.cid)}>Try again</button>}
            {work && <button type="button" onClick={() => keepCopy(work)}>Download a copy</button>}
            {confirm !== error.cid ? <button type="button" onClick={() => setConfirm(error.cid)}>Discard…</button>
              : <><span>Remove this unsaved change?</span><button type="button" onClick={() => setConfirm("")}>Keep it</button>
                <button type="button" onClick={() => { live.discard(error.cid); setConfirm(""); }}>Discard change</button></>}
          </div>
        );
      })}
    </div>
  );
}
