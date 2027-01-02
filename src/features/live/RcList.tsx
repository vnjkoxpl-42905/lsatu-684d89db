import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { loadRcIndex, loadRcQuestionIndex } from "@/features/rc/lib/rcBank";
import { Find, Line, LinedUp, More, SHOWN, noteOn, sieve, type Chooser } from "./parts";
import { passageOf, rcKey } from "./rc";
import { titleOf } from "./useAsked";
import { usePickerHistory } from "./PickerHistory";

/** Every passage and its questions, found by number, type, topic or title. */
async function shelf() {
  const [index, flat] = await Promise.all([loadRcIndex(), loadRcQuestionIndex()]);
  const about = new Map(index.preptests.flatMap((t) => t.passages.map((p) => [p.passageId, { ...p, pt: t.preptest }] as const)));
  const sets = new Map<number, { id: string; bankId: string; title: string; sub: string; hay: string }[]>();
  for (const q of [...flat.questions].sort((a, b) => a.position - b.position)) {
    const p = about.get(q.passageId);
    if (!p) continue;
    const set = sets.get(q.passageId) ?? [];
    sets.set(q.passageId, [...set, {
      id: rcKey(q), bankId: `rc:${q.questionId}`, title: titleOf({ pt: q.preptest, section: q.section, qnum: q.position }), sub: `${q.questionType}${q.difficulty ? ` · Level ${q.difficulty}` : ""}`,
      hay: ` pt${q.preptest} s${q.section} p${q.setNumber} q${q.position} ${q.questionType} level${q.difficulty} ${q.features.join(" ")} ${p.title} ${p.topic} ${q.prompt ?? ""}`.toLowerCase(),
    }]);
  }
  return [...about.values()].filter((p) => sets.has(p.passageId)).sort((a, b) => a.pt - b.pt || a.section - b.section || a.setNumber - b.setNumber).map((p) => ({
    passageId: p.passageId, questions: sets.get(p.passageId)!, title: `PrepTest ${p.pt} · Section ${p.section} · Passage ${p.setNumber}`,
    sub: [p.title?.trim(), p.topic, p.format === "Comparative" && "Comparative", `${p.questionCount} questions`].filter(Boolean).join(" · "),
    hay: ` pt${p.pt} s${p.section} p${p.setNumber} ${p.title} ${p.topic} ${p.format === "Comparative" ? "comparative" : ""} ${p.frameworks.join(" ")} level${p.difficulty} ${p.firstWords}`.toLowerCase(),
  }));
}

export function RcList({ state, queue, onSend, onQueue }: Chooser) {
  const history = usePickerHistory();
  const [find, setFind] = React.useState("");
  const typed = React.useDeferredValue(find);
  const { data, isPending, refetch } = useQuery({ queryKey: ["live-rc-shelf"], queryFn: shelf, staleTime: Infinity });
  const on = data?.find((p) => p.passageId === passageOf(state?.cur));
  const { passages, questions } = React.useMemo(() => ({ passages: sieve(data ?? [], typed), questions: typed.trim() ? sieve((data ?? []).flatMap((p) => p.questions), typed) : [] }), [data, typed]);
  const shown = passages.slice(0, SHOWN), rows = questions.slice(0, Math.max(0, SHOWN - shown.length)), more = passages.length + questions.length - shown.length - rows.length;
  const rest = { queue, onSend, onQueue }, line = (q: { id: string; bankId: string; title: string; sub: string }) => <Line key={q.id} ids={[q.id]} title={q.title} sub={q.sub} disabled={state?.cur === q.id} note={noteOn(state, q.id) || history.label?.([q])} {...rest} />;
  const ours = new Set(on?.questions.map((q) => q.id));
  return (
    <>
      <Find value={find} set={setFind} label="Find a passage or question" hint="PT101 S1 P2, Main Point, Law, or a title" />
      <ul className="live-list">
        {!find && on && <><li className="live-set">This passage</li>{on.questions.map(line)}</>}
        {state && !find && <LinedUp {...rest} shown={queue.filter((x) => !ours.has(x))} />}
        {!find && (on || queue.length > 0) && <li className="live-set">All passages</li>}
        {history.notice}
        {shown.map((p) => {
          const ids = p.questions.map((q) => q.id), here = p === on;
          return <Line key={p.passageId} ids={ids} title={p.title} sub={p.sub} disabled={here} note={here ? "On screen" : ids.some((id) => state?.items[id]) ? "Opened" : history.label?.(p.questions)} {...rest} />;
        })}
        {rows.map(line)}
        {!shown.length && !rows.length && <li className="live-none">{isPending ? "Loading passages…" : data ? "No passage or question matches that." : <>The passages did not load. <button type="button" className="q-pill" onClick={() => void refetch()}>Try again</button></>}</li>}
        <More count={more} />
      </ul>
    </>
  );
}
