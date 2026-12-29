import { ArrowRight, Check } from 'lucide-react';
import { DeskIcon } from '@/components/student693/DeskIcon';
import type { WorkMessage } from './workMessage';

/** Work Joshua sent, as a thing to open rather than a paragraph with an address in it. */
export function WorkSlip({ work, state, onOpen }: {
  work: WorkMessage;
  state?: { done: boolean; text: string } | null;
  onOpen: (route: string) => void;
}) {
  return (
    <article className="msg-slip" data-done={state?.done || undefined}>
      <header>
        <span className="msg-slip-icon"><DeskIcon name={work.icon} size={44} /></span>
        <div>
          <p>{work.kind}{state ? <span>{state.done ? <Check size={13} aria-hidden="true" /> : null}{state.text}</span> : null}</p>
          <h3>{work.title}</h3>
        </div>
      </header>
      {work.details ? <p className="msg-slip-details">{work.details}</p> : null}
      <button type="button" onClick={(event) => { event.stopPropagation(); onOpen(work.route); }}>
        {state?.done ? 'Open again' : work.action}<ArrowRight size={16} aria-hidden="true" />
      </button>
    </article>
  );
}
