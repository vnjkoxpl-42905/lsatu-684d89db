import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { ChevronDown } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/contexts/ThemeContext";
import { QuestionBankProvider } from "@/contexts/QuestionBankContext";
import { liveRecord, liveSessionsFor } from "./api";
import { LiveRecord } from "./LiveRecord";
import { replay } from "./sync";

/** The Live sessions part of a student's Work page. Draws nothing until there has been one. */
export default function DossierLive({ studentId, name }: { studentId: string; name: string }) {
  const teacherId = useAuth().user?.id;
  const { data, isError, refetch } = useQuery({
    queryKey: ["live-sessions", studentId, teacherId],
    enabled: !!teacherId,
    queryFn: () => liveSessionsFor(studentId, teacherId!),
  });
  const [open, setOpen] = React.useState("");
  const done = data?.filter((s) => s.joined_at) ?? [];
  if (isError && !done.length) return <p role="alert" className="px-4 py-2 text-sm">Live sessions did not load. <button className="underline" type="button" onClick={() => void refetch()}>Try again</button></p>;
  if (!done.length || !teacherId) return null;
  return (
    <section aria-label="Live sessions" className="space-y-2 px-4 py-2">
      <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Live sessions</h2>
      <ul className="space-y-1.5">
        {done.map((s) => (
          <li key={s.id} className="rounded-lg border border-border/40 bg-card/40">
            <button type="button" className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm" aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? "" : s.id)}>
              <span className="font-medium">{format(new Date(s.joined_at!), "EEE, MMM d, h:mm a")}</span>
              <span className="flex items-center gap-2 text-xs text-muted-foreground">{s.status === "ended" ? `${Math.max(1, Math.round((+new Date(s.ended_at!) - +new Date(s.joined_at!)) / 60_000))} min` : "Still open"}<ChevronDown className="h-3.5 w-3.5" aria-hidden /></span>
            </button>
            {open === s.id && <QuestionBankProvider><Saved id={s.id} studentId={studentId} teacherId={teacherId} name={name} board={s.status === "ended" ? `/teacher/whiteboard?student=${studentId}&session=${s.id}` : undefined} /></QuestionBankProvider>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Saved({ id, studentId, teacherId, name, board }: { id: string; studentId: string; teacherId: string; name: string; board?: string }) {
  const { theme } = useTheme();
  const { data, isError, refetch } = useQuery({ queryKey: ["live-record", id, teacherId], queryFn: async () => replay(await liveRecord(id)) });
  if (isError) return <p role="alert" className="px-3 pb-3 text-xs text-destructive">This session did not load. <button type="button" className="underline" onClick={() => void refetch()}>Try again</button></p>;
  return data ? <div className={theme === "dark" ? "live-page live-in dark" : "live-page live-in"}><LiveRecord key={id} state={data} sessionId={id} studentId={studentId} name={name} board={board} /></div> : <p role="status" className="px-3 pb-3 text-xs text-muted-foreground">Loading…</p>;
}
