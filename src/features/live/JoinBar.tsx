import * as React from "react";
import { useLocation } from "react-router-dom";
import { useTheme } from "@/contexts/ThemeContext";
import { cn } from "@/lib/utils";
import { useMyLive } from "./useLive";
import "./live.css";

/** Over whatever page the student has open. It opens the session in its own tab, so nothing they were doing is lost. */
export default function JoinBar({ userId }: { userId: string }) {
  const mine = useMyLive(userId);
  const dark = useTheme().theme === "dark";
  const { pathname } = useLocation();
  const id = mine?.id;
  // What the new tab needs is on its way while they reach for the button.
  React.useEffect(() => {
    if (!id) return;
    void import("./StudentLive").catch(() => {});
    void fetch("/data/_bank.generated.json", { cache: "force-cache" }).then((r) => r.blob()).catch(() => {});
  }, [id]);
  if (!mine || pathname === "/live") return null;
  return (
    <div className={cn("live-page live-join", dark && "dark")} role="status">
      <i aria-hidden />
      <p><b>Joshua is ready for you.</b> Your live session opens in a new tab.</p>
      <a className="live-go" href={`/live?s=${mine.id}`} target="_blank" rel="noopener">Join session</a>
    </div>
  );
}
