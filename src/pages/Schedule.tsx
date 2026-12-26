import * as React from 'react';
import { addDays, format, isSameDay, isSameMonth, isToday, startOfDay, startOfWeek, endOfWeek, eachDayOfInterval, addWeeks, subWeeks, addMonths, subMonths, startOfMonth, endOfMonth, parseISO } from 'date-fns';
import { ChevronLeft, ChevronRight, CircleAlert, ExternalLink, ArrowUpRight, Video, NotebookPen, BookOpen } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import TodayAgenda from '@/components/schedule/TodayAgenda';
import BookingView from '@/components/booking/BookingView';
import { useAuth } from '@/contexts/AuthContext';
import { prefetchBooking } from '@/hooks/useStudentBooking';
import { useBookingScheduleItems } from '@/hooks/useBookingScheduleItems';
import { useClassroomItems } from '@/hooks/useClassroomItems';
import { useStudentTodo } from '@/hooks/useStudentTodo';
import { buildScheduleEntries, groupScheduleEntries, type ScheduleEntry } from '@/lib/scheduleEntries';
import { cn } from '@/lib/utils';
import '@/components/student693/schedule.css';

type ScheduleView = 'today' | 'week' | 'month';

const dayKey = (date: Date) => format(date, 'yyyy-MM-dd');

function entryTone(entry: ScheduleEntry): string {
  if (entry.kind === 'session') return 'bg-primary text-primary-foreground';
  if (entry.kind === 'task') return 'border border-border text-foreground';
  return 'bg-secondary text-foreground';
}

/** Filled for a session, half-tone for due work, hollow for a personal task. */
function entryDot(entry: ScheduleEntry): string {
  if (entry.kind === 'session') return 'bg-primary';
  if (entry.kind === 'task') return 'border border-muted-foreground';
  return 'bg-muted-foreground/60';
}

function EntrySummary({ entry }: { entry: ScheduleEntry }) {
  return (
    <span className="block text-[13px] font-medium leading-4" title={entry.title}>
      {!entry.allDay && <time className="block text-[11px] font-semibold tabular-nums" dateTime={entry.startsAt}>{format(new Date(entry.startsAt), 'h:mm a')}</time>}
      <span className="line-clamp-2 [overflow-wrap:anywhere]">{entry.title}</span>
    </span>
  );
}

// One Tab stop for the date picker, with movement across month boundaries.
function dateKeys(event: React.KeyboardEvent<HTMLButtonElement>, date: Date, select: (day: Date) => void) {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const days: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowUp: -7, ArrowDown: 7,
    Home: -date.getDay(), End: 6 - date.getDay() };
  if (!(event.key in days)) return;
  event.preventDefault();
  const calendar = event.currentTarget.closest('[role="group"]');
  const next = addDays(date, days[event.key]);
  select(next);
  requestAnimationFrame(() => calendar?.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus());
}

function MonthGrid({
  anchor,
  entriesByDay,
  focusedDate,
  loading,
  partialError,
  onSelect,
}: {
  anchor: Date;
  entriesByDay: Map<string, ScheduleEntry[]>;
  focusedDate: Date;
  loading: boolean;
  partialError: boolean;
  onSelect: (date: Date, reveal?: boolean) => void;
}) {
  const days = eachDayOfInterval({
    start: startOfWeek(startOfMonth(anchor), { weekStartsOn: 0 }),
    end: endOfWeek(endOfMonth(anchor), { weekStartsOn: 0 }),
  });

  return (
    <div className="schedule-month overflow-hidden rounded-2xl border border-border bg-card" role="group" aria-busy={loading} aria-label={format(anchor, 'MMMM yyyy')}>
      <div className="grid grid-cols-7 border-b border-border" aria-hidden="true">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((label) => (
          <div key={label} className="px-1 py-2.5 text-center text-[13px] font-medium text-muted-foreground">
            <span className="@[520px]/schedule:hidden">{label.slice(0, 1)}</span>
            <span className="hidden @[520px]/schedule:inline">{label}</span>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((date, index) => {
          const entries = entriesByDay.get(dayKey(date)) ?? [];
          const focused = isSameDay(date, focusedDate);
          return (
            <button
              key={date.toISOString()}
              type="button"
              aria-pressed={focused}
              aria-label={`${format(date, 'EEEE, MMMM d, yyyy')}${entries.length ? `, ${entries.length} scheduled` : loading || partialError ? '' : ', nothing scheduled'}`}
              onClick={() => onSelect(date)}
              aria-current={isToday(date) ? 'date' : undefined}
              tabIndex={isSameDay(date, focusedDate) ? 0 : -1}
              onKeyDown={event => dateKeys(event, date, day => onSelect(day, false))}
              className={cn(
                'schedule-day relative flex min-h-[60px] flex-col items-start border-border p-1.5 text-left transition-colors focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring @[520px]/schedule:min-h-[92px] @[520px]/schedule:p-2 @[860px]/schedule:min-h-[88px]',
                index % 7 !== 6 && 'border-r',
                index < days.length - 7 && 'border-b',
                !isSameMonth(date, anchor) && 'text-muted-foreground',
                focused ? 'bg-muted ring-[1.5px] ring-inset ring-primary' : 'hover:bg-accent/40',
              )}
            >
              <span className={cn('flex h-7 w-7 items-center justify-center rounded-full text-sm tabular-nums', isSameMonth(date, anchor) && 'font-medium', isToday(date) && 'bg-primary font-semibold text-primary-foreground')}>
                {format(date, 'd')}
              </span>
              <span className="mt-1 flex gap-1 @[520px]/schedule:hidden" aria-hidden>
                {entries.slice(0, 3).map((entry) => <span key={entry.key} className={cn('h-1.5 w-1.5 rounded-full', entryDot(entry))} />)}
                {entries.length > 3 ? <span className="text-xs leading-none text-muted-foreground">+</span> : null}
              </span>
              <span className="mt-1 hidden w-full min-w-0 space-y-1 @[520px]/schedule:block">
                {entries.slice(0, 2).map((entry) => (
                  <span key={entry.key} className={cn('block rounded-md px-1.5 py-0.5', entryTone(entry))}>
                    <EntrySummary entry={entry} />
                  </span>
                ))}
                {entries.length > 2 ? <span className="block px-1 text-xs font-medium text-muted-foreground">+{entries.length - 2} more</span> : null}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function WeekView({
  anchor,
  entriesByDay,
  focusedDate,
  loading,
  partialError,
  onSelect,
}: {
  anchor: Date;
  entriesByDay: Map<string, ScheduleEntry[]>;
  focusedDate: Date;
  loading: boolean;
  partialError: boolean;
  onSelect: (date: Date, reveal?: boolean) => void;
}) {
  const days = eachDayOfInterval({
    start: startOfWeek(anchor, { weekStartsOn: 0 }),
    end: endOfWeek(anchor, { weekStartsOn: 0 }),
  });

  return (
    <div aria-busy={loading}>
      <div className="schedule-week grid grid-cols-7 gap-1.5 @[860px]/schedule:gap-2" role="group" aria-label="Choose a day this week">
        {days.map((date) => {
          const selected = isSameDay(date, focusedDate);
          const count = entriesByDay.get(dayKey(date))?.length ?? 0;
          return (
            <button
              key={date.toISOString()}
              type="button"
              aria-pressed={selected}
              aria-label={format(date, 'EEEE, MMMM d, yyyy') + (count ? ', ' + count + ' scheduled' : loading || partialError ? '' : ', nothing scheduled')}
              onClick={() => onSelect(date)}
              aria-current={isToday(date) ? 'date' : undefined}
              tabIndex={isSameDay(date, focusedDate) ? 0 : -1}
              onKeyDown={event => dateKeys(event, date, day => onSelect(day, false))}
              className={cn('min-h-14 rounded-xl border px-1 py-2 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring @[520px]/schedule:min-h-16', selected ? 'border-foreground bg-foreground text-background' : 'border-border bg-card hover:bg-accent')}
            >
              <span className="block text-[13px] font-medium"><span className="@[400px]/schedule:hidden">{format(date, 'EEEEE')}</span><span className="hidden @[400px]/schedule:inline">{format(date, 'EEE')}</span></span>
              <span className="block text-base font-semibold tabular-nums">{format(date, 'd')}</span>
              {count ? <span className="mx-auto mt-1 block h-1.5 w-1.5 rounded-full bg-current @[860px]/schedule:hidden" role="img" aria-label={`${count} scheduled`} /> : null}
            </button>
          );
        })}
      </div>
      <div className="mt-2 hidden grid-cols-7 gap-2 @[860px]/schedule:grid">
        {days.map((date) => {
          const entries = entriesByDay.get(dayKey(date)) ?? [];
          return (
            <div key={date.toISOString()} className="min-w-0 space-y-2">
              {entries.map((entry) => <button key={entry.key} type="button" onClick={() => onSelect(date)} title={entry.title} className={cn('block w-full min-w-0 rounded-lg px-2 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2', entryTone(entry))}><EntrySummary entry={entry} /></button>)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** The day is already the heading above, so this says what kind of thing it is. */
function whenLabel(entry: ScheduleEntry): string {
  if (!entry.allDay) return format(new Date(entry.startsAt), 'h:mm a');
  if (entry.kind === 'task') return 'Personal task';
  const day = parseISO(entry.dateKey);
  const due = 'due_at' in entry.source && entry.source.due_at;
  if (!due || !isSameDay(parseISO(due), day)) return 'Assigned work';
  return isToday(day) ? 'Due today' : 'Due ' + format(day, 'MMM d');
}

function AgendaEntry({ entry, onOpen }: { entry: ScheduleEntry; onOpen: (entry: ScheduleEntry) => void }) {
  const isSession = entry.kind === 'session';
  const syncFailed = isSession && entry.calendarStatus === 'failed';
  const syncPending = isSession && entry.calendarStatus !== 'synced' && !syncFailed;
  return (
    <article className="schedule-row">
      <span aria-hidden className="schedule-kind">{isSession ? <Video size={17} /> : entry.kind === 'task' ? <NotebookPen size={17} /> : <BookOpen size={17} />}</span>
      <div className="min-w-0">
      <h3 className="text-[15px] font-semibold leading-6">{entry.title}</h3>
      <p className="text-sm text-muted-foreground">
        {whenLabel(entry)}{isSession ? ' with Joshua' : ''}
      </p>
      {isSession ? <p className="text-sm text-muted-foreground">{Intl.DateTimeFormat().resolvedOptions().timeZone.replace(/_/g, ' ')}</p> : null}
      {syncPending ? <p className="mt-1 text-sm text-muted-foreground">Google Calendar invite syncing</p> : null}
      {syncFailed ? <p role="alert" className="mt-1 flex items-center gap-1.5 text-sm text-destructive"><CircleAlert className="h-4 w-4" />Calendar invite needs attention</p> : null}
      <div className="mt-3 flex flex-wrap gap-2 empty:hidden">
        {isSession && entry.meetUrl ? (
          <Button size="sm" asChild><a href={entry.meetUrl} target="_blank" rel="noreferrer">Join Meet<ExternalLink className="ml-1.5 h-3.5 w-3.5" /></a></Button>
        ) : null}
        {(entry.route || isSession) ? <Button size="sm" variant={isSession && entry.meetUrl ? 'outline' : 'default'} onClick={() => onOpen(entry)}>{isSession ? 'Manage booking' : 'Open work'}</Button> : null}
      </div>
      </div>
    </article>
  );
}

function SelectedDayAgenda({ date, entries, loading, partialError, following, onSelect, onOpen, onBook }: {
  date: Date; partialError: boolean; following: ScheduleEntry[]; onSelect: (day: Date) => void; entries: ScheduleEntry[]; loading: boolean; onOpen: (entry: ScheduleEntry) => void; onBook: () => void }) {
  return (
    <aside className="schedule-agenda min-w-0" aria-label={`Schedule for ${format(date, 'MMMM d')}`}>
      <header aria-live="polite">
        <span aria-hidden>{format(date, 'dd')}</span>
        <div>
          <h2 className="s-schedule-heading">{isToday(date) ? 'Today' : format(date, 'EEEE')}</h2>
          <p className="text-sm">{format(date, 'MMMM d, yyyy')}</p>
        </div>
      </header>
      {entries.map((entry) => <AgendaEntry key={entry.key} entry={entry} onOpen={onOpen} />)}
      {!entries.length ? (
        <div className="p-5">
          {loading ? <p className="text-sm text-muted-foreground">Loading your schedule…</p> : partialError ? <p className="text-sm">Some items are unavailable.</p> : (
            <>
              <p className="text-sm text-muted-foreground">Nothing scheduled.</p>
              <Button size="sm" variant="outline" className="mt-3 min-h-10" onClick={onBook}>Book a session</Button>
            </>
          )}
        </div>
      ) : null}
      {following.length > 0 && <section className="schedule-next">
        <h3>Next on your calendar</h3>
        {following.map(entry => <button key={entry.key} type="button" onClick={() => onSelect(parseISO(entry.dateKey))}>
          <time dateTime={entry.dateKey}>{format(parseISO(entry.dateKey), 'MMM d')}</time>
          <span>{entry.title}</span><ArrowUpRight size={15} aria-hidden />
        </button>)}
      </section>}
    </aside>
  );
}

/**
 * Seeing your calendar and adding to it are the same errand, so they are one
 * rail destination with two stage tabs rather than two sibling rail entries
 * that open unrelated-looking screens (2026-08-13 decision).
 *
 * `/schedule` and `/booking` both mount this shell and differ only in which tab
 * opens, so every existing link, redirect, and Classroom pill keeps working.
 */
type StageTab = 'schedule' | 'book';

const TAB_PATH: Record<StageTab, string> = { schedule: '/schedule', book: '/booking' };

export default function Schedule({ initialTab = 'schedule' }: { initialTab?: StageTab }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const classroom = useClassroomItems();
  const bookings = useBookingScheduleItems();
  const todo = useStudentTodo();
  const tab = initialTab;
  const [view, setView] = React.useState<ScheduleView>('month');
  const [focusedDate, setFocusedDate] = React.useState(() => startOfDay(new Date()));

  // Keep the tab and the URL in step so the surface stays linkable and the
  // browser back button moves between tabs the way a student expects.
  const selectTab = React.useCallback((next: StageTab) => {
    if (next !== tab) navigate(TAB_PATH[next]);
  }, [navigate, tab]);

  const entries = React.useMemo(
    () => buildScheduleEntries(classroom.data ?? [], bookings.data ?? [], todo.items),
    [classroom.data, bookings.data, todo.items],
  );
  const entriesByDay = React.useMemo(() => groupScheduleEntries(entries), [entries]);
  const focusedEntries = entriesByDay.get(dayKey(focusedDate)) ?? [];
  const loading = classroom.isLoading || bookings.isLoading || todo.loading;
  const partialError = classroom.isError || bookings.isError || Boolean(todo.error);

  const selectedKey = dayKey(focusedDate);
  const following = entries.filter(entry => entry.dateKey > selectedKey).slice(0, 3);
  const agendaContainer = React.useRef<HTMLDivElement>(null);
  const pickDate = (day: Date, reveal = true) => {
    setFocusedDate(day);
    const panel = agendaContainer.current;
    if (reveal && panel && panel.clientWidth > 0 && panel.clientWidth < 960) {
      requestAnimationFrame(() => panel.querySelector('aside')?.scrollIntoView({ block: 'nearest' }));
    }
  };

  const navLabel = view === 'month'
    ? format(focusedDate, 'MMMM yyyy')
    : `${format(startOfWeek(focusedDate), 'MMM d')} to ${format(endOfWeek(focusedDate), 'MMM d, yyyy')}`;

  const shift = (direction: -1 | 1) => setFocusedDate((current) => view === 'month'
    ? (direction < 0 ? subMonths(current, 1) : addMonths(current, 1))
    : (direction < 0 ? subWeeks(current, 1) : addWeeks(current, 1)));

  // Pointing at the tab is enough notice to have the open times ready.
  const warmBooking = () => { if (user?.id) prefetchBooking(queryClient, user.id); };

  // A session entry belongs to the Book tab, not a separate destination.
  const openEntry = (entry: ScheduleEntry) => {
    if (entry.kind === 'session') { selectTab('book'); return; }
    navigate(entry.route ?? '/schedule');
  };

  return (
    <div className="s-clean s-schedule-page @container/schedule pb-20">
      <header className="mb-3">
        <h1 className="s-schedule-title">Schedule</h1>
      </header>

      {/* Stage tabs. Sticky to the stage header so they stay put while the
          calendar scrolls under them. */}
      <div className="sticky top-0 z-20 mb-6 bg-background">
        <div role="tablist" aria-label="Schedule sections" className="flex gap-6 border-b border-border">
          {([['schedule', 'Schedule'], ['book', 'Book a session']] as [StageTab, string][]).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => selectTab(id)}
              onPointerEnter={id === 'book' ? warmBooking : undefined}
              onFocus={id === 'book' ? warmBooking : undefined}
              className={cn(
                'relative min-h-11 text-[15px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                tab === id ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {label}
              {tab === id ? <span aria-hidden className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-primary" /> : null}
            </button>
          ))}
        </div>
      </div>

      {tab === 'book' ? <BookingView /> : (
      <>
      <div className="schedule-toolbar mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-h-11 items-center gap-1">
          {view === 'today' ? <h2 className="s-schedule-heading">{format(new Date(), 'EEEE, MMMM d')}</h2> : (
            <>
              <h2 className="s-schedule-heading mr-2" aria-live="polite">{navLabel}</h2>
              <Button variant="ghost" size="icon" className="h-11 w-11" onClick={() => shift(-1)} aria-label={`Previous ${view}`}><ChevronLeft className="h-5 w-5" /></Button>
              <Button variant="ghost" size="icon" className="h-11 w-11" onClick={() => shift(1)} aria-label={`Next ${view}`}><ChevronRight className="h-5 w-5" /></Button>
              {!isToday(focusedDate) ? <Button variant="ghost" className="h-11 px-3 text-sm" onClick={() => setFocusedDate(startOfDay(new Date()))}>Back to today</Button> : null}
            </>
          )}
        </div>
        <div className="inline-flex rounded-xl bg-muted p-1" role="group" aria-label="Schedule view">
          {(['today', 'week', 'month'] as ScheduleView[]).map((option) => <button key={option} type="button" aria-pressed={view === option} onClick={() => setView(option)} className={cn('min-h-9 rounded-lg px-4 text-sm font-medium capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', view === option ? 'bg-card text-foreground shadow-[0_1px_3px_#0000001f]' : 'text-muted-foreground hover:text-foreground')}>{option}</button>)}
        </div>
      </div>

      {partialError ? <div role="alert" className="mb-5 flex items-start gap-2 rounded-xl border border-border bg-card px-4 py-3 text-sm text-foreground"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /><span>Some schedule information could not be refreshed. The items that loaded successfully are still shown.</span></div> : null}
      <p role="status" className="sr-only">{loading ? 'Loading your schedule' : ''}</p>

      {/* The calendar never waits for its entries. Three sources answer at three
          speeds, and the slowest used to hide the whole page behind a spinner. */}
      {view === 'today' ? <TodayAgenda partialError={partialError} entries={entriesByDay.get(dayKey(new Date())) ?? []} todo={todo} loading={loading} onOpenEntry={openEntry} /> : (
        <div ref={agendaContainer} className="schedule-layout grid gap-5 @[960px]/schedule:grid-cols-[minmax(0,1fr)_310px]">
          <div className="min-w-0">
            {view === 'month' ? <MonthGrid anchor={focusedDate} entriesByDay={entriesByDay} focusedDate={focusedDate} loading={loading} partialError={partialError} onSelect={pickDate} /> : <WeekView anchor={focusedDate} entriesByDay={entriesByDay} focusedDate={focusedDate} loading={loading} partialError={partialError} onSelect={pickDate} />}
            <div className="schedule-key" aria-label="Calendar key" role="group">
              <span>Session</span><span>Assigned work</span><span>Personal task</span>
            </div>
          </div>
          <SelectedDayAgenda following={following} onSelect={setFocusedDate} partialError={partialError} date={focusedDate} entries={focusedEntries} loading={loading} onOpen={openEntry} onBook={() => selectTab('book')} />
        </div>
      )}
      </>
      )}
    </div>
  );
}
