// A full, made-up student for ?scene=full: a real-length thread, a booked month and two months of answers.
// Nothing here is a real person's work. Question ids are bank ids, so types and labels resolve.
const DAY = 864e5
const at = (days: number, hour: number, minute = 0) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, minute, 0, 0); return d.toISOString() }
const dateOnly = (days: number) => { const d = new Date(); d.setDate(d.getDate() + days); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-') }

export function sceneMessages(me: string) {
  const file = (id: string, file_name: string, mime_type: string, file_size: number) => ({ id, message_id: '', storage_path: 'sample/' + file_name, file_name, file_size, mime_type, kind: 'storage' })
  const rows: [string, string, string, Record<string, unknown>?][] = [
    ['tutor', at(-9, 10, 12), 'New assignment: PT156.S2 (LR)\n\nPrepTest 156, Section 2 — Logical Reasoning. Standard time.\n\nView in your Classroom: /practice/exams?view=section'],
    ['tutor', at(-9, 10, 14), 'Sit this one in a single block, no pausing. We will go through it on Friday.'],
    [me, at(-8, 19, 41), 'Done. Section went better than last week but I ran out of time on the last three.'],
    [me, at(-8, 19, 42), 'The parallel flaw one took me almost four minutes.'],
    ['tutor', at(-7, 8, 5), 'That is the one to skip and come back to. Your first ten took 11 minutes, which is right where you want to be.'],
    ['tutor', at(-3, 16, 30), 'New homework: Necessary assumption, set 2\n\nSix questions. Negate each answer before you choose.\n\nStart it in your Classroom: /practice/drills'],
    ['tutor', at(-3, 16, 31), 'New note: What the negation test checks\n\nView it in your Classroom: /my-work/notes'],
    [me, at(-2, 21, 8), 'Here is my work on question 4, I keep landing on B.', { attachments: [file('att-1', 'negation-work-q4.pdf', 'application/pdf', 482133)] }],
    ['tutor', at(-1, 9, 20), 'B is true, but the argument survives without it. Negate it and read the conclusion again: does it still stand?', { reply_to_message_id: 'scene-7' }],
    [me, at(-1, 9, 48), 'Oh. It still stands. So B is not necessary.'],
    ['tutor', at(0, 8, 2), 'Exactly. Do the last two the same way.'],
    [me, at(0, 8, 31), 'Can we move Friday to 5?'],
    ['tutor', at(0, 8, 33), 'Friday at 5 works. Bring question 4 and one you got right but felt unsure about.'],
  ]
  return rows.map(([sender_id, created_at, body, more], i) => ({ id: 'scene-' + i, conversation_id: 'thread', sender_id, created_at, body, attachments: [], ...more }))
}

const TYPES: Record<string, string> = {
  'PT101-S2': 'Flaw|Most Strongly Supported|Method of Reasoning|Strengthen|Parallel Flaw|Flaw|Weaken|Flaw|Principle-Strengthen|Role|Must Be True|Main Conclusion|Parallel Reasoning|Agree/Disagree|Main Conclusion|Evaluate|Necessary Assumption|Paradox|Weaken|Weaken|Sufficient Assumption|Principle-Conform|Flaw|Sufficient Assumption|Principle-Strengthen',
  'PT101-S3': 'Agree/Disagree|Flaw|Method of Reasoning|Flaw|Necessary Assumption|Weaken|Most Strongly Supported|Must Be True|Weaken|Sufficient Assumption|Must Be True|Flaw|Necessary Assumption|Paradox|Must Be True|Parallel Flaw|Method of Reasoning|Necessary Assumption|Sufficient Assumption|Principle-Strengthen|Parallel Flaw|Weaken|Strengthen|Principle-Conform|Flaw',
  'PT102-S2': 'Main Conclusion|Parallel Flaw|Most Strongly Supported|Strengthen|Weaken|Necessary Assumption|Main Conclusion|Principle-Conform|Flaw|Strengthen|Principle-Conform|Necessary Assumption|Most Strongly Supported|Paradox|Weaken|Necessary Assumption|Paradox|Flaw|Most Strongly Supported|Flaw|Must Be True|Parallel Reasoning|Principle-Strengthen|Necessary Assumption|Principle-Strengthen',
  'PT148-S1': 'Paradox|Flaw|Main Conclusion|Principle-Strengthen|Necessary Assumption|Main Conclusion|Agree/Disagree|Paradox|Sufficient Assumption|Must Be False|Strengthen|Paradox|Flaw|Parallel Reasoning|Agree/Disagree|Flaw|Necessary Assumption|Agree/Disagree|Weaken|Method of Reasoning|Principle-Conform|Must Be True|Strengthen|Parallel Flaw|Necessary Assumption',
}
/** How often this made-up student is right, by type, so every band on the page has something in it. */
const RIGHT: Record<string, number> = { 'Main Conclusion': .95, 'Agree/Disagree': .84, Paradox: .82, 'Must Be True': .78, 'Most Strongly Supported': .7, Weaken: .66, Flaw: .64, Strengthen: .62, 'Method of Reasoning': .6, 'Principle-Strengthen': .55, 'Principle-Conform': .5, 'Sufficient Assumption': .42, 'Necessary Assumption': .36, 'Parallel Flaw': .3, 'Parallel Reasoning': .34 }

export function sceneTables(me: string): Record<string, unknown[]> {
  const seen: Record<string, number> = {}
  const answers = Object.entries(TYPES).flatMap(([section, types], s) => types.split('|').map((qtype, i) => {
    const n = seen[qtype] = (seen[qtype] ?? 0) + 1, rate = RIGHT[qtype] ?? .5
    const [pt, sec] = section.slice(2).split('-S').map(Number)
    // Right answers are spread through the run rather than bunched at one end.
    return { qid: `${section}-Q${i + 1}`, pt, section: sec, qnum: i + 1, qtype, correct: Math.floor(n * rate + .35) > Math.floor((n - 1) * rate + .35), order: s * 25 + i }
  }))
  const attempts = answers.filter(row => row.order % 25 < 14 || row.order >= 75).map((row, i) => ({ id: 'sample-attempt-' + i, user_id: me, level: 1 + row.order % 5, mode: 'type-drill', selected_answer: 'ABCDE'[row.order % 5], time_ms: 48000 + (row.order * 7919) % 90000,
    timestamp_iso: at(-Math.floor((99 - row.order) * .58), 18, row.order % 50), br_answer: null, br_outcome: null, ...row }))
  attempts.push(...attempts.slice(4, 13).map((row, i) => ({ ...row, id: 'sample-repeat-' + i, correct: i % 4 !== 0, timestamp_iso: at(-i, 20, 10) })))
  const section = (n: number, pt: number, sec: number, days: number, right: number) => ({ id: 'sample-section-' + n, user_id: me, class_id: me, pt, section: sec, mode: 'full-section', initial_score: right, initial_total: 25, br_used: n % 2 === 0, br_score: Math.min(25, right + 3), br_total: 25,
    completed_at: at(-days, 17), time_taken_ms: 2.05e6, practice_test_run_id: null, practice_test_leg: null, release_requires_br: false, questions_json: [] })
  const work = (n: number, type: string, title: string, due_at: string | null, more = {}) => ({ id: `00000000-0000-4000-8000-0000000007${String(n).padStart(2, '0')}`, student_id: me, class_id: null, created_by: 'tutor', type, title, description: null, content_html: null, content_markdown: null, source_table: null, source_id: null,
    status: 'assigned', unlock_at: null, due_at, completed_at: null, priority: 0, visible_to_student: true, metadata_json: {}, created_at: at(-3, 9), updated_at: at(-3, 9), ...more })
  const reading = [31, 17, 6].map((days, s) => ({ id: `00000000-0000-4000-9000-0000000071a${s}`, user_id: me, passage_ids: [12 + s], status: 'completed', completed_at: at(-days, 19), started_at: at(-days, 18), excluded_from_analytics: false, config: { source: 'manual', reveal: 'after_each_passage', resultsRevealedAt: at(-days, 19) } }))
  const readingAnswers = reading.flatMap((session, s) => Array.from({ length: 6 }, (_, i) => ({ id: `sample-reading-${s}-${i}`, session_id: session.id, user_id: me, passage_id: 12 + s, question_id: (12 + s) * 100 + i, selected: 'ABCDE'[(s + i) % 5], is_correct: (s * 6 + i) % 3 !== 1, created_at: at(-[31, 17, 6][s], 18, 10 + i), attempted_at: at(-[31, 17, 6][s], 18, 10 + i), time_ms: 70000 + i * 6100 })))
  const waiting = [[148, 1, 17, 'Necessary Assumption', 3, 4], [102, 2, 12, 'Necessary Assumption', 4, 22], [146, 2, 9, 'Flaw', 2, 11], [101, 3, 13, 'Method of Reasoning', 5, 35]].map(([pt, section, qnum, qtype, level, days], i) => ({
    id: `sample-miss-${i}`, class_id: me, user_id: me, qid: `PT${pt}-S${section}-Q${qnum}`, pt, section, qnum, qtype, level, first_wrong_at_iso: at(-Number(days), 18), last_status: 'wrong', revisit_count: i % 2,
    history_json: [{ attempt_at_iso: at(-Number(days), 18), result: 0, chosen_answer: 'B', correct_answer: 'D', time_ms: 81000, confidence_1_5: null }], created_at: at(-Number(days), 18), updated_at: at(-Number(days), 18),
  }))
  const flags = [[149, 1, 21, 'Parallel Flaw', 6], [152, 2, 14, 'Strengthen', 12]].map(([pt, section, qnum, qtype, days], i) => ({
    id: `sample-flag-${i}`, class_id: me, user_id: me, qid: `PT${pt}-S${section}-Q${qnum}`, pt, section, qnum, qtype, level: 3, note: i ? null : 'I was between A and D. Check the direction of the conditional.', flagged_at: at(-Number(days), 18), created_at: at(-Number(days), 18),
  }))
  return {
    wrong_answer_journal: waiting,
    flagged_questions: flags,
    rc_drill_sessions: reading,
    rc_attempts: readingAnswers,
    attempts,
    section_history: [section(1, 144, 1, 52, 15), section(2, 146, 2, 38, 17), section(3, 149, 1, 24, 18), section(4, 152, 2, 11, 20), section(5, 158, 2, 3, 21)],
    practice_test_runs: [[141, 47, 49, 152], [148, 19, 57, 158]].map(([pt, days, raw, scaled]) => ({ id: 'sample-test-' + pt, user_id: me, pt, status: 'complete', completed_at: at(-days, 15), created_at: at(-days, 12), updated_at: at(-days, 15), raw_correct: raw, raw_total: 77, scaled_score: scaled, legs: [] })),
    classroom_items: [
      work(1, 'homework', 'Necessary assumption, set 2', dateOnly(1)),
      work(2, 'practice_test', 'PT156.S2, timed', at(4, 23, 0)),
      work(3, 'activity', 'Quantifier words', dateOnly(4)),
      work(4, 'bootcamp_module', 'Conditional reasoning, stage 2', at(9, 12), { unlock_at: at(6, 12) }),
      work(5, 'homework', 'Main conclusion warm-up', dateOnly(-2), { status: 'completed' }),
      work(6, 'homework', 'Parallel flaw, first look', dateOnly(-1)),
    ],
  }
}
export const sceneAccess = (tables: Record<string, unknown[]>) => (tables.classroom_items as { id: string }[]).map(({ id }) => ({ source_table: 'classroom_items', source_id: id, issuance: 1, available: true }))
export { DAY }
