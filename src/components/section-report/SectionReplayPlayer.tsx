import * as React from 'react';
import { ChevronLeft, ChevronRight, Flag, Pause, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { questionBank } from '@/lib/questionLoader';
import { buildSectionReplay, sectionReplayAt, type ReplayQuestion, type SectionReplay } from '@/lib/sectionReplay';
import { cn } from '@/lib/utils';

type QuestionText = {
  stimulus?: string;
  questionStem: string;
  answerChoices: Record<string, string>;
};

const letters = ['A', 'B', 'C', 'D', 'E'];
const speeds = [1, 2, 4, 8];

function clock(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

interface SectionReplayEntryProps {
  eventsJson: unknown;
  questions: ReplayQuestion[];
  savedTimeMs: number;
  fixtureText?: Record<string, QuestionText>;
}

export function SectionReplayEntry({ eventsJson, questions, savedTimeMs, fixtureText }: SectionReplayEntryProps) {
  const replay = React.useMemo(
    () => buildSectionReplay(eventsJson, questions, savedTimeMs),
    [eventsJson, questions, savedTimeMs],
  );
  const [open, setOpen] = React.useState(false);

  if (eventsJson == null) {
    return <p className="text-sm text-muted-foreground">Replay is available for sections finished from 1 Dec 2026.</p>;
  }
  if (!replay) {
    return <p className="text-sm text-muted-foreground">There’s no replay for this section.</p>;
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Play className="mr-2 size-4" aria-hidden="true" />
          Replay
        </Button>
      </DialogTrigger>
      <DialogContent className="light flex h-[100dvh] max-h-[100dvh] max-w-[58rem] flex-col gap-0 overflow-hidden border-stone-200 bg-stone-50 p-0 text-stone-900 motion-reduce:!animate-none motion-reduce:!transition-none sm:h-[min(46rem,92dvh)] sm:rounded-2xl">
        {open && <SectionReplayPlayer replay={replay} fixtureText={fixtureText} />}
      </DialogContent>
    </Dialog>
  );
}

function SectionReplayPlayer({ replay, fixtureText }: { replay: SectionReplay; fixtureText?: Record<string, QuestionText> }) {
  const [atMs, setAtMs] = React.useState(0);
  const [playing, setPlaying] = React.useState(false);
  const [speed, setSpeed] = React.useState(1);
  const [bankReady, setBankReady] = React.useState(() => questionBank.isReady());
  const [loadingText, setLoadingText] = React.useState(!fixtureText && !bankReady);
  const playhead = React.useRef(0);
  const questionPane = React.useRef<HTMLElement>(null);
  const body = React.useRef<HTMLDivElement>(null);
  const maxTime = React.useMemo(() => {
    const final = sectionReplayAt(replay, replay.endMs);
    return Math.max(1, ...Array.from(final.questions.values(), ({ timeMs }) => timeMs));
  }, [replay]);

  React.useEffect(() => {
    if (fixtureText || bankReady) return;
    let active = true;
    void questionBank.load().then(() => {
      if (active) setBankReady(true);
    }).catch(() => {
      // The recorded choices can still be played back without the question text.
    }).finally(() => {
      if (active) setLoadingText(false);
    });
    return () => { active = false; };
  }, [fixtureText, bankReady]);

  React.useEffect(() => {
    if (!playing) return;
    const initialTime = playhead.current;
    const started = performance.now();
    const tick = window.setInterval(() => {
      const elapsed = Math.floor((performance.now() - started) * speed);
      const next = Math.min(replay.endMs, initialTime + elapsed);
      playhead.current = next;
      setAtMs(next);
      if (next === replay.endMs) setPlaying(false);
    }, 50);
    return () => window.clearInterval(tick);
  }, [playing, replay.endMs, speed]);

  const seek = (time: number) => {
    setPlaying(false);
    playhead.current = time;
    setAtMs(time);
  };
  const atEnd = atMs >= replay.endMs;
  const togglePlay = () => {
    if (atEnd) seek(0);
    setPlaying(!playing);
  };

  const previous = replay.questionChanges.reduce<number | undefined>(
    (latest, time) => time < atMs ? time : latest, undefined,
  );
  const next = replay.questionChanges.find((time) => time > atMs);
  const { currentQid, questions } = sectionReplayAt(replay, atMs);
  const current = replay.questions.find(({ qid }) => qid === currentQid);
  const active = current ? questions.get(current.qid) : undefined;
  const text = current
    ? (fixtureText ? fixtureText[current.qid] : bankReady ? questionBank.getQuestion(current.qid) : undefined)
    : undefined;

  React.useLayoutEffect(() => {
    if (questionPane.current) questionPane.current.scrollTop = 0;
    if (body.current) body.current.scrollTop = 0;
  }, [currentQid]);

  return (
    <>
      <header className="shrink-0 border-b border-stone-200 px-4 pb-3 pt-5 sm:px-6">
        <DialogTitle className="pr-8 font-serif text-2xl">Section replay</DialogTitle>
        <DialogDescription className="sr-only">Replay your first pass through this section.</DialogDescription>
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <Button variant="outline" className="h-11 px-3" disabled={replay.endMs === 0} onClick={togglePlay}>
            {playing ? <Pause className="mr-1.5 size-4" aria-hidden="true" /> : <Play className="mr-1.5 size-4" aria-hidden="true" />}
            {playing ? 'Pause' : atEnd && replay.endMs > 0 ? 'Play again' : 'Play'}
          </Button>
          <Button variant="ghost" size="icon" className="size-11" aria-label="Previous question change"
            disabled={previous === undefined} onClick={() => seek(previous!)}>
            <ChevronLeft className="size-5" aria-hidden="true" />
          </Button>
          <Button variant="ghost" size="icon" className="size-11" aria-label="Next question change"
            disabled={next === undefined} onClick={() => seek(next!)}>
            <ChevronRight className="size-5" aria-hidden="true" />
          </Button>
          <label className="ml-auto flex items-center gap-2 text-sm font-medium">
            Speed
            <select className="h-11 rounded-md border border-input bg-background px-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
              value={speed} onChange={(event) => setSpeed(Number(event.currentTarget.value))}>
              {speeds.map((rate) => <option key={rate} value={rate}>{rate}x</option>)}
            </select>
          </label>
        </div>
        <div className="mt-2 grid grid-cols-[1fr_auto] items-center gap-3">
          <input type="range" min={0} max={replay.endMs} step={1} value={atMs}
            disabled={replay.endMs === 0} aria-label="Replay timeline"
            aria-valuetext={`${clock(atMs)} of ${clock(replay.endMs)}`}
            className="h-8 w-full min-w-0 cursor-pointer accent-stone-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
            onChange={(event) => seek(Number(event.currentTarget.value))}
            onKeyDown={(event) => {
              const direction = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
              if (!direction) return;
              event.preventDefault();
              seek(Math.min(replay.endMs, Math.max(0, atMs + direction * 1000)));
            }}
          />
          <span className="whitespace-nowrap text-sm tabular-nums">{clock(atMs)} / {clock(replay.endMs)}</span>
        </div>
        {(replay.truncated || replay.endsEarly) && (
          <p className="mt-1 text-sm text-muted-foreground">The recording ends before the section finishes.</p>
        )}
      </header>

      <div ref={body} className="min-h-0 flex-1 overflow-y-auto sm:grid sm:grid-cols-[minmax(0,1fr)_14rem] sm:overflow-hidden">
        <section ref={questionPane} aria-label="Recorded question" className="space-y-4 px-4 py-5 sm:overflow-y-auto sm:px-6">
          {current && active ? (
            <>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h3 className="text-base font-semibold">Question {current.qnum}</h3>
                {active.flagged && <span className="inline-flex items-center gap-1 text-sm"><Flag className="size-4" aria-hidden="true" /> Flagged</span>}
              </div>
              {text ? (
                <>
                  {text.stimulus && <p className="whitespace-pre-wrap text-base leading-relaxed">{text.stimulus}</p>}
                  <p className="text-base font-medium leading-relaxed">{text.questionStem}</p>
                </>
              ) : <p className="text-sm text-muted-foreground">{loadingText ? 'Loading question text…' : 'Question text is unavailable.'}</p>}
              <ul className="space-y-2" aria-label="Answer choices">
                {letters.map((letter) => {
                  const selected = active.pick === letter;
                  const crossed = active.crossed.has(letter);
                  return (
                    <li key={letter} className={cn('flex gap-3 rounded-lg border px-3 py-2 text-sm leading-relaxed',
                      selected ? 'border-foreground/45 bg-stone-200/65' : 'border-border')}>
                      <span className="shrink-0 font-semibold">{letter}</span>
                      <span className="min-w-0 flex-1">
                        <span className={crossed ? 'line-through' : undefined}>{text?.answerChoices[letter]}</span>
                        {(selected || crossed) && (
                          <span className="block text-xs font-medium text-muted-foreground">
                            {selected && crossed ? 'Selected · Crossed out' : selected ? 'Selected' : 'Crossed out'}
                          </span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              {replay.questionChanges.length ? 'Replay starts before the first question opens.' : 'No question visits were recorded.'}
            </p>
          )}
        </section>
        <section aria-label="Recorded time by question" className="border-t border-stone-200 bg-white px-4 py-5 sm:overflow-y-auto sm:border-l sm:border-t-0">
          <h3 className="text-sm font-semibold">Recorded time by question</h3>
          <ol className="mt-3 space-y-2">
            {replay.questions.map(({ qid, qnum }) => {
              const timeMs = questions.get(qid)!.timeMs;
              return (
                <li key={qid} className={cn('grid grid-cols-[2.3rem_minmax(0,1fr)_3rem] items-center gap-2 rounded px-1 py-1 text-xs tabular-nums',
                  currentQid === qid && 'bg-stone-200/65 font-semibold')}
                  aria-current={currentQid === qid ? 'true' : undefined}>
                  <span><span className="sr-only">Question </span><span aria-hidden="true">Q</span>{qnum}</span>
                  <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-border">
                    <span className="block h-full rounded-full bg-stone-600" style={{ width: `${timeMs / maxTime * 100}%` }} />
                  </span>
                  <span className="text-right">{clock(timeMs)}</span>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </>
  );
}
