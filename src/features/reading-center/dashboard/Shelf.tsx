import { useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import type { ShelfActivity, ShelfBook } from "../lib/shelf";
import { bookArt, plankArt } from "./shelfArt";

/**
 * One activity's latest work, standing on a shelf. Choosing a book puts it by the
 * window above; the action itself stays there, so a spine never navigates.
 */
export function Shelf({ label, activity, books, openId, onOpen, empty }: {
  label: string; activity: ShelfActivity; books: ShelfBook[]; openId: string | null; onOpen: (book: ShelfBook) => void; empty: ReactNode;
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
  return <div className="rcd-shelf">
    <img className="rcd-plank" src={plankArt(activity, books.length)} alt="" draggable={false} />
    {books.length ? <ul ref={list} aria-label={label} onKeyDown={move}>
      {books.map((book, index) => {
        const art = bookArt(activity, index, book.title, book.unfinished);
        return <li key={book.id}>
          <button type="button" className="rcd-book" aria-pressed={book.id === openId} aria-label={`${book.title}, ${book.status}`} title={book.title}
            onClick={() => onOpen(book)} style={art.place as CSSProperties}>
            <img src={art.src} alt="" draggable={false} />
            <span className="rcd-foil" aria-hidden="true" style={art.lettering as CSSProperties}>{art.lines.map((line, i) => <span key={i}>{line}</span>)}</span>
          </button>
        </li>;
      })}
    </ul> : empty && <p className="rcd-first">{empty}</p>}
  </div>;
}
