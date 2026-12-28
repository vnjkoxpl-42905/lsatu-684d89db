import '@/components/student693/material.css';
import './overview.css';
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { reveal } from '@/components/review/reveal';
import { usePracticeRating } from '@/hooks/usePracticeRating';
import { MIN_RATED_ANSWERS } from '@/lib/practiceRating';
import { isReviewableSitting, performanceSeries, type Sitting, type SittingKind } from '@/lib/studentAnalytics';

const KINDS: Array<[SittingKind, string, string]> = [['preptest', 'PrepTests', 'PrepTest'], ['section', 'Sections', 'Section'], ['drill', 'Drills', 'Drill']];
const RANGES: Array<[string, number | null]> = [['All time', null], ['Last 14 days', 14], ['Last 21 days', 21], ['Last 30 days', 30], ['Last 60 days', 60]];
/** Rows shown before "Show all". */
const FIRST_ROWS = 8;
const shortDay = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const longDay = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
const questions = (n: number) => `${n} ${n === 1 ? 'question' : 'questions'}`;

type Track = { rating: number; count: number };

function Rating() {
  const { profile, loading, error, partial, refresh } = usePracticeRating();
  if (!profile)
    return (
      <section className="ov-rating s-slab" aria-label="Practice rating">
        <div className="ov-main"><h2>Practice rating</h2>
          <p role="status">{loading ? 'Loading your rating…' : <>Your rating could not be loaded.{error && <> <button type="button" onClick={() => void refresh()}>Try again</button></>}</>}</p>
        </div>
      </section>
    );
  const figure = (track: Track) => {
    const more = Math.max(0, MIN_RATED_ANSWERS - track.count);
    return more
      ? <><strong data-waiting>{more} more</strong><span>to answer before it is rated</span><i aria-hidden="true"><b style={{ width: `${(100 * track.count) / MIN_RATED_ANSWERS}%` }} /></i></>
      : <><strong>{Math.round(track.rating)}</strong><span>from {questions(track.count)}</span></>;
  };
  const skills = [...profile.bySkill].filter(([, track]) => track.count >= MIN_RATED_ANSWERS).sort(([a], [b]) => a.localeCompare(b));
  const { calibration } = profile;
  const share = (n: number) => Math.round((100 * n) / calibration.count);
  return (
    <section className="ov-rating s-slab" aria-label="Practice rating">
      <div className="ov-main"><h2>Practice rating</h2>{figure(profile.overall)}</div>
      <dl>
        <div><dt>Logical Reasoning</dt><dd>{figure(profile.LR)}</dd></div>
        <div><dt>Reading Comprehension</dt><dd>{figure(profile.RC)}</dd></div>
      </dl>
      <details>
        <summary>How this rating works<ChevronDown size={16} aria-hidden="true" /></summary>
        <div>
          <p>Everyone starts at 1500, and only your first try at a question counts. A harder question moves the rating more when you get it right, and an easier one moves it more when you miss it.</p>
          {(partial || profile.eligibleCount > profile.overall.count) && <p>Some answers could not be rated.</p>}
          {calibration.count >= MIN_RATED_ANSWERS && <p>Across {questions(calibration.count)}, the rating expected {share(calibration.expectedCorrect)}% right and you got {share(calibration.actualCorrect)}%.</p>}
          {skills.length > 0 && <>
            <h3>By question type</h3>
            <dl>{skills.map(([key, track]) => <div key={key}><dt>{key.slice(3)} <span>{key.slice(0, 2)}</span></dt><dd>{Math.round(track.rating)} <span>from {track.count}</span></dd></div>)}</dl>
          </>}
        </div>
      </details>
    </section>
  );
}

/** A PrepTest is a real scaled score, so it is the solid point. A section or drill is an estimate, so it stays open. */
function Point({ cx, cy, payload }: { cx?: number; cy?: number; payload?: { kind: SittingKind } }) {
  if (cx == null || cy == null || !payload) return null;
  const solid = payload.kind === 'preptest';
  return <circle cx={cx} cy={cy} r={solid ? 6 : payload.kind === 'section' ? 5 : 3.5} fill={solid ? 'var(--msg-ink)' : 'var(--msg-panel)'} stroke={solid ? 'var(--msg-panel)' : 'var(--msg-ink)'} strokeWidth={2} />;
}

function Scores({ sittings }: { sittings: Sitting[] }) {
  const [include, setInclude] = useState<Record<SittingKind, boolean>>({ preptest: true, section: true, drill: true });
  const [range, setRange] = useState<number | null>(null);
  const points = useMemo(() => {
    const now = Date.now();
    return performanceSeries(sittings.filter((s) => Date.parse(s.date) <= now), include, range ? new Date(now - range * 864e5).toISOString() : null)
      .map((p, i) => ({ ...p, at: i, day: shortDay(p.date) }));
  }, [sittings, include, range]);
  const values = points.flatMap((p) => (p.br == null ? [p.score] : [p.score, p.br]));
  const low = Math.max(120, Math.floor((Math.min(...values) - 3) / 10) * 10);
  const high = Math.min(180, Math.ceil((Math.max(...values) + 3) / 10) * 10);
  const last = points[points.length - 1];
  const reviewed = points.some((p) => p.br != null);
  return (
    <section className="ov-card" aria-label="Your scores over time">
      <header>
        <div><h2>Your scores over time</h2>{last && <p>Latest: about {last.score}, from {last.title} on {last.day}.</p>}</div>
        <select aria-label="Time range" value={range ?? ''} onChange={(e) => setRange(e.target.value ? Number(e.target.value) : null)}>
          {RANGES.map(([label, days]) => <option key={label} value={days ?? ''}>{label}</option>)}
        </select>
      </header>
      <div className="ov-key">
        <div role="group" aria-label="Scores to include">
          {KINDS.map(([kind, label]) => (
            <button key={kind} type="button" data-kind={kind} aria-pressed={include[kind]} onClick={() => setInclude((now) => ({ ...now, [kind]: !now[kind] }))}><i aria-hidden="true" />{label}</button>
          ))}
        </div>
        {reviewed && <span><i aria-hidden="true" />Blind review</span>}
      </div>
      {points.length ? (
        <div className="ov-chart" role="img" aria-label={`${points.length} scores, from about ${points[0].score} on ${points[0].day} to about ${last.score} on ${last.day}. Each one is listed below.`}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={points} margin={{ top: 14, right: 22, left: 0, bottom: 2 }}>
              <defs><linearGradient id="ov-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--msg-ink)" stopOpacity={0.16} /><stop offset="1" stopColor="var(--msg-ink)" stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid stroke="var(--msg-line)" vertical={false} />
              <XAxis dataKey="at" padding={{ left: 14, right: 4 }} tickFormatter={(at: number) => points[at]?.day ?? ''} tick={{ fontSize: 13, fill: 'var(--msg-meta)' }} tickLine={false} axisLine={{ stroke: 'var(--msg-line)' }} tickMargin={10} minTickGap={28} />
              <YAxis domain={[low, high]} ticks={Array.from({ length: (high - low) / 10 + 1 }, (_, i) => low + i * 10)} tick={{ fontSize: 13, fill: 'var(--msg-meta)' }} tickLine={false} axisLine={false} width={40} />
              <Tooltip cursor={{ stroke: 'var(--msg-ink)', strokeOpacity: 0.35 }} content={({ active, payload }) => {
                const p = active && (payload?.[0]?.payload as typeof points[number] | undefined);
                return p ? <div className="ov-tip"><b>{p.score}</b><span>{p.title}<br />{longDay(p.date)}{p.br != null && <><br />Blind review: about {p.br}</>}</span></div> : null;
              }} />
              <Area type="monotone" dataKey="score" stroke="none" fill="url(#ov-fill)" isAnimationActive={false} activeDot={false} />
              <Line type="monotone" dataKey="br" stroke="var(--msg-meta)" strokeDasharray="3 5" strokeWidth={2} dot={{ r: 3, fill: 'var(--msg-meta)', strokeWidth: 0 }} connectNulls isAnimationActive={false} />
              <Line type="monotone" dataKey="score" stroke="var(--msg-ink)" strokeWidth={2} dot={<Point />} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      ) : <p className="ov-empty">No finished work in this range.</p>}
      <p className="ov-note">A PrepTest shows its scaled score. A section or drill shows about what that percent would score on a full test.</p>
    </section>
  );
}

/** Right the first time, then what blind review added on top of it. */
function ScoreBar({ sitting: { score, br } }: { sitting: Sitting }) {
  const at = score ? (score.kind === 'scaled' ? ((score.value - 120) / 60) * 100 : score.value) : 0;
  const gain = score?.kind === 'percent' && br ? Math.max(0, br.value - score.value) : 0;
  return <i className="ov-bar" aria-hidden="true"><b style={{ width: `${at}%` }} />{gain > 0 && <b data-review style={{ width: `${gain}%` }} />}</i>;
}

function Sittings({ sittings, onOpen, returnRow }: { sittings: Sitting[]; onOpen: (s: Sitting) => void; returnRow: MutableRefObject<string | null> }) {
  const list = useRef<HTMLUListElement>(null);
  const [filter, setFilter] = useState<'all' | SittingKind>('all');
  const [all, setAll] = useState(() => sittings.findIndex((s) => s.id === returnRow.current) >= FIRST_ROWS);
  useEffect(() => {
    const row = returnRow.current && [...(list.current?.querySelectorAll<HTMLElement>('[data-sitting]') ?? [])].find((node) => node.dataset.sitting === returnRow.current);
    returnRow.current = null;
    if (row) reveal(row, false);
  }, [returnRow]);
  const matching = sittings.filter((s) => filter === 'all' || s.kind === filter);
  const rows = all ? matching : matching.slice(0, FIRST_ROWS);
  return (
    <section className="ov-card" aria-label="Practice history">
      <header>
        <div><h2>Your tests, sections and drills</h2><p>Open one to go through it question by question.</p></div>
        <div className="ov-switch" role="group" aria-label="Kind of practice">
          {([['all', 'All'], ...KINDS] as const).map(([kind, label]) => <button key={kind} type="button" aria-pressed={filter === kind} onClick={() => setFilter(kind)}>{label}</button>)}
        </div>
      </header>
      {rows.length ? (
        <ul ref={list}>
          {rows.map((s) => (
            <li key={s.id}>
              <button type="button" data-sitting={s.id} onClick={() => onOpen(s)} disabled={!s.drillRunId && !isReviewableSitting(s)}>
                <span><strong>{s.title}</strong><small>{s.subtitle}{s.subtitle && ', '}{longDay(s.date)}{!s.completed && <em>In progress</em>}</small></span>
                <ScoreBar sitting={s} />
                <span className="ov-score">{s.score ? <>{s.score.value}{s.score.kind === 'percent' && <small>%</small>}</> : <small>No score</small>}</span>
                <span className="ov-review">{s.br ? `${s.br.value}% after blind review` : ''}</span>
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="ov-empty">{filter === 'all' ? 'Finish a drill, a section or a PrepTest and it will be listed here.' : 'None of these yet.'}</p>}
      {matching.length > rows.length && <button type="button" className="ov-more" onClick={() => setAll(true)}>Show all {matching.length}</button>}
    </section>
  );
}

/** How am I doing overall? The rating, the scores over time, and every sitting behind them. */
export default function StudentOverview(props: { sittings: Sitting[]; onOpen: (s: Sitting) => void; returnRow: MutableRefObject<string | null> }) {
  return <div className="ov s-material"><Rating /><Scores sittings={props.sittings} /><Sittings {...props} /></div>;
}
