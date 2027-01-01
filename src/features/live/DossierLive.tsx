import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { ChevronDown } from "lucide-react";
import { QuestionBankProvider } from "@/contexts/QuestionBankContext";
import { liveRecord, liveSessionsFor } from "./api";
import { LiveRecord } from "./LiveRecord";
import { replay } from "./sync";

/** The Live sessions part of a student's Work page. Draws nothing until there has been one. */
export default function DossierLive({ studentId, name }: { studentId: string; name: string }) {
  const { data } = useQuery({ queryKey: ["live-sessions", studentId], queryFn: () => liveSessionsFor(studentId) });
  const [open, setOpen] = React.useState("");
  const done = data?.filter((s) => s.joined_at) ?? [];
  if (!done.length) return null;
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
            {open === s.id && <QuestionBankProvider><Saved id={s.id} name={name} board={s.status === "ended" ? `/teacher/whiteboard?student=${studentId}&session=${s.id}` : undefined} /></QuestionBankProvider>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Saved({ id, name, board }: { id: string; name: string; board?: string }) {
  const { data, isError, refetch } = useQuery({ queryKey: ["live-record", id], queryFn: async () => replay(await liveRecord(id)) });
  if (isError) return <p role="alert" className="px-3 pb-3 text-xs text-destructive">This session did not load. <button type="button" className="underline" onClick={() => void refetch()}>Try again</button></p>;
  return data ? <div className="live-page live-in"><LiveRecord state={data} name={name} board={board} /></div> : <p role="status" className="px-3 pb-3 text-xs text-muted-foreground">Loading…</p>;
}
