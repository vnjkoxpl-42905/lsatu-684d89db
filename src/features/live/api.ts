import { supabase } from "@/integrations/supabase/client";
import { Refused, type Row, type Transport } from "./sync";

export interface LiveSessionRow { id: string; status: "waiting" | "live" | "ended"; created_at: string; joined_at: string | null; ended_at: string | null }

// These are not in the generated types until the migration is live.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

async function call<T>(fn: string, args: object = {}): Promise<T> {
  // Give up on a call that hangs. AbortSignal.timeout is missing in older Safari.
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 8000);
  const { data, error } = await db.rpc(fn, args).abortSignal(stop.signal).then((r) => { clearTimeout(timer); return r; });
  if (!error) return data as T;
  // Only a rule of the database is a refusal. A timeout, a busy server, a lost connection or an expired sign-in is worth trying again.
  throw /^((22|23|42|P0)[0-9A-Z]{3}|55000)$/.test(error.code ?? "") ? new Refused(error.message, error.code) : new Error(error.message);
}

export const startLive = (studentId: string) => call<string>("live_start", { p_student: studentId });
export const myLive = () => call<{ id: string; status: string } | null>("live_mine");
export const liveTransport = (id: string): Transport => ({
  act: (events) => call("live_act", { p_session: id, p_events: events }),
  state: (after) => call("live_state", { p_session: id, p_after: after }),
});

/** Teacher only: the tables are closed to students. */
export async function liveSessionsFor(studentId: string, teacherId: string): Promise<LiveSessionRow[]> {
  const { data, error } = await db.from("live_sessions").select("id,status,created_at,joined_at,ended_at").eq("student_id", studentId).eq("teacher_id", teacherId).order("created_at", { ascending: false });
  if (error) throw error;
  return data;
}
/** Only available with the separate 0065 proposal. No student ID is accepted. */
export const accountLiveHistory = () => call<LiveSessionRow[]>("live_history");

export async function liveRecord(id: string): Promise<Row[]> {
  return (await call<{ rows: Row[] }>("live_state", { p_session: id, p_after: 0 })).rows;
}
