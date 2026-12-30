import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowRightIcon, ReloadIcon } from "@radix-ui/react-icons";
import { X } from "lucide-react";
import { DeskIcon } from "@/components/student693/DeskIcon";
import { Meridian } from "@/components/student693/Meridian";
import { Tip } from "@/components/student693/Tip";
import { WorkPager } from "@/components/student693/WorkPager";
import "@/components/student693/score.css";
import { localDayISO } from "@/lib/localDate";
import { HomeFolio } from "../HomeFolio";
import { HomeWeekStrip } from "../HomeWeekStrip";
import { safeGoogleLink, type AgendaEvent, type DeskRegion } from "./teachingDeskModel";
import { clockLabel, eventName, sameDay, timedEvents, weekLoad, type TimedEvent } from "./observatoryModel";

const weekday = new Intl.DateTimeFormat("en-US", { weekday: "short" });
const dateLabel = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric" });

function hours(item: TimedEvent) {
  return clockLabel(item.start) + " to " + clockLabel(item.end);
}

function eventTime(item: TimedEvent, now: Date) {
  const day = sameDay(item.start, now) ? "Today" : dateLabel.format(item.start);
  return day + " · " + hours(item);
}

function eventRoute(event: AgendaEvent) {
  return event.student_id ? "/teacher/students/" + encodeURIComponent(event.student_id) : null;
}

function eventKind(event: AgendaEvent) {
  if (event.kind === "consultation") return "Consultation";
  return event.student_id || event.kind === "session" ? "Session" : "Event";
}

function AgendaRow({ event, time, onOpen }: {
  event: AgendaEvent;
  time: string;
  onOpen: (route: string) => void;
}) {
  const route = eventRoute(event);
  const link = safeGoogleLink(event.calendar_url, "calendar");
  const content = <>
    <span className="classroom-home-row-glyph" aria-hidden="true">
      <DeskIcon name={route ? "students" : "schedule"} size={56} />
    </span>
    <span className="classroom-home-row-text">
      {eventName(event) !== eventKind(event) && <span className="classroom-home-row-kind">{eventKind(event)}</span>}
      <span className="classroom-home-row-title">{eventName(event)}</span>
      <span className="classroom-home-row-meta">{time}</span>
    </span>
    {(route || link) && <span className="classroom-home-pill">
      <span className="classroom-home-pill-label">{route ? "Prep" : "Open"}</span>
      <ArrowRightIcon aria-hidden="true" />
    </span>}
  </>;
  return <li className="classroom-home-row-wrap">
    {route ? <button type="button" className="classroom-home-row" onClick={() => onOpen(route)}>{content}</button>
      : link ? <a className="classroom-home-row" href={link} target="_blank" rel="noopener noreferrer">{content}</a>
      : <div className="classroom-home-row">{content}</div>}
  </li>;
}

type Props = {
  agenda: DeskRegion<{ events?: AgendaEvent[] }>;
  onOpen: (route: string) => void;
  now: Date;
  tools: ReactNode;
};

/** The same two Home cards as the student, driven exclusively by the teacher's calendar. */
export function EclipseStage({ agenda, onOpen, now, tools }: Props) {
  const [selection, setSelection] = useState<{ first: string; id: string } | null>(null);
  // null keeps the schedule unmounted. An empty date shows the entire week.
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const ready = agenda.state === "ready";
  const events = ready ? agenda.data?.events ?? [] : [];
  const timed = timedEvents(events);
  const allDay = events.filter(event => /^\d{4}-\d{2}-\d{2}$/.test(event.starts_at));
  const days = weekLoad(timed, now).map(({ day, isToday, count }) => {
    const iso = localDayISO(day);
    const total = count + allDay.filter(event => event.starts_at === iso).length;
    return {
      day, iso, isToday, dayNum: day.getDate(), abbr: weekday.format(day),
      isWeekend: day.getDay() === 0 || day.getDay() === 6,
      label: total ? total + (total === 1 ? " item" : " items") : null,
    };
  });
  const horizon = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7);
  const upcoming = timed.filter(item => item.end > now && item.start < horizon);
  const first = upcoming[0];
  // Follow the clock again as soon as the live appointment changes.
  const feature = (selection && selection.first === first?.event.id
    ? upcoming.find(item => item.event.id === selection.id) : null) ?? first;
  const remaining = upcoming.filter(item => item !== feature && item.start > now);
  const active = feature && feature.start <= now;
  const route = feature && eventRoute(feature.event);
  const link = feature && safeGoogleLink(feature.event.calendar_url, "calendar");
  const today = timed.filter(item => sameDay(item.start, now));
  const finished = today.filter(item => item.end <= now).length;
  const left = today.length - finished;
  const leftLabel = left + (left === 1 ? " timed event left today" : " timed events left today");
  const minutes = feature ? Math.ceil(((active ? feature.end : feature.start).getTime() - now.getTime()) / 60000) : 0;
  const shownDays = selectedDay ? days.filter(day => day.iso === selectedDay) : days;
  const nextIn = [minutes >= 60 && Math.floor(minutes / 60) + "h", minutes % 60 && minutes % 60 + " min"].filter(Boolean).join(" ");

  function showCalendar(iso?: string) {
    setSelectedDay(iso ?? "");
  }

  useEffect(() => {
    if (selectedDay !== null && !dialog.current?.open) dialog.current?.showModal();
  }, [selectedDay]);

  const retry = agenda.retry && <button type="button" disabled={agenda.retryBlocked} onClick={agenda.retry}>Retry</button>;
  return <>
    <HomeWeekStrip compact days={days} range={dateLabel.format(days[0].day) + " to " + dateLabel.format(days[6].day)}
      emptyLabel={ready ? "None" : agenda.state === "loading" ? "Loading…" : "Unavailable"}
      onDayOpen={day => showCalendar(day?.iso)} />

    <section className="classroom-home-focus classroom-home-feature" aria-labelledby="teacher-feature-title">
      <HomeFolio />
      <div className="classroom-home-feature-main">
        <span className="classroom-home-feature-eyebrow">
          {feature ? active ? "In " + eventKind(feature.event).toLowerCase()
            : (feature === first ? "Next " : "Upcoming ") + eventKind(feature.event).toLowerCase() : "Calendar"}
        </span>
        <h2 id="teacher-feature-title">{feature ? eventName(feature.event)
          : agenda.state === "loading" ? "Checking your calendar…"
          : agenda.state === "setup" ? "Connect your calendar"
          : !ready ? "Calendar unavailable"
          : "No upcoming sessions"}</h2>
        {feature ? <>
          <p className="classroom-home-feature-meta">{eventTime(feature, now)}</p>
          {active ? <p>{minutes} {minutes === 1 ? "minute" : "minutes"} left</p>
            : sameDay(feature.start, now) && <p>Starts in {nextIn}</p>}
        </> : agenda.state === "error" ? <p role="alert">Your calendar could not be checked. {retry}</p>
          : ready && <p>No timed events left in the next seven days.</p>}
        {ready && agenda.stale && <p role="status">Showing the last loaded calendar. {retry}</p>}
        {ready && <div className="classroom-home-focus-actions">
          {route ? <button type="button" className="classroom-home-cta" onClick={() => onOpen(route)}>
            Open {feature.event.student_name?.split(" ")[0] || "student"}'s prep <ArrowRightIcon aria-hidden="true" />
          </button> : link ? <a className="classroom-home-cta" href={link} target="_blank" rel="noopener noreferrer">
            {feature.event.kind === "consultation" ? "Open consultation" : "Open event"} <ArrowRightIcon aria-hidden="true" />
          </a> : <button type="button" className="classroom-home-cta" onClick={() => showCalendar()}>
            View schedule <ArrowRightIcon aria-hidden="true" />
          </button>}
        </div>}
      </div>
      {upcoming.length > 1 && <WorkPager kind="event" value={feature.event.id}
        items={upcoming.map(item => ({ key: item.event.id, title: eventName(item.event), meta: eventTime(item, now) }))}
        onTurn={id => setSelection({ first: first.event.id, id })} />}
    </section>

    <section className="student-home-scene" aria-label="Teaching shortcuts">
      <Meridian />
      {ready && <Tip label={leftLabel} detail={finished + " of " + today.length + " finished"}>
        <button type="button" className="s-score" aria-label={leftLabel + ". Open today’s calendar"}
          style={{ "--score": today.length ? 100 * finished / today.length : 0 } as CSSProperties}
          onClick={() => showCalendar(days[0].iso)}>
          <strong aria-hidden="true">{left}</strong>
          <span aria-hidden="true">LEFT</span>
        </button>
      </Tip>}
      <div className="teacher-sky-tools">{tools}</div>
    </section>

    <section className="classroom-home-region classroom-home-upnext" aria-labelledby="teacher-up-next">
      <header className="classroom-home-region-head">
        <h2 id="teacher-up-next">Up next</h2>
        <button className="s-schedule" type="button" onClick={() => showCalendar()}>View week</button>
        <button className="s-schedule" type="button" onClick={() => onOpen("/teacher/students")}>Students</button>
        {agenda.retry && <button className="classroom-home-quiet-button classroom-home-region-action" type="button"
          disabled={agenda.retryBlocked} onClick={agenda.retry}><ReloadIcon aria-hidden="true" /> Refresh</button>}
      </header>
      {remaining.length ? <ul className="classroom-home-rows">
        {remaining.slice(0, 5).map(item => <AgendaRow key={item.event.id} event={item.event} time={eventTime(item, now)} onOpen={onOpen} />)}
      </ul> : <p className="teacher-home-empty">{ready ? "No other timed events in the next seven days."
        : agenda.state === "loading" ? "Loading schedule…" : "Calendar not loaded."}</p>}
    </section>

    <dialog className="teacher-week-dialog" aria-labelledby="teacher-week-heading" ref={dialog} onClose={() => setSelectedDay(null)}>
      {selectedDay !== null && <>
        <header>
          <h2 id="teacher-week-heading">{selectedDay && shownDays.length ? dateLabel.format(shownDays[0].day) : "Next seven days"}</h2>
          <button type="button" aria-label="Close schedule" onClick={() => dialog.current?.close()}><X size={20} /></button>
        </header>
        {!ready ? <p>Calendar not loaded. {retry}</p> : <>
          {agenda.stale && <p role="status">Showing the last loaded calendar. {retry}</p>}
          {shownDays.map(({ day, iso }) => {
            const booked = timed.filter(item => sameDay(item.start, day));
            const untimed = allDay.filter(event => event.starts_at === iso);
            return <section key={iso}>
              {!selectedDay && <h3>{dateLabel.format(day)}</h3>}
              {booked.length || untimed.length ? <ul className="classroom-home-rows">
                {untimed.map(event => <AgendaRow key={event.id} event={event} time="All day" onOpen={onOpen} />)}
                {booked.map(item => <AgendaRow key={item.event.id} event={item.event} time={hours(item)} onOpen={onOpen} />)}
              </ul> : <p className="teacher-home-empty">No events shown.</p>}
            </section>;
          })}
        </>}
        {selectedDay && <button className="s-schedule" type="button" onClick={() => setSelectedDay("")}>View full week</button>}
      </>}
    </dialog>
  </>;
}
