import { useCallback, useMemo, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useClassroomDestinationAcknowledgment } from '@/hooks/useClassroomDestinationAcknowledgment';
import { greetingFor, spell } from "@/components/classroom/home/homeModel";
import { useReadingProfile } from "../hooks/useReadingCenterData";
import { useDashboardPassages, useDashboardProgress, useDashboardSessions, useRecallDashboard } from "../hooks/useRecallDashboard";
import { readingDashboard, recordedTime } from "../lib/dashboard";
import { lrBooks, nextBooks, openingBook, rcBooks, speedBooks, type ShelfActivity, type ShelfBook } from "../lib/shelf";
import { RC_LIBRARY_PATH, RC_PROFILE_PATH, RC_RECALL_PATH, RC_RRC_PATH } from "../lib/routes";
import { RcTrainingProgress } from "../components/RcTrainingProgress";
import { useRcHistory } from "../rc-recall/useRcHistory";
import { Counts, Figure } from "../dashboard/Figure";
import { Shelf } from "../dashboard/Shelf";
import { WindowView } from "../dashboard/WindowView";
import "../dashboard/dashboard.css";

const START: { activity: ShelfActivity; to: string }[] = [
  { activity: "LR Training", to: RC_RRC_PATH }, { activity: "RC Training", to: RC_RECALL_PATH }, { activity: "Speed Reading", to: RC_LIBRARY_PATH },
];

const TONE: Record<ShelfActivity, string> = { "LR Training": "lr", "RC Training": "rc", "Speed Reading": "speed" };

/** A greeting uses a first name only when the profile holds a real one, never an email address. */
const firstName = (name: string | undefined) => (name && !name.includes("@") && name !== "Reader" ? name.trim().split(/\s+/)[0] : "");

/** One sentence on where things stand, counted from the books in view. */
function standing(books: ShelfBook[]): string {
  const latest = openingBook(books), open = books.filter(b => b.unfinished).length;
  if (!latest) return "";
  if (!open) return `${latest.title} is your latest work.`;
  if (open === 1) return `${latest.title} is unfinished. Pick it up where you left off.`;
  const count = spell(open);
  return `${count[0].toUpperCase()}${count.slice(1)} things on your shelves are unfinished. ${latest.title} is the most recent.`;
}

export default function ReadingCenterHome() {
  const { user } = useAuth();
  const name = firstName(useReadingProfile().data);
  const recall = useRecallDashboard();
  const sessions = useDashboardSessions();
  const passages = useDashboardPassages();
  const progress = useDashboardProgress();
  const rc = useRcHistory(user?.id);
  const dashboard = useMemo(() => readingDashboard(user?.id ?? "", recall.data?.assignments ?? [], recall.data?.grades ?? [], sessions.data ?? [], passages.data ?? [], progress.data ?? []),
    [user?.id, recall.data, sessions.data, passages.data, progress.data]);
  const recentLoading = recall.isLoading || passages.isLoading || progress.isLoading;
  const recentFailed = recall.isError || passages.isError || progress.isError;
  useClassroomDestinationAcknowledgment(!recentLoading&&!recentFailed&&!sessions.isLoading&&!sessions.isError);

  const lr = useMemo(() => lrBooks(dashboard.lrRecent, recall.data?.grades ?? []), [dashboard, recall.data]);
  const rcShelf = useMemo(() => rcBooks(rc.entries), [rc.entries]);
  const speed = useMemo(() => speedBooks(dashboard.speedRecent, sessions.data ?? []), [dashboard, sessions.data]);
  const books = useMemo(() => [...lr, ...rcShelf, ...speed], [lr, rcShelf, speed]);
  const rcLoading = rc.isPending && !!user && !rc.entries.length;
  const loading = recentLoading || sessions.isLoading || rcLoading;

  const [chosen, setChosen] = useState<string | null>(null);
  // Held until every shelf has answered, so the page does not open one book and then change its mind.
  const book = books.find(b => b.id === chosen) ?? (loading ? null : openingBook(books));
  const others = useMemo(() => (loading ? [] : nextBooks(books, book?.id ?? null)), [loading, books, book]);
  const desk = useRef<HTMLElement>(null);
  const open = useCallback((next: ShelfBook) => {
    setChosen(next.id);
    desk.current?.scrollIntoView?.({ block: "nearest", behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, []);

  // With nothing to open, the page may only say "start" when every shelf answered. Otherwise saved work is missing from view, not absent.
  const missing = recentFailed || rc.isError;
  const totals = [
    { label: "LR drills completed", value: recall.isLoading ? "…" : recall.isError ? "Unavailable" : String(dashboard.completedLr), text: "LR sections completed" },
    { label: "Passages completed", value: progress.isLoading ? "…" : progress.isError ? "Unavailable" : String(dashboard.completedPassages), text: "Speed Reading passages finished" },
    { label: "Recorded practice", value: recall.isLoading || sessions.isLoading ? "…" : recall.isError || sessions.isError ? "Unavailable" : recordedTime(dashboard.practiceSeconds), text: "practiced in LR and Speed Reading" },
  ];
  const failed = (query: { refetch: () => unknown }) => <div className="rcd-problem"><p role="alert">This progress could not load. Your saved work has not changed.</p><button type="button" className="rcd-link" onClick={() => { void query.refetch(); }}>Try again</button></div>;

  return <main className="rcd" data-motion-group>
    <div className="rcd-top">
      <header className="rcd-hello" data-motion-item>
        <p>Reading Center</p>
        <h1><span>{greetingFor()}{name ? "," : "."}</span>{name && ` ${name}.`}</h1>
        {!loading && books.length > 0 && <p className="rcd-standing">{standing(books)}</p>}
      </header>

      <section ref={desk} className="rcd-desk" aria-label="Recent practice" data-activity={book ? TONE[book.activity] : undefined} data-motion-item>
        <WindowView />
        <div className="rcd-paper" aria-live="polite">
          {book && <span key={`mark-${book.id}`} className="rcd-mark" aria-hidden="true" />}
          {book ? <div key={book.id} className="rcd-turnin">
            <p className="rcd-from"><strong>{book.activity}</strong><span>{book.status}</span></p>
            <h2 data-long={book.title.length > 24 || undefined}>{book.title}</h2>
            <dl className="rcd-facts">
              {[book.lead, ...book.facts].map(fact => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}
            </dl>
            <Link to={book.to} className="rcd-go">{book.action}<span className="sr-only">, {book.title}</span></Link>
          </div> : loading ? <p role="status" className="rcd-meta">Loading your recent practice…</p>
            : <div className="rcd-turnin">
              <h2 data-long>{missing ? "Your work is still saved" : "Choose where to start"}</h2>
              <p className="rcd-meta">{missing ? "It could not load just now. You can try again or start something new." : "Each section and passage you work on gets its own book on the shelves below."}</p>
              <div className="rcd-starts">{START.map(({ activity, to }) => <Link key={activity} to={to} className="rcd-go">{activity}</Link>)}</div>
            </div>}
        </div>
      </section>

      {others.length > 0 && <section className="rcd-next" aria-labelledby="rcd-next" data-motion-item>
        <h2 id="rcd-next">Or pick one of these</h2>
        <ul>{others.map(other => <li key={other.id}><button type="button" data-activity={TONE[other.activity]} onClick={() => open(other)}>
          <i aria-hidden="true" /><span><strong>{other.title}</strong><span>{other.activity}, {other.status.toLowerCase()}</span></span><ArrowRight size={18} aria-hidden="true" />
        </button></li>)}</ul>
      </section>}
    </div>
    {recentFailed && <div className="rcd-problem"><p role="alert">Some recent practice could not load. Available work is shown below.</p><button type="button" className="rcd-link" onClick={() => { void recall.refetch(); void passages.refetch(); void progress.refetch(); }}>Retry recent practice</button></div>}

    <div className="rcd-heading">
      <h2>Your shelves</h2>
      {books.length > 0 && <p>Pick a book to put it by the window.{books.some(b => b.unfinished) && " A red ribbon marks work you haven't finished."}</p>}
    </div>
    <div className="rcd-case">
      <section className="rcd-bay" data-activity="lr" aria-label="LR Training progress">
        <h3>LR Training</h3>
        <Shelf label="Recent LR sections" activity="LR Training" books={lr} openId={book?.id ?? null} onOpen={open} empty={recall.isLoading || recall.isError ? null : "Your first LR section goes here"} />
        {recall.isLoading ? <p role="status" className="rcd-note">Loading your progress…</p> : recall.isError ? failed(recall)
          : dashboard.recallTrend.length ? <><Figure kind="line" points={dashboard.recallTrend} noun="graded run" unit="of the detail recalled" fixedTop={100} format={v => `${v}%`} />
              <Counts rows={[["Graded runs", dashboard.lr.runs], ["Best run", dashboard.lr.best === null ? "None yet" : `${dashboard.lr.best}%`], ["Practice time", recordedTime(dashboard.lr.seconds)]]} /></>
            : <p className="rcd-none">No graded LR runs yet. Complete a section to start your recall graph.</p>}
        <Link to={RC_RRC_PATH} className="rcd-link">Open LR Training <ArrowRight size={16} aria-hidden="true" /></Link>
      </section>
      <section className="rcd-bay" data-activity="rc" aria-label="RC Training">
        <h3>RC Training</h3>
        <Shelf label="Recent RC attempts" activity="RC Training" books={rcShelf} openId={book?.id ?? null} onOpen={open} empty={rcLoading || rc.isError ? null : "Your first RC section goes here"} />
        <RcTrainingProgress compact />
      </section>
      <section className="rcd-bay" data-activity="speed" aria-label="Speed Reading progress">
        <h3>Speed Reading</h3>
        <Shelf label="Recent passages" activity="Speed Reading" books={speed} openId={book?.id ?? null} onOpen={open} empty={passages.isLoading || progress.isLoading || passages.isError || progress.isError ? null : "Your first passage goes here"} />
        {sessions.isLoading ? <p role="status" className="rcd-note">Loading your progress…</p> : sessions.isError ? failed(sessions)
          : dashboard.speedTrend.length ? <><Figure kind="line" points={dashboard.speedTrend} noun="session" unit="words per minute" format={v => String(Math.round(v))} />
              <Counts rows={[["Sessions", dashboard.speed.sessions], ["Words read", dashboard.speed.words.toLocaleString()], ["Reading time", recordedTime(dashboard.speed.seconds)]]} /></>
            : <p className="rcd-none">No recorded reading sessions yet. Read a passage to start your pace graph.</p>}
        <Link to={RC_LIBRARY_PATH} className="rcd-link">Open Speed Reading <ArrowRight size={16} aria-hidden="true" /></Link>
      </section>
    </div>
    <footer className="rcd-foot" data-motion-ready={recall.isLoading || sessions.isLoading || progress.isLoading ? "false" : "true"}>
      {totals.map(({ label, value, text }) => <section key={label} aria-label={label}><strong>{value}</strong><span>{text}</span></section>)}
      <Link to={RC_PROFILE_PATH} className="rcd-all">See all your reading progress <ArrowRight size={17} aria-hidden="true" /></Link>
      {(recall.isError || sessions.isError || progress.isError) && <button type="button" className="rcd-link" onClick={() => { void recall.refetch(); void sessions.refetch(); void progress.refetch(); }}>Retry unavailable totals</button>}
      <p>Practice time leaves out pauses and LR runs that have not been graded.</p>
    </footer>
  </main>;
}
