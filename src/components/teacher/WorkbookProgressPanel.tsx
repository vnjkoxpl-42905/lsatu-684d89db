/**
 * Workbook writing inside the student dossier's Work tab (Keyword Extraction, 2026-12-05).
 *
 * Shows how far the student has got (practice drills checked against the key, last worked) and,
 * behind one click, what they wrote for each drill under the answer choice it answers: their
 * keywords, their translation, and their numbered points for what must be true.
 *
 * Everything shown is read back from the student's saved record in `workbook_progress`, as text,
 * never as markup. A student with no saved workbook shows nothing at all.
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { formatRelativeShort } from '@/lib/time';
import { loadStudentWorkbooks, type WorkbookProgressRow } from '@/lib/workbookProgress';
import { loadKeywordWorkbookTeacherPrompts, type WorkbookPrompts } from '@/lib/keywordWorkbookContent';
import {
  KEYWORD_EXTRACTION_WORKBOOK,
  KEYWORD_WORKBOOK_OPTIONAL,
  KEYWORD_WORKBOOK_REQUIRED,
  workbookDrillAnswers,
} from '@/data/keywordExtractionWorkbook';
import { useStudentUserId } from '@/components/teacher/bootcamps/BootcampLessonProgress';

const TITLES: Record<string, string> = { [KEYWORD_EXTRACTION_WORKBOOK]: 'Keyword Extraction' };

function Meta({ children }: { children: React.ReactNode }) {
  return <span className="text-[10px] uppercase tracking-wider text-black/65">{children}</span>;
}

/** A change the student made after the key was shown; the answer above stays the one they checked. */
function Revised({ value }: { value: string | undefined }) {
  if (value === undefined) return null;
  return (
    <dd className="mt-1 border-t border-dashed border-black/15 pt-1 whitespace-pre-wrap">
      <span className="text-[11px] font-semibold text-black/65">Revised after the key: </span>
      {value || <span className="text-black/65">Removed</span>}
    </dd>
  );
}

function WorkbookCard({ row, prompts }: { row: WorkbookProgressRow; prompts: WorkbookPrompts }) {
  const [open, setOpen] = useState(false);
  const isKeywordWorkbook = row.workbook_id === KEYWORD_EXTRACTION_WORKBOOK;
  const answers = isKeywordWorkbook ? workbookDrillAnswers(row.data, prompts) : [];
  const total = isKeywordWorkbook ? KEYWORD_WORKBOOK_REQUIRED : row.total;
  const checked = isKeywordWorkbook
    ? answers.filter((answer) => answer.drill < KEYWORD_WORKBOOK_OPTIONAL && answer.checked).length
    : row.checked;
  const complete = total > 0 && checked >= total;

  return (
    <li className="overflow-hidden rounded-lg border border-black/12 bg-white/30">
      <div className="space-y-2.5 px-4 py-3">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <Meta>Workbook</Meta>
            <div className="truncate text-sm text-[#11181c]">{TITLES[row.workbook_id] ?? row.workbook_id}</div>
          </div>
          <div className="shrink-0 text-right">
            {complete ? (
              <span className="text-[10px] uppercase tracking-wider text-emerald-800">Complete</span>
            ) : (
              <span className="text-sm tabular-nums text-[#11181c]">
                {checked} of {total} checked
              </span>
            )}
          </div>
        </div>
        {total > 0 && !complete ? (
          <div className="h-[3px] w-full overflow-hidden rounded-full bg-black/10">
            <div className="h-full rounded-full bg-black/45" style={{ width: `${Math.round((checked / total) * 100)}%` }} />
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <Meta>Last worked {formatRelativeShort(row.updated_at)}</Meta>
        </div>
        {answers.length > 0 ? (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-black/65 transition-colors hover:text-black"
          >
            {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            {answers.length} {answers.length === 1 ? 'drill' : 'drills'} with writing
          </button>
        ) : (
          <Meta>No writing yet</Meta>
        )}
      </div>

      {open && answers.length > 0 ? (
        <ol className="divide-y divide-black/10 border-t border-black/12 bg-white/30">
          {answers.map((a) => (
            <li key={a.drill} className="space-y-2 px-4 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <Meta>Drill {a.drill}{a.drill === KEYWORD_WORKBOOK_OPTIONAL ? ' · Optional' : ''}</Meta>
                <Meta>{!a.checked ? 'Not checked yet' : a.verdict === 'match' ? 'Checked · Matches the key' : a.verdict === 'missed' ? 'Checked · Missed something' : 'Checked against the key'}</Meta>
              </div>
              {a.choice && <p className="text-xs leading-relaxed text-black/65">{a.choice}</p>}
              <dl className="space-y-1.5 text-sm leading-relaxed text-[#11181c]">
                <div>
                  <dt className="text-[11px] font-semibold text-black/65">Keywords</dt>
                  <dd>{a.keywords || <span className="text-black/65">None</span>}</dd>
                  <Revised value={a.revised?.keywords} />
                </div>
                <div>
                  <dt className="text-[11px] font-semibold text-black/65">Translation</dt>
                  <dd className="whitespace-pre-wrap">{a.translation || <span className="text-black/65">None</span>}</dd>
                  <Revised value={a.revised?.translation} />
                </div>
                <div>
                  <dt className="text-[11px] font-semibold text-black/65">What must be true for it to be right</dt>
                  <dd>
                    {a.mustBeTrue.length > 0 ? (
                      <ol className="list-decimal space-y-0.5 pl-5">
                        {a.mustBeTrue.map((point, i) => <li key={i}>{point}</li>)}
                      </ol>
                    ) : (
                      <span className="text-black/65">None</span>
                    )}
                  </dd>
                  <Revised value={a.revised?.mustBeTrue?.map((point, i) => `${i + 1}. ${point}`).join('\n')} />
                </div>
              </dl>
            </li>
          ))}
        </ol>
      ) : null}
    </li>
  );
}

export function WorkbookProgressPanel({ studentClassId }: { studentClassId: string | undefined }) {
  const { user } = useAuth();
  const identity = useStudentUserId(studentClassId, user?.id);
  const userId = identity.data;
  const rows = useQuery({
    queryKey: ['dossier-workbook-progress', userId, user?.id],
    enabled: !!userId && !!user?.id,
    queryFn: () => loadStudentWorkbooks(userId as string),
  });
  const prompts = useQuery({
    queryKey: ['dossier-keyword-workbook-prompts', user?.id],
    enabled: !!user?.id && !!rows.data?.some((row) => row.workbook_id === KEYWORD_EXTRACTION_WORKBOOK),
    queryFn: loadKeywordWorkbookTeacherPrompts,
  });

  if (!studentClassId || !userId) return null;
  if (rows.error) {
    return (
      <section className="space-y-2 pt-2">
        <div className="text-[10px] uppercase tracking-wider text-black/65">Workbooks</div>
        <div role="alert" className="text-xs text-destructive">
          Could not load this student’s workbook writing.
          <button type="button" className="ml-2 underline" onClick={() => void rows.refetch()}>Try again</button>
        </div>
      </section>
    );
  }
  if (!rows.data?.length) return null;

  return (
    <section className="space-y-2 pt-2">
      <h2 className="text-[10px] uppercase tracking-wider text-black/65">Workbooks</h2>
      {prompts.isError && (
        <div role="alert" className="text-xs text-destructive">
          Could not load the answer choices.
          <button type="button" className="ml-2 underline" onClick={() => void prompts.refetch()}>Try again</button>
        </div>
      )}
      <ul className="space-y-2">
        {rows.data.map((row) => <WorkbookCard key={row.workbook_id} row={row} prompts={prompts.data ?? {}} />)}
      </ul>
    </section>
  );
}
