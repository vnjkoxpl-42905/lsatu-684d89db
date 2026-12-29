import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useClassroomDestinationAcknowledgment } from '@/hooks/useClassroomDestinationAcknowledgment';
import { useDashboardPassages, useDashboardProgress, useDashboardSessions, useRecallDashboard } from "../hooks/useRecallDashboard";
import { readingDashboard, recordedTime } from "../lib/dashboard";
import { lrBooks, openingBook, rcBooks, speedBooks, type ShelfActivity, type ShelfBook } from "../lib/shelf";
import { RC_LIBRARY_PATH, RC_PROFILE_PATH, RC_RECALL_PATH, RC_RRC_PATH } from "../lib/routes";
import { RcTrainingProgress } from "../components/RcTrainingProgress";
import { useRcHistory } from "../rc-recall/useRcHistory";
import { Counts, Figure } from "../dashboard/Figure";
import { Shelf } from "../dashboard/Shelf";
import { StageBook, type BookState } from "../dashboard/StageBook";
import "../dashboard/dashboard.css";

const START: { activity: ShelfActivity; to: string }[] = [
  { activity: "LR Training", to: RC_RRC_PATH }, { activity: "RC Training", to: RC_RECALL_PATH }, { activity: "Speed Reading", to: RC_LIBRARY_PATH },
];

/** Holds the place of the first book. The one action for an empty shelf is the link under it. */
const FirstBook = ({ what }: { what: string }) => <p className="rcd-first">Your first {what} goes here</p>;

export default function ReadingCenterHome() {
  const { user } = useAuth();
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
  // Held until every shelf has answered, so the desk does not open one book and then change its mind.
  const book = books.find(b => b.id === chosen) ?? (loading ? null : openingBook(books));
  const [bookState, setBookState] = useState<BookState>("loading");
  const stage = useRef<HTMLElement>(null);
  const near = useRef<(next: ShelfBook) => void>(() => {});
  const prepare = useCallback((next: ShelfBook) => near.current(next), []);
  const open = useCallback((next: ShelfBook) => {
    setChosen(next.id);
    const box = stage.current?.getBoundingClientRect();
    if (box && box.bottom < box.height * 0.6) stage.current?.scrollIntoView?.({ block: "start", behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, []);
  // The first book turns into view once, after the work has loaded.
  const [ready, setReady] = useState(false);
  useEffect(() => { if (!loading) setReady(true); }, [loading]);

  // An empty desk may only say "start" when every shelf answered. Otherwise saved work is missing from view, not absent.
  const missing = recentFailed || rc.isError;
  const eyebrow = !book ? null : chosen ? `From your ${book.activity} shelf` : book.unfinished ? "Pick up where you left off" : "Your latest work";
  const totals = [
    { label: "LR drills completed", value: recall.isLoading ? "…" : recall.isError ? "Unavailable" : String(dashboard.completedLr), text: "LR sections completed" },
    { label: "Passages completed", value: progress.isLoading ? "…" : progress.isError ? "Unavailable" : String(dashboard.completedPassages), text: "Speed Reading passages finished" },
    { label: "Recorded practice", value: recall.isLoading || sessions.isLoading ? "…" : recall.isError || sessions.isError ? "Unavailable" : recordedTime(dashboard.practiceSeconds), text: "practiced in LR and Speed Reading" },
  ];
  const failed = (query: { refetch: () => unknown }) => <div className="rcd-problem"><p role="alert">This progress could not load. Your saved work has not changed.</p><button type="button" className="rcd-link" onClick={() => { void query.refetch(); }}>Try again</button></div>;

  return <main className="rcd" data-motion-group>
    <header className="rcd-top" data-motion-item>
      <h1>Your reading dashboard</h1>
      <div className="rcd-totals" data-motion-ready={recall.isLoading || sessions.isLoading || progress.isLoading ? "false" : "true"}>
        {totals.map(({ label, value, text }) => <section key={label} aria-label={label}><strong data-long={value.length > 7 || undefined}>{value}</strong><span>{text}</span></section>)}
      </div>
    </header>
    {(recall.isError || sessions.isError || progress.isError) && <button type="button" className="rcd-link" onClick={() => { void recall.refetch(); void sessions.refetch(); void progress.refetch(); }}>Retry unavailable totals</button>}

    <section ref={stage} className="rcd-stage" aria-label="Recent practice" data-book={bookState} data-activity={{ "LR Training": "lr", "RC Training": "rc", "Speed Reading": "speed" }[book?.activity ?? "Speed Reading"]} data-ready={ready || undefined}>
      <StageBook book={book} activity={book?.activity ?? "Speed Reading"} order={book ? books.indexOf(book) : 0} onState={setBookState} near={near} />
      <div className="rcd-words" aria-live="polite">
        {book ? <div key={book.id} className="rcd-turnin">
          <p className="rcd-eyebrow">{eyebrow}</p>
          <h2 data-long={book.title.length > 34 || undefined}>{book.title}</h2>
          <p className="rcd-meta">{book.activity}<i aria-hidden="true" />{book.status}</p>
          <dl className="rcd-facts">
            <div data-lead><dt>{book.lead.label}</dt><dd>{book.lead.value}</dd></div>
            {book.facts.map(fact => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}
          </dl>
          <Link to={book.to} className="rcd-go">{book.action}<span className="sr-only">, {book.title}</span><ArrowRight size={17} aria-hidden="true" /></Link>
        </div> : loading ? <p role="status" className="rcd-meta">Loading your recent practice…</p>
          : <div className="rcd-turnin">
            <h2>{missing ? "Your work is still saved" : "Choose where to start"}</h2>
            <p className="rcd-meta">{missing ? "It could not load just now. You can try again or start something new." : "Each section and passage you work on gets its own book on the shelves below."}</p>
            <div className="rcd-starts">{START.map(({ activity, to }) => <Link key={activity} to={to} className="rcd-go">{activity}</Link>)}</div>
          </div>}
      </div>
    </section>
    {recentFailed && <div className="rcd-problem"><p role="alert">Some recent practice could not load. Available work is shown below.</p><button type="button" className="rcd-link" onClick={() => { void recall.refetch(); void passages.refetch(); void progress.refetch(); }}>Retry recent practice</button></div>}

    <div className="rcd-case">
      <section className="rcd-bay" data-activity="lr" aria-label="LR Training progress" data-motion-reveal data-motion-ready={recall.isLoading ? "false" : "true"}>
        <h2>LR Training</h2>
        <Shelf label="Recent LR sections" activity="LR Training" books={lr} openId={book?.id ?? null} onOpen={open} onNear={prepare} empty={recall.isLoading || recall.isError ? null : <FirstBook what="LR section" />} />
        {recall.isLoading ? <p role="status" className="rcd-note">Loading your progress…</p> : recall.isError ? failed(recall)
          : dashboard.recallTrend.length ? <><Figure kind="line" points={dashboard.recallTrend} noun="graded run" unit="of the detail recalled" fixedTop={100} format={v => `${v}%`} />
              <Counts rows={[["Graded runs", dashboard.lr.runs], ["Best run", dashboard.lr.best === null ? "None yet" : `${dashboard.lr.best}%`], ["Practice time", recordedTime(dashboard.lr.seconds)]]} /></>
            : <p className="rcd-none">No graded LR runs yet. Complete a section to start your recall graph.</p>}
        <Link to={RC_RRC_PATH} className="rcd-link">Open LR Training <ArrowRight size={16} aria-hidden="true" /></Link>
      </section>
      <section className="rcd-bay" data-activity="rc" aria-label="RC Training" data-motion-reveal data-motion-ready={rcLoading ? "false" : "true"}>
        <h2>RC Training</h2>
        <Shelf label="Recent RC attempts" activity="RC Training" books={rcShelf} openId={book?.id ?? null} onOpen={open} onNear={prepare} empty={rcLoading || rc.isError ? null : <FirstBook what="RC section" />} />
        <RcTrainingProgress compact />
      </section>
      <section className="rcd-bay" data-activity="speed" aria-label="Speed Reading progress" data-motion-reveal data-motion-ready={sessions.isLoading || passages.isLoading ? "false" : "true"}>
        <h2>Speed Reading</h2>
        <Shelf label="Recent passages" activity="Speed Reading" books={speed} openId={book?.id ?? null} onOpen={open} onNear={prepare} empty={passages.isLoading || progress.isLoading || passages.isError || progress.isError ? null : <FirstBook what="passage" />} />
        {sessions.isLoading ? <p role="status" className="rcd-note">Loading your progress…</p> : sessions.isError ? failed(sessions)
          : dashboard.speedTrend.length ? <><Figure kind="line" points={dashboard.speedTrend} noun="session" unit="words per minute" format={v => String(Math.round(v))} />
              <Counts rows={[["Sessions", dashboard.speed.sessions], ["Words read", dashboard.speed.words.toLocaleString()], ["Reading time", recordedTime(dashboard.speed.seconds)]]} /></>
            : <p className="rcd-none">No recorded reading sessions yet. Read a passage to start your pace graph.</p>}
        <Link to={RC_LIBRARY_PATH} className="rcd-link">Open Speed Reading <ArrowRight size={16} aria-hidden="true" /></Link>
      </section>
    </div>
    <footer className="rcd-foot">
      <p>{books.some(b => b.unfinished) && "A ribbon marks work you have not finished. "}Totals cover all your saved work. Practice time leaves out pauses and LR runs that have not been graded.</p>
      <Link to={RC_PROFILE_PATH} className="rcd-link">See all your reading progress <ArrowRight size={16} aria-hidden="true" /></Link>
    </footer>
  </main>;
}
