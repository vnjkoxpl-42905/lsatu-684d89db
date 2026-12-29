import { useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { spineTitle, type ShelfActivity, type ShelfBook } from "../lib/shelf";
import { ACTIVITY_ART, seedOf } from "./pageArt";

/**
 * One activity's latest work, standing on a shelf. Choosing a book opens it on
 * the desk above; the action itself stays there, so a spine never navigates.
 */
export function Shelf({ label, activity, books, openId, onOpen, onNear, empty }: {
  label: string; activity: ShelfActivity; books: ShelfBook[]; openId: string | null; onOpen: (book: ShelfBook) => void; onNear: (book: ShelfBook) => void; empty: ReactNode;
}) {
  const list = useRef<HTMLUListElement>(null);
  const move = (event: KeyboardEvent<HTMLUListElement>) => {
    const spines = Array.from(list.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
    const at = spines.indexOf(event.target as HTMLButtonElement);
    const to = event.key === "ArrowRight" ? at + 1 : event.key === "ArrowLeft" ? at - 1 : event.key === "Home" ? 0 : event.key === "End" ? spines.length - 1 : -1;
    if (at < 0 || !spines[to]) return;
    event.preventDefault();
    spines[to].focus();
  };
  return <div className="rd-shelf" style={{ "--cloth": ACTIVITY_ART[activity].cloth, "--alt": ACTIVITY_ART[activity].alt } as CSSProperties}><div className="rd-room">
    {books.length ? <ul ref={list} className="rd-books" aria-label={label} onKeyDown={move}>
      {books.map((book, index) => {
        const seed = seedOf(book.id), open = book.id === openId;
        return <li key={book.id} className="rd-slot" style={{ "--i": index } as CSSProperties}>
          <button type="button" className="rd-book" aria-pressed={open} aria-label={`${book.title}, ${book.status}`} title={book.title}
            onClick={() => onOpen(book)} onPointerEnter={() => onNear(book)} onFocus={() => onNear(book)}
            style={{ "--w": `${56 + (seed % 5) * 3}px`, "--h": `${182 + ((seed >>> 4) % 6) * 6}px`, "--shade": `${((seed >>> 8) % 3) * 9}%`, "--lift": `${((seed >>> 11) % 4) * 16}%` } as CSSProperties}>
            <span className="rd-pages" aria-hidden="true" /><span className="rd-side" data-side="left" aria-hidden="true" /><span className="rd-side" data-side="right" aria-hidden="true" />
            <span className="rd-spine"><span className="rd-spine-title">{spineTitle(book.title)}</span></span>
            {book.unfinished && <span className="rd-ribbon" aria-hidden="true" />}
          </button>
        </li>;
      })}
    </ul> : <div className="rd-books" data-empty>{empty}</div>}
    <span className="rd-board" aria-hidden="true"><i /><b /></span>
  </div></div>;
}
