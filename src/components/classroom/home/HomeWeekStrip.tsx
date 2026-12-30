import type { HomeWeekDay } from "./homeModel";
import { Tip } from "@/components/student693/Tip";
import { parseLocalDay } from "@/lib/localDate";

/** The shared seven-day band. Empty dates never imply verified availability. */
export function HomeWeekStrip({
  compact,
  days,
  range,
  onDayOpen,
  emptyLabel = "No items shown",
  description,
}: {
  compact?: boolean;
  days: HomeWeekDay[];
  range: string;
  onDayOpen?: (day?: HomeWeekDay) => void;
  emptyLabel?: string;
  description?: string;
}) {
  return (
    <section className="classroom-home-week" aria-label="Next seven days" data-home-reveal>
      <header className="classroom-home-week-heading">
        <h2>Next seven days</h2>
        {compact && onDayOpen && <button type="button" className="s-schedule" onClick={() => onDayOpen()}>Schedule</button>}
        <span className="classroom-home-week-rule" aria-hidden="true" />
        <span className="classroom-home-week-range">{range}</span>
      </header>
      {description ? <p className="classroom-home-week-description">{description}</p> : null}
      <div className="classroom-home-week-scroll" tabIndex={0} role="group" aria-label="Seven-day calendar, scroll for more dates" aria-description={description}>
        <ol className="classroom-home-days">
          {days.map((day) => {
            const label = day.label ?? emptyLabel;
            const short = compact && day.label
              ? /^session/i.test(label) ? "Lesson" : /due/i.test(label) ? "Due" : label
              : label;
            const count = compact && short.match(/^(\d+) (items?)$/);
            const date = compact ? parseLocalDay(day.iso)?.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }) : undefined;
            const className = `classroom-home-day${day.isToday ? " classroom-home-day-today" : ""}`;
            const content = <>
              <span className="classroom-home-day-head">
                <span className="classroom-home-day-abbr">{day.abbr}</span>
                <span className="classroom-home-day-num">{day.dayNum}</span>
              </span>
              <span className="classroom-home-day-label" title={date ? undefined : label} aria-label={label}>
                {count ? <>{count[1]}<span className="home-day-unit"> {count[2]}</span></> : short}
              </span>
            </>;
            const cell = onDayOpen ? <button type="button" className={className} onClick={() => onDayOpen(day)} aria-current={day.isToday ? "date" : undefined}>{content}</button>
                : <div className={className} aria-current={day.isToday ? "date" : undefined}>{content}</div>;
            return <li key={day.iso}>{date ? <Tip label={date} detail={day.label ?? (emptyLabel === "None" ? "Nothing booked or due" : emptyLabel)}>{cell}</Tip> : cell}</li>;
          })}
        </ol>
      </div>
    </section>
  );
}
