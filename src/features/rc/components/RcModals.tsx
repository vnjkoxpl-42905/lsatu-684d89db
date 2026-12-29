import * as React from 'react';
import { X } from 'lucide-react';
import { useQuestionSurface } from '@/components/drill/question/QuestionScreen';
import { BookmarkList, StorageNote } from '@/components/drill/official/StudyAidsControls';
import { cn } from '@/lib/utils';
import type { RcPassage, RcQuestion } from '../lib/rcTypes';

/* ----------------------------------------------------------------- shared */

function useEscape(onClose: () => void) {
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button
      type="button"
      aria-label="Close"
      onClick={onClose}
      className="rounded p-1 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
    >
      <X size={18} />
    </button>
  );
}

interface ShellProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}

function Modal({ title, onClose, children }: ShellProps) {
  useEscape(onClose);
  const surface = useQuestionSurface();

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className={cn(surface, 'max-h-[86vh] w-[92%] max-w-2xl overflow-y-auto px-6 py-5 shadow-2xl')}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 className="text-[22px]" style={{ fontFamily: 'var(--serif)', fontWeight: 480 }}>{title}</h2>
          <CloseButton onClose={onClose} />
        </div>
        {children}
      </div>
    </div>
  );
}

/* ------------------------------------------------------- question details */

const dash = (value: unknown) =>
  value === null || value === undefined || value === '' ? '—' : String(value);

export function RcQuestionDetails({
  question,
  passage,
  number,
  onClose,
}: {
  question: RcQuestion;
  passage: RcPassage;
  number: number;
  onClose: () => void;
}) {
  const rows: [string, string][] = [
    ['PrepTest', dash(passage.preptest)],
    ['Section', dash(passage.section)],
    ['Question', String(number)],
    ['Difficulty', dash(question.difficulty)],
    ['Question Type', dash(question.questionType)],
    [
      'Question Features',
      question.features.length > 0 ? question.features.map((f) => f.name).join(', ') : '—',
    ],
    ['Passage Topic', dash(passage.topic)],
    ['Passage Format', dash(passage.format)],
    ['Frameworks', passage.frameworks.length > 0 ? passage.frameworks.join(', ') : '—'],
    ['Passage difficulty', dash(passage.difficulty)],
    ['Passage', dash(passage.setNumber)],
  ];

  return (
    <Modal title="Question details" onClose={onClose}>
      <table className="w-full border-collapse text-[13px]">
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label} className="border-b border-slate-100">
              <th scope="row" className="w-[46%] py-2 pr-3 text-left font-semibold text-slate-500">
                {label}
              </th>
              <td className="py-2 align-top text-slate-800">{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Modal>
  );
}

/* -------------------------------------------------------------- bookmarks */

export function RcBookmarks({ onClose, deviceSaved, notice, ...list }: React.ComponentProps<typeof BookmarkList> & React.ComponentProps<typeof StorageNote> & { onClose: () => void }) {
  return (
    <Modal title="Bookmarks" onClose={onClose}>
      <BookmarkList {...list} />
      {list.bookmarks.length > 0 && <p className="mt-2 text-[13px] text-slate-600">Bookmarks open a new practice session in another tab.</p>}
      <StorageNote deviceSaved={deviceSaved} notice={notice} />
    </Modal>
  );
}

/* --------------------------------------------------------- confirm submit */

export function RcSubmitConfirm({
  unanswered,
  onCancel,
  onConfirm,
}: {
  unanswered: number;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal title="Submit this drill?" onClose={onCancel}>
      <p className="mb-5 text-[14px] leading-relaxed text-slate-600">
        {unanswered > 0
          ? `You have ${unanswered} question${unanswered === 1 ? '' : 's'} without an answer. Submitting now scores ${unanswered === 1 ? 'it' : 'them'} as missed.`
          : 'Every question has an answer. You can review everything after you submit.'}
      </p>
      <div className="flex justify-end gap-3">
        <button type="button" className="q-pill" onClick={onCancel}>
          Keep working
        </button>
        <button type="button" className="q-pill" data-main="true" onClick={onConfirm}>
          Submit
        </button>
      </div>
    </Modal>
  );
}
