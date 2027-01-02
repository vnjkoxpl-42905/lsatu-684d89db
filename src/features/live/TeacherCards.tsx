import * as React from "react";
import { CARDS, OWN, cardById, words } from "./cards";
import { cardKey } from "./parts";
import { isOwnCard } from "./cardIdentity";
import { exampleStorageKey, readExamples, teacherStorage } from "./teacherStorage";
import type { Chooser } from "./parts";
import { Find, Line, nameOf } from "./parts";

/** Card catalogue stays in a teacher-only module. Student UI imports the shared list shell without answer rows. */
export function CardList({ state, queue, onSend, onQueue, onReopenExample, teacherId, savedVersion }: Chooser & { onReopenExample?: (text: string) => void; teacherId?: string; savedVersion?: number }) {
  void savedVersion;
  const [find, setFind] = React.useState("");
  const list = CARDS.filter((c) => `${c.set} ${c.title} ${words(c.text)} ${c.rows.map((r) => words(r.label)).join(" ")}`.toLowerCase().includes(find.toLowerCase()));
  const saved = teacherId ? readExamples(teacherStorage, exampleStorageKey(teacherId)).filter((item) => item.text.toLowerCase().includes(find.toLowerCase())) : [];
  return (
    <>
      <Find value={find} set={setFind} label="Find a card" hint="Unless, negation, flaw" />
      <ul className="live-list">
        {list.map((c, i) => (
          <React.Fragment key={c.id}>
            {c.set && c.set !== list[i - 1]?.set && <li className="live-set">{c.set}</li>}
            {c.id === OWN ? <OwnLine queue={queue} onSend={onSend} onQueue={onQueue} />
              : <Line ids={[cardKey(c.id)]} title={c.title} sub={words(c.text)} disabled={state?.card === c.id}
                note={state?.card === c.id ? "On screen" : state?.cards[c.id] ? "Used today" : ""} queue={queue} onSend={onSend} onQueue={onQueue} />}
          </React.Fragment>
        ))}
        {Object.entries(state?.cards ?? {}).filter(([id, card]) => isOwnCard(id) && id !== OWN && !!card.text).map(([id, card], i) => (
          <li key={id} className="live-line">
            <button type="button" disabled={!onReopenExample} onClick={() => onReopenExample?.(card.text)}><span><b>Reopen example {i + 1}</b><small>{card.text}</small></span></button>
          </li>
        ))}
        {saved.map((example) => <li key={example.id} className="live-line"><button type="button" disabled={!onReopenExample} onClick={() => onReopenExample?.(example.text)}><span><b>Saved example</b><small>{example.text}</small></span></button></li>)}
        {!list.length && <li className="live-none">No card matches that.</li>}
      </ul>
    </>
  );
}

function OwnLine({ queue, onSend, onQueue }: Pick<Chooser, "queue" | "onSend" | "onQueue">) {
  const lined = queue.find((key) => key.startsWith("card:own:"));
  const add = () => onQueue(lined ? queue.filter((key) => key !== lined) : [...queue, `card:own:${crypto.randomUUID()}`]);
  const open = () => onSend(lined ?? `card:own:${crypto.randomUUID()}`);
  return <li className="live-line">
    <button type="button" onClick={open}><span><b>Your own example</b><small>Type it live</small></span></button>
    <button type="button" className="live-add" aria-pressed={!!lined} aria-label={`${lined ? "Take out of the line-up" : "Line up"}: Your own example`} onClick={add} title={lined ? "Take out of the line-up" : "Line up for later"}>{lined ? "✓" : "+"}</button>
  </li>;
}

export function teacherNameOf(key: string) {
  const id = key.startsWith("card:") ? key.slice(5) : null;
  if (!id) return nameOf(key);
  if (isOwnCard(id)) return "Your own example";
  const card = cardById(id);
  return card ? (card.set ? `${card.set}: ${card.title}` : card.title) : "Card";
}
