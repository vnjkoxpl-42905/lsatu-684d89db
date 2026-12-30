import * as React from 'react';
import { Link } from 'react-router-dom';
import { Check, X } from 'lucide-react';
import ParticleBust from './ParticleBust';
import {
  BOOTCAMPS,
  CONSULTATION_PATH,
  FEATURES,
  QUESTION_TYPES,
  SAMPLE,
  STEPS,
  WEEK,
  type FeatureId,
} from './entryContent';
import './entry.css';

/**
 * The public entry page (logged-out /auth).
 *
 * Five parts, each with one job: say what this is, show the product, show what
 * Logical Reasoning asks, say how tutoring starts, ask for the consultation.
 * One moving thing per screen: the marble film, the particle bust, the scales.
 */

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Plays a muted film only while it is on screen. Reduced motion keeps the still. */
function Film({ src, poster, className, eager }: { src: string; poster: string; className: string; eager?: boolean }) {
  const ref = React.useRef<HTMLVideoElement>(null);
  const [reduced] = React.useState(prefersReducedMotion);

  React.useEffect(() => {
    const video = ref.current;
    if (!video || typeof IntersectionObserver === 'undefined') return;
    let wanted = false;
    let retry = 0;
    // play() can reject when a pause() races it mid-scroll; try again shortly.
    const play = () => {
      if (!wanted || document.hidden) return;
      void video.play()?.catch(() => {
        window.clearTimeout(retry);
        retry = window.setTimeout(play, 350);
      });
    };
    const io = new IntersectionObserver(([entry]) => {
      wanted = entry.isIntersecting;
      if (wanted) play();
      else video.pause();
    }, { threshold: 0.05 });
    io.observe(video);
    document.addEventListener('visibilitychange', play);
    return () => {
      window.clearTimeout(retry);
      io.disconnect();
      document.removeEventListener('visibilitychange', play);
    };
  }, []);

  return (
    <div className={className} aria-hidden="true">
      {reduced ? (
        <img src={poster} alt="" />
      ) : (
        <video ref={ref} muted loop playsInline preload={eager ? 'auto' : 'none'} poster={poster}>
          <source src={src} type="video/mp4" />
        </video>
      )}
    </div>
  );
}

export function EntryNav({ onSignIn }: { onSignIn: () => void }) {
  const [scrolled, setScrolled] = React.useState(false);
  React.useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return (
    <header className={`entry-nav${scrolled ? ' is-scrolled' : ''}`}>
      <div className="entry-wrap entry-nav-inner">
        <Link to="/" className="entry-wordmark" aria-label="LSAT U home">LSAT <em>U</em></Link>
        <nav aria-label="Main">
          <a href="#inside" className="entry-nav-link">What's inside</a>
          <a href="#tutoring" className="entry-nav-link">Tutoring</a>
          <button type="button" className="entry-btn entry-btn-line" onClick={onSignIn}>Sign in</button>
        </nav>
      </div>
    </header>
  );
}

export function EntryHero({ onSignUp }: { onSignUp: () => void }) {
  // The 720p cut is a quarter of the size and holds up under the overlay.
  const film = typeof window !== 'undefined' && window.innerWidth >= 1800 ? '/auth/bust-loop.mp4' : '/auth/bust-loop-sd.mp4';
  return (
    <section className="entry-hero" aria-labelledby="entry-title">
      <Film src={film} poster="/auth/bust.jpg" className="entry-hero-film" eager />
      <div className="entry-wrap entry-hero-copy">
        <h1 id="entry-title">LSAT prep with a real teacher in it.</h1>
        <p>
          You work one to one with Joshua. Between sessions you practice on LSAT U, where he sets
          your work and sees what you missed.
        </p>
        <div className="entry-actions">
          <Link to={CONSULTATION_PATH} className="entry-btn entry-btn-solid">Book a free consultation</Link>
          <button type="button" className="entry-btn entry-btn-line" onClick={onSignUp}>Create an account</button>
        </div>
      </div>
    </section>
  );
}

function DrillPanel() {
  return (
    <div className="entry-q">
      <div>
        <p className="entry-panel-label">Logical Reasoning · {SAMPLE.type}</p>
        <p>{SAMPLE.stimulus}</p>
      </div>
      <div>
        <p className="entry-q-stem">{SAMPLE.stem}</p>
        <ul>
          {SAMPLE.choices.map((c) => (
            <li key={c.letter} data-state={c.state}>
              <b>{c.letter}</b>
              <span>
                {c.text}
                {c.state === 'picked' && <small><X size={14} aria-hidden="true" /> Your answer</small>}
                {c.state === 'correct' && <small><Check size={14} aria-hidden="true" /> Correct answer</small>}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function JournalPanel() {
  return (
    <dl className="entry-journal">
      {SAMPLE.journal.map((row) => (
        <div key={row.label}>
          <dt>{row.label}</dt>
          <dd>{row.text}</dd>
        </div>
      ))}
    </dl>
  );
}

function BootcampPanel() {
  return (
    <ul className="entry-rows">
      {BOOTCAMPS.map((b) => (
        <li key={b.title} data-anchor={b.match || undefined}>
          <span><strong>{b.title}</strong><small>{b.note}</small></span>
          {b.match && <em>Covers the question you missed</em>}
        </li>
      ))}
    </ul>
  );
}

function WeekPanel() {
  return (
    <ol className="entry-rows">
      {WEEK.map((t) => (
        <li key={t.title} data-anchor={t.status === 'In progress' || undefined}>
          <span><strong>{t.title}</strong><small>{t.meta}</small></span>
          <em>{t.status}</em>
        </li>
      ))}
    </ol>
  );
}

const PANELS: Record<FeatureId, () => JSX.Element> = {
  drill: DrillPanel,
  journal: JournalPanel,
  bootcamps: BootcampPanel,
  week: WeekPanel,
};

export function EntryFeatures() {
  const [active, setActive] = React.useState<FeatureId>('drill');
  const tabs = React.useRef<Partial<Record<FeatureId, HTMLButtonElement | null>>>({});

  const onKeyDown = (e: React.KeyboardEvent) => {
    const i = FEATURES.findIndex((f) => f.id === active);
    const last = FEATURES.length - 1;
    const next =
      e.key === 'ArrowDown' || e.key === 'ArrowRight' ? (i === last ? 0 : i + 1)
      : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? (i === 0 ? last : i - 1)
      : e.key === 'Home' ? 0
      : e.key === 'End' ? last
      : -1;
    if (next < 0) return;
    e.preventDefault();
    const id = FEATURES[next].id;
    setActive(id);
    tabs.current[id]?.focus();
  };

  const feature = FEATURES.find((f) => f.id === active)!;

  return (
    <section className="entry-section" id="inside" aria-labelledby="inside-title">
      <div className="entry-wrap">
        <h2 id="inside-title">Miss a question, then find out why.</h2>
        <p className="entry-lede">Here is one missed question, followed through the four things you'll use most.</p>
        <div className="entry-features">
          <div role="tablist" aria-label="What's inside LSAT U" className="entry-tabs" onKeyDown={onKeyDown}>
            {FEATURES.map((f) => (
              <button
                key={f.id}
                ref={(el) => { tabs.current[f.id] = el; }}
                type="button"
                role="tab"
                id={`tab-${f.id}`}
                aria-selected={f.id === active}
                aria-controls="entry-panel"
                tabIndex={f.id === active ? 0 : -1}
                onClick={() => setActive(f.id)}
              >
                {f.name}
              </button>
            ))}
          </div>
          <div role="tabpanel" id="entry-panel" aria-labelledby={`tab-${active}`} tabIndex={0} className="entry-panel">
            <p className="entry-panel-body">{feature.body}</p>
            {/* All four stay mounted in one grid cell, so the panel keeps the
                tallest height and the page never jumps when a tab changes. */}
            <div className="entry-stack">
              {FEATURES.map(({ id }) => {
                const Panel = PANELS[id];
                return <div key={id} data-active={id === active} aria-hidden={id !== active}><Panel /></div>;
              })}
            </div>
          </div>
        </div>
        <p className="entry-note">
          Practice exams, timed sections, and Reading Comprehension are in there too.
        </p>
      </div>
    </section>
  );
}

export function EntryQuestionTypes() {
  const [active, setActive] = React.useState(0);
  return (
    <section className="entry-section entry-dark" aria-labelledby="types-title">
      <div className="entry-wrap entry-types">
        <div>
          <h2 id="types-title">Logical Reasoning asks 18 kinds of questions.</h2>
          <p className="entry-lede">Knowing which one you're on tells you what to look for. Pick one.</p>
          <ul>
            {QUESTION_TYPES.map((t, i) => (
              <React.Fragment key={t.name}>
                <li>
                  <button type="button" aria-pressed={i === active} onClick={() => setActive(i)}>{t.name}</button>
                </li>
                {/* Small screens: the answer opens under the row that was tapped,
                    since the bust and its caption sit below the whole list. */}
                {i === (active | 1) && (
                  <li className="entry-type-answer" aria-hidden="true">{QUESTION_TYPES[active].asks}</li>
                )}
              </React.Fragment>
            ))}
          </ul>
        </div>
        <div className="entry-bust">
          <div className="entry-bust-canvas"><ParticleBust /></div>
          <p aria-live="polite">
            <span>{QUESTION_TYPES[active].name}</span>
            {QUESTION_TYPES[active].asks}
          </p>
        </div>
      </div>
    </section>
  );
}

export function EntryTutoring() {
  return (
    <section className="entry-section" id="tutoring" aria-labelledby="tutoring-title">
      <div className="entry-wrap">
        <h2 id="tutoring-title">How tutoring works</h2>
        <ol className="entry-steps">
          {STEPS.map((s) => (
            <li key={s.title}>
              <h3>{s.title}</h3>
              <p>{s.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function EntryClose({ onSignIn }: { onSignIn: () => void }) {
  return (
    <section className="entry-close" aria-labelledby="close-title">
      <Film src="/auth/justice-loop.mp4" poster="/auth/justice.jpg" className="entry-close-film" />
      <div className="entry-wrap entry-close-copy">
        <h2 id="close-title">Bring the question you keep getting wrong.</h2>
        <p>The consultation is free and takes 30 minutes.</p>
        <div className="entry-actions">
          <Link to={CONSULTATION_PATH} className="entry-btn entry-btn-solid">Book a free consultation</Link>
          <button type="button" className="entry-btn entry-btn-line" onClick={onSignIn}>Sign in</button>
        </div>
      </div>
    </section>
  );
}

export function EntryFooter() {
  return (
    <footer className="entry-footer">
      <div className="entry-wrap">
        <span>LSAT U by Aspiring Attorneys</span>
        <span>© {new Date().getFullYear()}</span>
      </div>
    </footer>
  );
}
