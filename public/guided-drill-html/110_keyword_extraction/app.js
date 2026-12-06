/* Keyword Extraction, drills first (prototype, 2026-12-05).
   Three places: the drills home, one screen per drill, and the Keyword Manual one tap away.
   No page numbers and no page turns: a drill is checked in place, under the student's own writing.
   The answer key (answer-key.js) and drill data (drill-data.js) were carried over from the chapter book (kept in chapter-book-v3-2026-12-05);
   only their display changes here, never their wording. */

'use strict';

/* ---------- Saved work ---------- */

// Its own record, so this prototype never mixes with work saved in the chapter book.
const STORE = 'keyword-drills-first-v1';
const blank = () => ({ fields: {}, marks: {}, keysOwn: {}, extra: {}, checked: {}, viewed: {}, verdict: {}, atCheck: {}, last: 0 });

/* Work saved in the chapter book (2026-12-05). On the first open, before this workbook has a record of
   its own, the book's answers, underlines and own keyword lists are copied in, read the way the book's
   load() reads them: its old snapshot first, then each newer per-drill record on top. The book's
   records are only read, never changed or removed. Drills a student never checked start "In progress". */
const BOOK = 'keyword-book-v2';
function readJson(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } }
function fromBook() {
  const legacy = readJson(BOOK) || {};
  const work = { ...blank(), fields: { ...(legacy.fields || {}) }, marks: { ...(legacy.marks || {}) }, keysOwn: { ...(legacy.keysOwn || {}) } };
  const put = (map, id, value) => { if (value) map[id] = value; else delete map[id]; };
  const touched = new Set();
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (!key?.startsWith(`${BOOK}:`)) continue;
    const [kind, id] = key.slice(BOOK.length + 1).split(':');
    const value = readJson(key);
    if (kind === 'field') put(work.fields, id, value);
    else if (kind === 'mark') { put(work.marks, id, value); touched.add(id.split('-')[0]); }
    else if (kind === 'keywords') { put(work.fields, `${id}-keys`, value?.text); put(work.keysOwn, id, value?.own); touched.add(id); }
  }
  const held = Object.values(work.fields).some(v => String(v).trim()) || Object.values(work.marks).some(Boolean);
  return held ? { work, touched } : null;
}
/* Inside LSAT U (2026-12-05) the workbook runs in a frame, and the student's work is kept on their
   account: see "Saving to the student's account" below. It then starts empty and waits for that work,
   and never reads this browser's own record or the chapter book's. */
const HOSTED = window.parent !== window;
let state = HOSTED ? blank() : (() => {
  try {
    const own = localStorage.getItem(STORE);
    if (own) return { ...blank(), ...JSON.parse(own) };
    const book = fromBook();
    if (book) {
      // Keyword lists the book filled from underlining are rebuilt from the same underlines below.
      book.work.imported = new Date().toISOString().slice(0, 10);
      book.work.rebuildKeys = [...book.touched];
      return book.work;
    }
  } catch { /* Start empty; the page still works. */ }
  return blank();
})();
let saveOk = true;
let account = null;
function save() {
  state.savedAt = Date.now();
  if (HOSTED) {
    if (!account || account.preview) return;
    dirty = true;
    keepDraft();
    if (!conflict && !saveFailed) sendUp();
    return;
  }
  try { localStorage.setItem(STORE, JSON.stringify(state)); saveOk = true; } catch { saveOk = false; }
  if (document.querySelector('.save-notice')) showSaveStatus();
}

/* ---------- Saving to the student's account ----------
   Only the server's revision orders saves. Keep the current writing and any unacknowledged
   request together so a refresh or a lost reply cannot discard it or submit it over newer work. */
const WORKBOOK = 'keyword-extraction';
const hostOrigin = window.origin;
const manualUrl = new URL('manual.html', document.currentScript?.src || location.href).href;
let upTimer = 0;
let replyTimer = 0;
let pending = null;
let dirty = false;
let saveFailed = false;
let conflict = false;
let exitRequest = null;
let archivedDraft = null;
const accountKey = () => `${STORE}:user:${account.user}`;
const draftKey = () => `${accountKey()}:draft`;
const archiveKey = () => `${accountKey()}:recovery`;
const postHost = (type, data = {}) => parent.postMessage({ type, workbook: WORKBOOK, ...data }, hostOrigin);
const checkedCount = () => REQUIRED.filter(isChecked).length;
function keepDraft() {
  try {
    if (dirty || pending || conflict) {
      localStorage.setItem(draftKey(), JSON.stringify({ revision: account.revision, state, pending, dirty }));
    } else {
      localStorage.removeItem(draftKey());
    }
    saveOk = true;
  } catch { saveOk = false; }
}
function postUp() {
  upTimer = 0;
  if (!account || account.preview || conflict || replyTimer || (!dirty && !pending)) return;
  if (!pending) {
    pending = {
      requestId: crypto.randomUUID(),
      revision: account.revision,
      data: JSON.parse(JSON.stringify(state)),
      checked: checkedCount(),
      total: REQUIRED.length
    };
    dirty = false;
    keepDraft();
  }
  saveFailed = false;
  postHost('lsatu:workbook-save', pending);
  replyTimer = setTimeout(() => {
    replyTimer = 0;
    saveFailed = true;
    showSaveStatus();
    resolveExit();
  }, 10000);
  showSaveStatus();
}

function resolveExit() {
  if (!exitRequest) return;
  if (conflict || saveFailed || (restoring && (dirty || pending))) {
    postHost('lsatu:workbook-exit-result', { requestId: exitRequest, status: 'unsaved' });
  } else if (pending || dirty) {
    clearTimeout(upTimer);
    postUp();
    return;
  } else {
    postHost('lsatu:workbook-exit-result', { requestId: exitRequest, status: 'ready' });
  }
  exitRequest = null;
}
function sendUp() {
  clearTimeout(upTimer);
  upTimer = setTimeout(postUp, 700);
  showSaveStatus();
}
addEventListener('pagehide', () => {
  if (upTimer) { clearTimeout(upTimer); postUp(); }
});
function receiveSave(message) {
  if (message.requestId !== pending?.requestId) return;
  clearTimeout(replyTimer);
  replyTimer = 0;
  if (message.status === 'saved' && Number.isSafeInteger(message.revision) && message.revision > pending.revision) {
    account.revision = message.revision;
    pending = null;
    saveFailed = false;
    keepDraft();
    if (dirty) sendUp();
  } else if (message.status === 'conflict') {
    conflict = true;
    keepDraft();
  } else {
    saveFailed = true;
  }
  showSaveStatus();
  resolveExit();
}

/* ---------- Display text (shared with the chapter book) ---------- */

function escapeHtml(value) {
  const node = document.createElement('span');
  node.textContent = value ?? '';
  return node.innerHTML.replaceAll('"', '&quot;');
}
// Curly quotes for display; the key's wording is unchanged.
function curly(s) {
  return s.replace(/(^|[\s(\[{“‘—–-])"/g, '$1“').replace(/"/g, '”')
    .replace(/(^|[\s(\[{“—–-])'/g, '$1‘').replace(/'/g, '’');
}
// The key calls other stems "example N"; the workbook calls them drills (Joshua, 2026-12-05).
function drillRefs(s) {
  return s.replace(/\b(similar to|identical to|Same as) example (\d+)\b/g, '$1 Drill $2')
    .replace('the example listed above', 'the gold-medal example in Drill 8');
}
function deep(value, fn) {
  if (typeof value === 'string') return fn(value);
  if (Array.isArray(value)) return value.map(v => deep(v, fn));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, deep(v, fn)]));
  return value;
}
const KEY = ANSWER_KEY.map(entry => deep(entry, s => curly(drillRefs(s))));
const ITEMS = DRILL.items.map(item => ({ ...item, prompt: curly(item.prompt), keywords: item.keywords.map(curly) }));

/* ---------- Content ---------- */

// The Keyword Manual, word for word from "Keyword (analysis) Manual.pdf". Bold matches the PDF.
const MANUAL = [
  'Read the answer choice over, <b>extract any keywords</b> that stand out to you.',
  '<b>Think what these keywords mean in a LSAT specific setting.</b>',
  'If it’s a <b>noun</b>, ask yourself, does this concept appear in the stimulus?',
  'If it’s a <b>verb</b>, ask yourself, does the author do this in the argument?',
  'If it’s an <b>adjective/adverb</b>, does it correctly describe the tone or strength of the author’s argument?',
  'Read the answer choice again and see if you can <b>match up what the answer is describing with the stimulus’ structure.</b>',
  'Don’t be afraid to go back and forth between the answer choice and the stimulus, the more you practice this skill, the easier it will be.'
];
const TRAP = 'Lastly, a common trick employed by the authors of the test is to have an almost perfect answer with a glaring error, usually due to one single word placed right next to the correct answer, which is worded vaguely. This is a trap to be aware of during practice.';
const PHASES = [
  { name: 'Find', note: 'Pull out the words', steps: [1, 2] },
  { name: 'Test', note: 'Check each word against the stimulus', steps: [3, 4, 5] },
  { name: 'Match', note: 'Put the answer back together', steps: [6, 7] }
];

const FIELDS = [
  { id: 'keys', label: 'Keywords', steps: [1], ref: 'Keyword help', rows: 2 },
  { id: 'means', label: 'Translation', steps: [2, 6], ref: 'Translation help', rows: 3 },
  { id: 'must', label: 'What must be true for it to be right', steps: [3, 4, 5], ref: 'Requirements help', rows: 4 }
];

const EXAMPLE = 1;
const BONUS = 15;
const isPractice = n => n !== EXAMPLE;
const PRACTICE = ITEMS.filter(i => isPractice(i.number)).map(i => i.number);
const REQUIRED = PRACTICE.filter(n => n !== BONUS);
const itemOf = n => ITEMS.find(i => i.number === n);
const keyOf = n => KEY[ITEMS.findIndex(i => i.number === n)];
const touch = matchMedia('(pointer: coarse)').matches;
const verb = touch ? 'Tap' : 'Select';

/* ---------- Progress ---------- */

const hasWritten = n => ['means', 'must'].some(id => state.fields[`${n}-${id}`]?.trim());
const isChecked = n => Boolean(state.checked[n] && hasWritten(n));
const keyWasSeen = n => Boolean(state.checked[n] || state.viewed[n]);
const hasStarted = n => FIELDS.some(f => state.fields[`${n}-${f.id}`]?.trim()) || Object.keys(state.marks).some(k => k.startsWith(`${n}-`) && state.marks[k]);
function status(n) {
  if (!isPractice(n)) return state.checked[n] ? 'read' : 'unread';
  if (isChecked(n)) return { match: 'matched', missed: 'revisit' }[state.verdict?.[n]] || 'checked';
  if (keyWasSeen(n)) return 'viewed';
  return hasStarted(n) ? 'progress' : 'new';
}
const STATUS_TEXT = { matched: 'Matches the key', revisit: 'Revisit', checked: 'Checked', viewed: 'Key viewed', progress: 'In progress', new: 'Not started', read: 'Read', unread: 'Read this first' };
// Where "Continue" goes: the drill last opened if it is not checked yet, else the next unchecked drill.
function nextUp() {
  if (!state.checked[EXAMPLE] && !PRACTICE.some(hasStarted)) return EXAMPLE;
  if (REQUIRED.includes(state.last) && !isChecked(state.last)) return state.last;
  return REQUIRED.find(n => n > state.last && !isChecked(n)) ?? REQUIRED.find(n => !isChecked(n)) ?? 0;
}
const labelOf = n => isPractice(n) ? `Drill ${n}` : `Example ${n}`;

/* ---------- Keywords ----------
   A keyword is a phrase the student underlined (words in a row) or one they typed (2026-12-05).
   Underlined phrases come first, in the choice's order; typed ones follow. The list is also kept as
   one comma-separated line in fields["n-keys"], which the check and the chapter-book import read. */

function markedRuns(n) {
  const runs = [];
  let run = null;
  itemOf(n).prompt.split(' ').forEach((w, i) => {
    if (state.marks[`${n}-${i}`]) {
      const word = w.replace(/[.,:;”’]+$/, '').replace(/^[“‘]/, '');
      if (run) { run.text += ` ${word}`; run.idx.push(i); } else { run = { text: word, idx: [i] }; runs.push(run); }
    } else run = null;
  });
  return runs;
}
const markedWords = n => markedRuns(n).map(r => r.text);
const sameWord = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
function keywordList(n) {
  const marked = markedWords(n);
  const typed = (state.extra[n] || []).filter(x => !marked.some(m => sameWord(m, x)));
  return [...marked.map(text => ({ text, typed: false })), ...typed.map(text => ({ text, typed: true }))];
}
function syncKeys(n) {
  state.fields[`${n}-keys`] = keywordList(n).map(k => k.text).join(', ');
  paintChips(n);
}
function chipsHtml(n) {
  const list = keywordList(n);
  if (!list.length) return `<li class="chips-empty">${verb === 'Tap' ? 'Tap' : 'Select'} words in the answer choice, or add your own below.</li>`;
  return list.map((k, i) => `<li class="chip${k.typed ? ' is-typed' : ''}"><span>${escapeHtml(k.text)}</span><button type="button" class="chip-x" data-remove-key="${n}:${i}" aria-label="Remove ${escapeHtml(k.text)}"><span aria-hidden="true">×</span></button></li>`).join('');
}
function paintChips(n) {
  const list = main.querySelector(`[data-chips="${n}"]`);
  if (list) list.innerHTML = chipsHtml(n);
}
function addKeywords(n, text) {
  const marked = markedWords(n);
  const extra = state.extra[n] || (state.extra[n] = []);
  text.split(/[,;\n]+/).map(s => s.trim()).filter(Boolean).forEach(word => {
    if (![...marked, ...extra].some(w => sameWord(w, word))) extra.push(word);
  });
  syncKeys(n);
}
function removeKeyword(n, i) {
  const k = keywordList(n)[i];
  if (!k) return;
  if (k.typed) state.extra[n] = (state.extra[n] || []).filter(x => !sameWord(x, k.text));
  else markedRuns(n).find(r => r.text === k.text)?.idx.forEach(w => {
    state.marks[`${n}-${w}`] = false;
    const b = main.querySelector(`[data-mark="${n}-${w}"]`);
    if (b) { b.classList.remove('is-marked'); b.setAttribute('aria-pressed', 'false'); }
  });
  syncKeys(n);
}

/* Keep writing history for this session when returning to a rebuilt form. */
const writingHistory = new Map();
const nativeWriting = new WeakSet();
const MAX_WRITING_STEPS = 24;
let typing = null;

function rememberWriting(stack, ...values) {
  stack.push(...values);
  if (stack.length > MAX_WRITING_STEPS) stack.splice(0, stack.length - MAX_WRITING_STEPS);
}
function updateWritingActions(id) {
  const actions = main.querySelector(`[data-writing-actions="${id}"]`);
  if (!actions) return;
  const history = writingHistory.get(id);
  actions.hidden = !history || !(history.undo.length || history.redo.length);
  for (const button of actions.querySelectorAll('[data-writing-step]')) {
    const available = Boolean(history?.[button.dataset.writingStep].length);
    button.setAttribute('aria-disabled', String(!available));
    button.tabIndex = available ? 0 : -1;
  }
}
function editWriting(id, value, event = null) {
  const previous = state.fields[id] || '';
  if (previous === value) return false;
  const history = writingHistory.get(id) || { undo: [], redo: [] };
  writingHistory.set(id, history);
  const kind = event?.inputType;
  const target = event?.target;
  if (kind === 'historyUndo' || kind === 'historyRedo') {
    // Native undo can gather several typing groups into one step.
    const from = kind === 'historyUndo' ? history.undo : history.redo;
    const to = kind === 'historyUndo' ? history.redo : history.undo;
    const match = from.lastIndexOf(value);
    rememberWriting(to, previous, ...(match < 0 ? [] : from.splice(match).slice(1).reverse()));
    typing = null;
  } else {
    const burst = (kind === 'insertText' && event.data?.length === 1)
      || kind === 'insertCompositionText' || kind === 'deleteContentBackward' || kind === 'deleteContentForward';
    const now = performance.now();
    const caret = target?.selectionStart;
    const moved = kind === 'deleteContentForward' ? 0 : value.length - previous.length;
    const continuing = burst && typing?.target === target && typing.kind === kind
      && now - typing.time < 750 && (event.isComposing || caret === typing.caret + moved);
    if (!continuing) rememberWriting(history.undo, previous);
    history.redo.length = 0;
    typing = burst ? { target, kind, caret, time: now } : null;
    if (target) nativeWriting.add(target);
  }
  state.fields[id] = value;
  updateWritingActions(id);
  return true;
}
function writingActions(id, label) {
  const history = writingHistory.get(id);
  const hidden = !history || !(history.undo.length || history.redo.length);
  return `<div class="writing-actions" role="group" aria-label="${label} edits" data-writing-actions="${id}"${hidden ? ' hidden' : ''}>
    ${['undo', 'redo'].map(step => {
      const text = step === 'undo' ? 'Undo' : 'Redo';
      const available = Boolean(history?.[step].length);
      return `<button type="button" data-writing-step="${step}" aria-label="${text} ${label.toLowerCase()}" aria-disabled="${!available}"${available ? '' : ' tabindex="-1"'}>${text}</button>`;
    }).join('')}
    <span class="sr-only" role="status" data-writing-status></span>
  </div>`;
}
function applyWritingStep(id, step, editor = null) {
  const history = writingHistory.get(id);
  if (!history?.[step].length) return false;
  rememberWriting(history[step === 'undo' ? 'redo' : 'undo'], state.fields[id] || '');
  state.fields[id] = history[step].pop();
  typing = null;
  const n = Number(id.split('-')[0]);
  if (id.endsWith('-must')) {
    const index = editor ? Number(editor.dataset.i) : null;
    const last = linesOf(n).length - 1;
    const caret = index > last ? linesOf(n)[last].length : editor?.selectionStart;
    paintLines(n, index === null ? null : Math.min(index, last), caret);
  } else {
    const translation = main.querySelector(`[data-field="${id}"]`);
    const caret = translation.selectionStart;
    translation.value = state.fields[id];
    translation.setSelectionRange(caret, caret);
    nativeWriting.delete(translation);
    grow(translation);
  }
  updateWritingActions(id);
  const feedback = main.querySelector(`[data-writing-actions="${id}"] [data-writing-status]`);
  feedback.textContent = step === 'undo' ? 'Edit undone.' : 'Edit redone.';
  save();
  afterEdit(n);
  return true;
}

/* What must be true is a numbered list, one point per line, kept as lines in fields["n-must"]. */
const linesOf = n => (state.fields[`${n}-must`] || '').split('\n');
function linesHtml(n) {
  const lines = linesOf(n);
  return lines.map((line, i) => `<li><span class="line-n" aria-hidden="true">${i + 1}.</span><textarea rows="1" data-line="${n}" data-i="${i}" spellcheck="false" aria-label="What must be true, point ${i + 1}"${!line ? ` placeholder="${i ? 'Another thing that must be true' : 'The stimulus must…'}"` : ''}>${escapeHtml(line)}</textarea></li>`).join('');
}
function paintLines(n, focus = null, caret = 0) {
  const list = main.querySelector(`[data-lines="${n}"]`);
  if (!list) return;
  list.innerHTML = linesHtml(n);
  list.querySelectorAll('textarea').forEach(grow);
  if (focus !== null) {
    const t = list.querySelector(`[data-i="${focus}"]`);
    if (t) { t.focus(); t.setSelectionRange(caret, caret); }
  }
}
function setLines(n, lines, event) { editWriting(`${n}-must`, lines.join('\n'), event); }
const wordsOf = s => s.toLowerCase().replace(/[’']/g, '').split(/[^a-z]+/).filter(Boolean);
const keywordFound = (keyword, written) =>
  wordsOf(keyword).every(k => written.some(w => w.startsWith(k.slice(0, Math.min(5, k.length)))));

/* ---------- Rendering ---------- */

const main = document.getElementById('main');
const manual = document.getElementById('manual');
const scrim = document.querySelector('.scrim');

function stemWords(item) {
  const n = item.number;
  const words = item.prompt.split(' ').map((word, i) =>
    `${i ? '<span class="gap" aria-hidden="true"> </span>' : ''}<button type="button" class="word${state.marks[`${n}-${i}`] ? ' is-marked' : ''}" tabindex="${i ? -1 : 0}" aria-pressed="${Boolean(state.marks[`${n}-${i}`])}" data-mark="${n}-${i}">${escapeHtml(word)}</button>`).join('');
  return `<p class="choice"><span class="sr-only">${escapeHtml(item.prompt)}</span><span class="choice-words" role="group" aria-label="Words in the answer choice" aria-description="Use the arrow keys to move between words. Press Space to underline a word.">${words}</span></p>`;
}
function keyMarks(item) {
  const symbols = /[.*+?^${}()|[\]\\]/g;
  const words = [...item.keywords].sort((a, b) => b.length - a.length).map(w => w.replace(symbols, '\\$&'));
  const pattern = new RegExp(`(${words.join('|')})`, 'gi');
  return item.prompt.split(pattern).map((part, i) => i % 2 ? `<mark class="key">${escapeHtml(part)}</mark>` : escapeHtml(part)).join('');
}
function stepButton(steps, ref) {
  return `<button type="button" class="step-ref" data-action="manual" data-steps="${steps.join(',')}">${ref}</button>`;
}
/* Each field takes the shape of what goes in it (2026-12-05): keywords are a list of words, the
   translation is a sentence or two, and what must be true is a numbered list like the key's. */
function field(f, n) {
  const top = (labelHtml) => `<div class="field-top">${labelHtml}${stepButton(f.steps, f.ref)}</div>`;
  if (f.id === 'keys') {
    return `<div class="field field-keys" role="group" aria-labelledby="l-${n}-keys">
        ${top(`<p class="label" id="l-${n}-keys">${f.label}</p>`)}
        <ul class="chips" data-chips="${n}" aria-live="polite" aria-labelledby="l-${n}-keys">${chipsHtml(n)}</ul>
        <div class="chip-add">
          <input id="f-${n}-keys" type="text" data-keys-input="${n}" autocomplete="off" spellcheck="false" enterkeyhint="done" placeholder="Add a keyword" aria-label="Add a keyword" />
          <button type="button" class="add" data-action="add-key" hidden>Add</button>
        </div>
      </div>`;
  }
  if (f.id === 'must') {
    return `<div class="field field-must" role="group" aria-labelledby="l-${n}-must">
        ${top(`<p class="label" id="l-${n}-must">${f.label}</p>`)}
        <ol class="lines" data-lines="${n}">${linesHtml(n)}</ol>
        <div class="points-actions">
          <button type="button" class="add-line" data-action="add-line"><span aria-hidden="true">+</span> Add another point</button>
          ${writingActions(`${n}-must`, 'Numbered points')}
        </div>
      </div>`;
  }
  return `<div class="field field-${f.id}">
      ${top(`<label class="label" for="f-${n}-${f.id}">${f.label}</label>`)}
      <textarea id="f-${n}-${f.id}" class="write" data-field="${n}-${f.id}" rows="${f.rows}" spellcheck="false" placeholder="Say what the answer choice means, in your own plain words.">${escapeHtml(state.fields[`${n}-${f.id}`] || '')}</textarea>
      ${writingActions(`${n}-${f.id}`, 'Translation')}
    </div>`;
}

function home() {
  document.title = 'Keyword Extraction | LSAT U';
  const up = nextUp();
  const checked = checkedCount();
  const started = PRACTICE.some(n => hasStarted(n) || keyWasSeen(n)) || state.checked[EXAMPLE];
  const primary = up === 0
    ? '<a class="primary" href="#/finish">See your progress</a>'
    : `<a class="primary" href="#/drill/${up}">${!started ? 'Start with Example 1' : `Continue ${labelOf(up)}`}</a>`;
  const row = item => {
    const n = item.number;
    const s = status(n);
    return `<li class="row is-${s}">
        <a href="#/drill/${n}">
          <span class="row-no">${n}</span>
          <span class="row-text"><span class="row-name">${labelOf(n)}${n === BONUS ? ' <span class="tag">Optional bonus</span>' : ''}</span>
            <span class="row-choice">${escapeHtml(item.prompt)}</span></span>
          <span class="row-status"><span class="dot" aria-hidden="true"></span>${STATUS_TEXT[s]}</span>
        </a>
      </li>`;
  };
  main.innerHTML = `<section class="home">
      <p class="kicker">Logical Reasoning</p>
      <h1 tabindex="-1">Keyword Extraction</h1>
      <p class="lede">Read an abstract answer choice word by word, say what it means, then check it against the key.</p>
      <div class="home-actions">
        ${primary}
        <button type="button" class="secondary" data-action="manual">Read the Keyword Manual</button>
      </div>
      <p class="progress">${checked} of ${REQUIRED.length} required drills checked</p>
      <ol class="rows" aria-label="Drills">${ITEMS.map(row).join('')}</ol>
    </section>`;
}

function finish() {
  const checked = checkedCount();
  if (checked !== REQUIRED.length) { home(); return; }
  document.title = 'Workbook complete | Keyword Extraction';
  main.innerHTML = `<section class="home finish">
    <p class="crumb"><a href="#/">All drills</a></p>
    <h1 tabindex="-1">Required drills complete</h1>
    <p class="lede">You checked all ${REQUIRED.length} required drills. Review your answers or try one more.</p>
    <div class="home-actions">
      <a class="primary" href="#/drill/${BONUS}">${keyWasSeen(BONUS) ? 'Review the bonus drill' : 'Try the bonus drill'}</a>
      <a class="secondary" href="#/">Review all drills</a>
    </div>
  </section>`;
}

function exampleScreen(item) {
  const key = keyOf(item.number);
  const glosses = item.glosses;
  return `<p class="crumb"><a href="#/">All drills</a></p>
    <h1 tabindex="-1">Example 1</h1>
    <p class="lede">A finished drill. Read it before you try Drill 2.</p>
    <p class="choice is-example">${keyMarks(item)}</p>
    <ol class="done-steps">
      <li><div class="field-top"><p class="label">Keywords and what they mean</p>${stepButton([1, 2], 'Keyword help')}</div>
        <dl class="glosses">${glosses.map(([w, m]) => `<div><dt>${escapeHtml(w)}</dt><dd>${escapeHtml(m)}</dd></div>`).join('')}</dl></li>
      <li><div class="field-top"><p class="label">Translation</p>${stepButton([2, 6], 'Translation help')}</div>
        <p class="done">${escapeHtml(key.answer)}</p></li>
      <li><div class="field-top"><p class="label">What must be true for it to be right</p>${stepButton([3, 4, 5], 'Requirements help')}</div>
        ${key.requirements.map((r, i) => `<p class="req"><span>${i + 1}.</span>${escapeHtml(r)}</p>`).join('')}</li>
    </ol>
    <div class="after">
      <a class="primary" href="#/drill/${PRACTICE[0]}" data-done="${item.number}">Start Drill ${PRACTICE[0]}</a>
    </div>
    ${breakdown(item.number)}`;
}

function breakdown(n, closed = true) {
  const key = keyOf(n);
  const crossRef = note => /\bstem \d+\b/i.test(note || '');
  const defs = key.terms.map(t => ({ word: t.word, note: crossRef(t.note) ? t.meaning : t.note || t.meaning })).filter(t => t.note);
  const defHtml = defs.map(t => `<p class="def"><strong>${escapeHtml(t.word)}:</strong> ${escapeHtml(t.note)}</p>`).join('');
  const at = key.steps.findIndex(step => /specific meaning|key term|memorize/i.test(step));
  let body = key.steps.map((s, i) => `<p>${escapeHtml(s)}</p>${i === at ? defHtml : ''}`).join('');
  if (at === -1 && defHtml) body += `<h3 class="sub">The keywords, defined</h3>${defHtml}`;
  const underline = line => {
    const i = key.underline ? line.indexOf(key.underline) : -1;
    return i === -1 ? escapeHtml(line) : `${escapeHtml(line.slice(0, i))}<u>${escapeHtml(key.underline)}</u>${escapeHtml(line.slice(i + key.underline.length))}`;
  };
  body += `<h3 class="sub">Example</h3>`;
  if (key.lead && !/^here is an example:?$/i.test(key.lead.trim())) body += `<p>${escapeHtml(key.lead)}</p>`;
  body += `<blockquote>${key.example.map(l => `<p>${underline(l)}</p>`).join('')}</blockquote>`;
  body += key.analysis.map(l => `<p>${escapeHtml(l)}</p>`).join('');
  return `<details class="breakdown"${closed ? '' : ' open'}>
      <summary><span>The full breakdown</span><span class="summary-hint">The reasoning, the keywords defined, and an example</span></summary>
      <div class="breakdown-body">${body}</div>
    </details>`;
}

function checkHtml(item) {
  const n = item.number;
  const key = keyOf(n);
  const row = (id, label, keyHtml, extra = '') => `<div class="cmp">
      <p class="cmp-label">${label}</p>
      <div class="cmp-yours"><p class="who">Yours</p><p class="yours" data-echo="${n}-${id}"></p><div class="revised" data-revised="${n}-${id}" hidden></div><button type="button" class="text" data-edit-response="${id}" hidden>${{ keys: 'Add a keyword', means: 'Write your translation', must: 'Write your point' }[id]}</button></div>
      <div class="cmp-key"><p class="who">Key</p>${keyHtml}${extra}</div>
    </div>`;
  return `<section class="check" aria-labelledby="check-title-${n}">
      <h2 id="check-title-${n}" tabindex="-1">${isChecked(n) ? 'Compare your answer' : 'Answer key'}</h2>
      <p class="verdict">${isChecked(n) ? 'Yours is right when it means the same thing as the key. The words do not have to match.' : 'You can still write an answer above and check it here.'}</p>
      ${isChecked(n) ? '' : '<button type="button" class="text" data-action="return-to-writing">Back to writing</button>'}
      ${row('keys', 'Keywords', `<p class="keys">${item.keywords.map(k => `<span class="kw" data-kw="${escapeHtml(k)}">${escapeHtml(k)}</span>`).join(', ')}</p>`, `<p class="miss" data-miss="${n}" hidden></p>`)}
      ${row('means', 'Translation', `<p class="key-serif">${escapeHtml(key.answer)}</p>`)}
      ${row('must', 'What must be true for it to be right', key.requirements.map((r, i) => `<p class="req"><span>${i + 1}.</span>${escapeHtml(r)}</p>`).join(''))}
      ${isChecked(n) ? selfMark(n) : ''}
      ${breakdown(n)}
    </section>`;
}

function nextLink(n) {
  const remaining = REQUIRED.filter(x => x !== n && !isChecked(x));
  const next = remaining.find(x => x > n) ?? remaining[0];
  if (next) return `<a class="primary" href="#/drill/${next}">Go to Drill ${next}</a><a class="secondary" href="#/">All drills</a>`;
  if (checkedCount() === REQUIRED.length) return '<a class="primary" href="#/finish">See your progress</a><a class="secondary" href="#/">All drills</a>';
  return '<a class="secondary" href="#/">All drills</a>';
}

const checkButton = n => isChecked(n) ? '' : '<button type="button" class="primary" data-action="check">Check my answer</button>';

function drillScreen(n) {
  const item = itemOf(n);
  if (!item) { location.hash = '#/'; return; }
  state.last = n;
  document.title = `${labelOf(n)} | Keyword Extraction`;
  if (!isPractice(n)) {
    main.innerHTML = `<article class="drill">${exampleScreen(item)}</article>`;
    return;
  }
  const seen = keyWasSeen(n);
  main.innerHTML = `<article class="drill" data-n="${n}">
      <p class="crumb"><a href="#/">All drills</a><span aria-hidden="true">/</span><span>${n === BONUS ? 'Optional bonus' : `Practice ${REQUIRED.indexOf(n) + 1} of ${REQUIRED.length}`}</span></p>
      <h1 tabindex="-1">Drill ${n}</h1>
      ${stemWords(item)}
      <p class="hint">${verb} the words that carry the meaning. They go into your keywords.</p>
      <div class="fields">${FIELDS.map(f => field(f, n)).join('')}</div>
      <div class="actions" data-actions>
        ${checkButton(n)}
        <p class="nudge" data-nudge hidden tabindex="-1">Write a translation or one point first so you can compare it with the key.
          <button type="button" class="text" data-action="return-to-writing">Back to writing</button>
          ${seen ? '' : '<button type="button" class="text" data-action="reveal">Show the key now</button>'}</p>
      </div>
      <div data-check>${seen ? checkHtml(item) : ''}</div>
      <div class="after" data-after${seen ? '' : ' hidden'}>${nextLink(n)}</div>
    </article>`;
  main.querySelectorAll('textarea').forEach(grow);
  if (seen) paintCheck(n);
}

/* The answer as it stood when the student first checked it (2026-12-06). Editing after the key is
   still allowed, but "Yours" keeps showing the first attempt and any later change is shown beneath it
   as a revision, so the attempt made before seeing the key is never lost. Drills checked before this
   record existed have no snapshot and show the current writing, as before. */
const firstAnswer = n => state.atCheck?.[n] || null;
const answerOf = (n, id) => {
  const snap = firstAnswer(n);
  return String((snap ? snap[id] : state.fields[`${n}-${id}`]) || '').trim();
};
function answerHtml(id, text) {
  // Points read as a numbered list, the way the key sets its requirements beside them.
  if (id !== 'must') return escapeHtml(text);
  return text.split('\n').map(s => s.trim()).filter(Boolean).map((s, i) => `<span class="req"><span>${i + 1}.</span>${escapeHtml(s)}</span>`).join('');
}

function selfMark(n) {
  return `<div class="self-mark" role="group" aria-labelledby="self-mark-q-${n}">
      <p class="self-mark-q" id="self-mark-q-${n}">Does yours mean the same thing as the key?</p>
      <div class="self-mark-buttons">
        <button type="button" class="secondary" data-verdict="match" aria-pressed="false">Mine matches</button>
        <button type="button" class="secondary" data-verdict="missed" aria-pressed="false">I missed something</button>
      </div>
      <p class="self-mark-note" role="status" data-verdict-note></p>
    </div>`;
}
function paintVerdict(n) {
  const mark = state.verdict?.[n] || '';
  main.querySelectorAll('[data-verdict]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.verdict === mark)));
  const note = main.querySelector('[data-verdict-note]');
  if (note) note.textContent = { match: 'Marked as matching the key.', missed: 'Marked to revisit. It shows as Revisit on your drill list.' }[mark] || '';
}

function paintCheck(n) {
  main.querySelectorAll('[data-echo]').forEach(p => {
    const id = p.dataset.echo.split('-')[1];
    const current = (state.fields[p.dataset.echo] || '').trim();
    const text = answerOf(n, id);
    p.nextElementSibling.nextElementSibling.hidden = Boolean(current || text);
    p.classList.toggle('is-empty', !text);
    if (!text) p.textContent = firstAnswer(n) ? 'Nothing written when you checked.' : 'Nothing written yet.';
    else p.innerHTML = answerHtml(id, text);
    const revised = p.nextElementSibling;
    const changed = Boolean(firstAnswer(n)) && current !== text;
    revised.hidden = !changed;
    revised.innerHTML = changed
      ? `<p class="revised-label">Revised after the key</p><p class="revised-text">${current ? answerHtml(id, current) : 'Removed.'}</p>`
      : '';
  });
  paintVerdict(n);
  const note = main.querySelector(`[data-miss="${n}"]`);
  if (!note) return;
  const written = wordsOf(answerOf(n, 'keys'));
  const missed = [];
  main.querySelectorAll('.kw').forEach(kw => {
    const miss = written.length > 0 && !keywordFound(kw.dataset.kw, written);
    kw.classList.toggle('is-missed', miss);
    if (miss) missed.push(kw.dataset.kw);
  });
  note.hidden = !missed.length;
  note.textContent = missed.length
    ? `Not in yours: ${missed.join(', ')}. Read the choice again for ${missed.length > 1 ? 'these words' : 'this word'} (Steps 1 and 2).`
    : '';
}

function reveal(n, checked) {
  state.viewed[n] = true;
  if (checked) {
    state.checked[n] = true;
    state.atCheck ||= {};
    if (!state.atCheck[n]) state.atCheck[n] = Object.fromEntries(FIELDS.map(f => [f.id, state.fields[`${n}-${f.id}`] || '']));
  }
  save();
  const item = itemOf(n);
  const actions = main.querySelector('[data-actions]');
  actions.querySelector('[data-nudge]').hidden = true;
  actions.querySelector('[data-action="reveal"]')?.remove();
  if (checked) actions.querySelector('[data-action="check"]')?.remove();
  main.querySelector('[data-after]').innerHTML = nextLink(n);
  main.querySelector('[data-check]').innerHTML = checkHtml(item);
  main.querySelector('[data-after]').hidden = false;
  paintCheck(n);
  const title = main.querySelector('.check h2');
  title.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  title.focus({ preventScroll: true });
}

/* A field is as tall as its writing and never shorter than its starting rows. */
function grow(t) {
  t.style.height = 'auto';
  t.style.height = `${t.scrollHeight + 2}px`;
}

/* ---------- The Keyword Manual ---------- */

function manualHtml(focus = []) {
  return `<div class="phases${focus.length ? ' has-focus' : ''}">${PHASES.map(ph => `<section class="phase">
      <h3><b>${ph.name}</b><span>${ph.note}</span></h3>
      ${ph.steps.map(n => `<div class="mstep${focus.includes(n) ? ' is-focus' : ''}" data-step="${n}"><span class="mnum" aria-hidden="true">${n}</span><p><span class="sr-only">Step ${n}: </span>${MANUAL[n - 1]}</p></div>`).join('')}
    </section>`).join('')}
    <aside class="trap"><p class="trap-label">The trap to watch for</p><p>${TRAP}</p></aside>
    <a class="source" href="${escapeHtml(manualUrl)}" target="_blank" rel="noopener">Open the full manual</a></div>`;
}

function fitManual() {
  const modal = !manual.hidden && !wide();
  scrim.hidden = !modal;
  main.inert = modal;
  document.querySelector('.bar').inert = modal;
  document.querySelector('.save-notice').inert = modal;
  if (modal) {
    manual.setAttribute('role', 'dialog');
    manual.setAttribute('aria-modal', 'true');
  } else {
    manual.removeAttribute('role');
    manual.removeAttribute('aria-modal');
  }
}
const wide = () => matchMedia('(min-width: 1100px)').matches;
let lastOpener = null;
function openManual(steps = [], opener = null) {
  lastOpener = opener;
  manual.querySelector('.manual-body').innerHTML = manualHtml(steps);
  // On a phone the sheet keeps the answer choice in sight at its top.
  const n = Number(main.querySelector('.drill')?.dataset.n);
  const context = manual.querySelector('[data-manual-context]');
  context.hidden = !n || wide();
  if (n) context.textContent = `Drill ${n}: ${itemOf(n).prompt}`;
  manual.hidden = false;
  document.body.classList.add('manual-open');
  fitManual();
  document.querySelector('.manual-toggle').setAttribute('aria-expanded', 'true');
  const first = manual.querySelector('.mstep.is-focus');
  if (first) first.scrollIntoView({ block: 'nearest' });
  if (opener || !wide()) manual.querySelector('.close').focus();
}
function closeManual() {
  manual.hidden = true;
  fitManual();
  document.body.classList.remove('manual-open');
  document.querySelector('.manual-toggle').setAttribute('aria-expanded', 'false');
  lastOpener?.focus?.({ preventScroll: true });
  lastOpener = null;
}

/* ---------- Routing ---------- */

function route() {
  if (HOSTED && restoring) return;
  const m = /^#\/drill\/(\d+)$/.exec(location.hash);
  if (m && itemOf(Number(m[1]))) drillScreen(Number(m[1]));
  else if (location.hash === '#/finish') finish();
  else home();
  document.querySelectorAll('[data-nav="home"]').forEach(a => a.toggleAttribute('aria-current', !m));
  window.scrollTo(0, 0);
  if (!wide()) closeManual();
  main.querySelector('h1')?.focus({ preventScroll: true });
  showSaveStatus();
}
addEventListener('hashchange', route);

/* ---------- Events ---------- */

document.addEventListener('click', event => {
  const skip = event.target.closest('.skip');
  if (skip) {
    event.preventDefault();
    main.focus();
    return;
  }
  const word = event.target.closest('[data-mark]');
  if (word) {
    word.closest('.choice-words').querySelector('[tabindex="0"]').tabIndex = -1;
    word.tabIndex = 0;
    const id = word.dataset.mark;
    state.marks[id] = !state.marks[id];
    word.classList.toggle('is-marked', state.marks[id]);
    word.setAttribute('aria-pressed', String(state.marks[id]));
    syncKeys(Number(id.split('-')[0]));
    afterEdit(Number(id.split('-')[0]));
    save();
    return;
  }
  const remove = event.target.closest('[data-remove-key]');
  if (remove) {
    const [rn, ri] = remove.dataset.removeKey.split(':').map(Number);
    removeKeyword(rn, ri);
    save();
    afterEdit(rn);
    // Keep the keyboard in the list: the next chip, else the add box.
    const chips = main.querySelectorAll(`[data-chips="${rn}"] .chip-x`);
    (chips[Math.min(ri, chips.length - 1)] || main.querySelector(`[data-keys-input="${rn}"]`))?.focus();
    return;
  }
  const done = event.target.closest('[data-done]');
  if (done) { state.checked[done.dataset.done] = true; save(); }
  const writingStep = event.target.closest('[data-writing-step]');
  if (writingStep) {
    applyWritingStep(writingStep.parentElement.dataset.writingActions, writingStep.dataset.writingStep);
    return;
  }
  const editResponse = event.target.closest('[data-edit-response]')?.dataset.editResponse;
  if (editResponse) {
    const selector = { keys: '[data-keys-input]', means: 'textarea[data-field]', must: '.lines textarea' }[editResponse];
    main.querySelector(selector)?.focus();
    return;
  }
  const verdict = event.target.closest('[data-verdict]');
  if (verdict) {
    const vn = Number(main.querySelector('.drill')?.dataset.n);
    if (!isChecked(vn)) return;
    state.verdict ||= {};
    state.verdict[vn] = verdict.dataset.verdict;
    save();
    paintVerdict(vn);
    return;
  }
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (!action) return;
  const n = Number(main.querySelector('.drill')?.dataset.n);
  if (action === 'manual') {
    const button = event.target.closest('[data-action]');
    const steps = (button.dataset.steps || '').split(',').filter(Boolean).map(Number);
    if (!manual.hidden && !steps.length && button.classList.contains('manual-toggle')) closeManual();
    else openManual(steps, button);
  } else if (action === 'manual-close') closeManual();
  else if (action === 'check') {
    if (hasWritten(n)) reveal(n, true);
    else {
      const nudge = main.querySelector('[data-nudge]');
      nudge.hidden = false;
      nudge.focus();
    }
  } else if (action === 'reveal') reveal(n, false);
  else if (action === 'return-to-writing') main.querySelector(`[data-field="${n}-means"]`).focus();
  else if (action === 'add-key') commitKeyword(n);
  else if (action === 'add-line') {
    const lines = linesOf(n);
    if (lines[lines.length - 1].trim()) { lines.push(''); setLines(n, lines); save(); }
    paintLines(n, lines.length - 1);
  }
});

function afterEdit(n) {
  if (hasWritten(n)) main.querySelector('[data-nudge]')?.setAttribute('hidden', '');
  if (keyWasSeen(n)) {
    if (!isChecked(n)) {
      const actions = main.querySelector('[data-actions]');
      if (!actions.querySelector('[data-action="check"]')) actions.insertAdjacentHTML('afterbegin', checkButton(n));
    }
    main.querySelector('[data-after]').innerHTML = nextLink(n);
    paintCheck(n);
  }
}
function commitKeyword(n) {
  const input = main.querySelector(`[data-keys-input="${n}"]`);
  if (!input?.value.trim()) return;
  addKeywords(n, input.value);
  input.value = '';
  input.nextElementSibling.hidden = true;
  save();
  afterEdit(n);
  input.focus();
}

document.addEventListener('input', event => {
  const keys = event.target.closest('[data-keys-input]');
  if (keys) {
    const n = Number(keys.dataset.keysInput);
    // A comma finishes a keyword, as it would in a list written by hand.
    if (keys.value.includes(',')) {
      const parts = keys.value.split(',');
      const rest = parts.pop();
      addKeywords(n, parts.join(','));
      keys.value = rest.trimStart();
      save();
      afterEdit(n);
    }
    keys.nextElementSibling.hidden = !keys.value.trim();
    return;
  }
  const line = event.target.closest('textarea[data-line]');
  if (line) {
    const n = Number(line.dataset.line);
    const i = Number(line.dataset.i);
    const lines = linesOf(n);
    if (line.value.includes('\n')) {
      // Pasted lines become points of their own.
      const parts = line.value.split('\n');
      lines.splice(i, 1, ...parts);
      setLines(n, lines, event);
      paintLines(n, i + parts.length - 1, parts[parts.length - 1].length);
    } else {
      lines[i] = line.value;
      setLines(n, lines, event);
      grow(line);
    }
    save();
    afterEdit(n);
    return;
  }
  const t = event.target.closest('textarea[data-field]');
  if (!t) return;
  if (!editWriting(t.dataset.field, t.value, event)) return;
  grow(t);
  save();
  afterEdit(Number(t.dataset.field.split('-')[0]));
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !manual.hidden) { closeManual(); return; }
  if (event.isComposing) return;
  if (event.key === 'Tab' && !manual.hidden && !wide()) {
    const controls = Array.from(manual.querySelectorAll('button, a[href]'));
    const first = controls[0];
    const last = controls.at(-1);
    if ((event.shiftKey && event.target === first) || (!event.shiftKey && event.target === last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
    return;
  }
  const word = event.target.closest?.('[data-mark]');
  if (word && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
    event.preventDefault();
    const words = Array.from(word.closest('.choice-words').querySelectorAll('[data-mark]'));
    const i = words.indexOf(word);
    const next = {
      ArrowLeft: words[Math.max(0, i - 1)], ArrowRight: words[Math.min(words.length - 1, i + 1)],
      Home: words[0], End: words.at(-1)
    }[event.key];
    word.tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
    return;
  }
  const keys = event.target.closest?.('[data-keys-input]');
  if (keys && event.key === 'Enter') { event.preventDefault(); commitKeyword(Number(keys.dataset.keysInput)); return; }
  const line = event.target.closest?.('textarea[data-line]');
  const editor = line || event.target.closest?.('textarea[data-field]');
  const key = event.key.toLowerCase();
  const shortcut = editor && (event.ctrlKey || event.metaKey) && !event.altKey && (key === 'z' || (event.ctrlKey && key === 'y'));
  if (shortcut && !nativeWriting.has(editor)) {
    const id = line ? `${line.dataset.line}-must` : editor.dataset.field;
    const step = key === 'y' || event.shiftKey ? 'redo' : 'undo';
    if (applyWritingStep(id, step, editor)) event.preventDefault();
    return;
  }
  if (!line) return;
  const n = Number(line.dataset.line);
  const i = Number(line.dataset.i);
  const lines = linesOf(n);
  const at = line.selectionStart;
  // Enter starts the next point, carrying any words after the cursor with it.
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    lines.splice(i, 1, line.value.slice(0, at), line.value.slice(line.selectionEnd));
    setLines(n, lines); save();
    paintLines(n, i + 1, 0);
    afterEdit(n);
  // Backspace at the start of a point joins it to the one above.
  } else if (event.key === 'Backspace' && i > 0 && at === 0 && line.selectionEnd === 0) {
    event.preventDefault();
    const join = lines[i - 1].length;
    lines.splice(i - 1, 2, lines[i - 1] + line.value);
    setLines(n, lines); save();
    paintLines(n, i - 1, join);
    afterEdit(n);
  }
});
addEventListener('resize', () => { if (!manual.hidden) fitManual(); });

// Keyword lists saved before 2026-12-05 (here or in the chapter book) were one line of text. Once,
// each word in it that is not an underlined phrase becomes a typed keyword, so nothing written is
// lost. A list the book had filled from underlines (rebuildKeys) is rebuilt from those underlines.
if (!state.keywordsV2) {
  const rebuild = new Set((state.rebuildKeys || []).map(String));
  ITEMS.forEach(({ number: n }) => {
    const text = state.fields[`${n}-keys`] || '';
    const fromBookMarks = rebuild.has(String(n)) && !state.keysOwn[n];
    const items = fromBookMarks ? [] : text.split(/[,;\n]+/).map(s => s.trim()).filter(Boolean);
    const marked = markedWords(n);
    const typed = items.filter(x => !marked.some(m => sameWord(m, x)));
    if (typed.length) state.extra[n] = [...(state.extra[n] || []), ...typed];
    const list = keywordList(n).map(k => k.text).join(', ');
    if (list) state.fields[`${n}-keys`] = list; else delete state.fields[`${n}-keys`];
  });
  delete state.rebuildKeys;
  state.keysOwn = {};
  state.keywordsV2 = true;
  if (localStorage.getItem(STORE) || Object.keys(state.fields).length || Object.values(state.marks).some(Boolean)) save();
}

function start() {
  // The Manual opens beside the drill on a wide screen, so it starts open there.
  try { if (wide() && localStorage.getItem(`${STORE}:manual`) !== 'closed') openManual(); } catch { /* Continue without the saved preference. */ }
  manual.addEventListener('click', e => { if (e.target.closest('.close')) try { localStorage.setItem(`${STORE}:manual`, 'closed'); } catch {} });
  document.querySelector('.manual-toggle').addEventListener('click', () => { try { localStorage.setItem(`${STORE}:manual`, manual.hidden ? 'open' : 'closed'); } catch {} });
  route();
}

const notices = document.createElement('section');
notices.className = 'save-notice';
notices.hidden = true;
notices.innerHTML = '<p role="status"></p><div class="save-actions"></div>';
document.querySelector('.layout').before(notices);
const draftDialog = document.createElement('dialog');
draftDialog.className = 'draft-dialog';
draftDialog.setAttribute('aria-labelledby', 'draft-title');
draftDialog.innerHTML = `<form method="dialog">
    <h2 id="draft-title">Your draft from this device</h2>
    <p>Copy any writing you want to keep, then compare it with the work saved to your account.</p>
    <label for="draft-writing">Draft answers</label><textarea id="draft-writing" readonly rows="9"></textarea>
    <div class="save-actions"><button type="button" class="secondary" data-copy-draft>Copy draft</button>
    <button class="primary" value="close">Close</button></div><p role="status" data-copy-status></p>
  </form>`;
document.body.append(draftDialog);
const draftText = (draft) => ITEMS.flatMap(({ number: n }) => {
  const answers = FIELDS.flatMap(f => {
    const value = draft.fields?.[`${n}-${f.id}`]?.trim();
    return value ? [`${f.label}:\n${value}`] : [];
  });
  return answers.length ? [`${labelOf(n)}\n${answers.join('\n\n')}`] : [];
}).join('\n\n');
function showDraft() {
  draftDialog.querySelector('textarea').value = draftText(conflict ? state : archivedDraft);
  draftDialog.querySelector('[data-copy-status]').textContent = '';
  draftDialog.showModal();
  draftDialog.querySelector('textarea').focus();
}
draftDialog.querySelector('[data-copy-draft]').addEventListener('click', async () => {
  const text = draftDialog.querySelector('textarea');
  const status = draftDialog.querySelector('[data-copy-status]');
  try {
    await navigator.clipboard.writeText(text.value);
    status.textContent = 'Draft copied.';
  } catch {
    text.focus();
    text.select();
    status.textContent = 'Draft selected. Copy the selected text.';
  }
});

let noticeKey = '';
function showSaveStatus() {
  const set = (key, message, actions = []) => {
    if (noticeKey === key) return;
    noticeKey = key;
    notices.dataset.state = key;
    notices.hidden = !message;
    notices.querySelector('p').textContent = message;
    notices.querySelector('.save-actions').replaceChildren(...actions.map(([label, act]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'text';
      button.textContent = label;
      button.addEventListener('click', act);
      return button;
    }));
  };
  if (!HOSTED) {
    set(saveOk ? 'local' : 'local-error', saveOk ? '' : 'This browser could not save your work. Keep this page open and copy your writing before leaving.');
    return;
  }
  if (!account || restoring) { set('restore', ''); return; }
  if (account.preview) { set('preview', 'Teacher preview. Changes are not saved.'); return; }
  const recovery = archivedDraft ? [['View your earlier draft', showDraft]] : [];
  if (conflict) {
    set(`conflict-${saveOk}`, 'Your account has newer work. Your writing on this device is still here.', [
      ['View your draft', showDraft], ['Open saved work', openLatest]
    ]);
  } else if (saveFailed) {
    set(`save-error-${saveOk}`, saveOk ? 'Your work has not reached your account. Retry before switching devices.'
      : 'Your work could not be saved. Keep this page open and retry.', [['Retry save', postUp], ...recovery]);
  } else if (pending || dirty) {
    set('saving', 'Saving your work…', recovery);
  } else {
    set(`saved-${Boolean(archivedDraft)}`, account.revision ? 'Saved to your account.' : 'Your work will save as you write.', recovery);
  }
}

let restoring = HOSTED;
let restoreTimer = 0;
let started = false;
let replacingDraft = false;
function restoreScreen(failed) {
  document.querySelector('.bar').hidden = true;
  main.innerHTML = `<section class="home" aria-labelledby="restore-title">
    <h1 id="restore-title" tabindex="-1">Keyword Extraction</h1>
    <p class="lede" role="status">${failed ? 'We could not open your saved work. Try again to continue.' : 'Opening your saved work…'}</p>
    ${failed ? '<button class="primary" type="button" data-retry-restore>Try again</button>' : ''}
  </section>`;
  if (failed) {
    const retry = main.querySelector('[data-retry-restore]');
    retry.addEventListener('click', requestRestore);
    retry.focus();
  }
}
function requestRestore() {
  clearTimeout(restoreTimer);
  restoreScreen(false);
  postHost('lsatu:workbook-ready');
  restoreTimer = setTimeout(() => restoreScreen(true), 5000);
}
function openLatest() {
  if (!conflict || restoring) return;
  try { localStorage.setItem(archiveKey(), JSON.stringify(state)); } catch {
    showDraft();
    return;
  }
  archivedDraft = state;
  replacingDraft = true;
  restoring = true;
  if (!manual.hidden) closeManual();
  showSaveStatus();
  requestRestore();
}
function receiveRestore(message) {
  if (!restoring) return;
  clearTimeout(restoreTimer);
  if (message.status === 'unavailable') { restoreScreen(true); return; }
  const preview = message.status === 'preview';
  if (!preview && (message.status !== 'ready' || !message.user || !Number.isSafeInteger(message.revision) || message.revision < 0)) {
    restoreScreen(true);
    return;
  }
  account = { user: message.user, revision: message.revision, preview };
  writingHistory.clear();
  typing = null;
  state = { ...blank(), ...message.data, keywordsV2: true };
  pending = null;
  dirty = false;
  conflict = false;
  saveFailed = false;
  if (!preview) {
    archivedDraft = readJson(archiveKey());
    const draft = !replacingDraft && readJson(draftKey());
    if (draft?.state) {
      const wasSaved = draft.pending && draft.pending.requestId === message.lastRequestId;
      if (draft.revision === account.revision || (wasSaved && draft.dirty)) {
        state = { ...blank(), ...draft.state, keywordsV2: true };
        pending = wasSaved ? null : draft.pending;
        dirty = draft.dirty;
      } else if (!wasSaved) {
        state = { ...blank(), ...draft.state, keywordsV2: true };
        conflict = true;
      }
    } else if (!archivedDraft) {
      // Older local-only copies have no server revision. Offer them for recovery without uploading them.
      const legacy = readJson(accountKey());
      if (legacy?.fields && legacy.savedAt > (message.data?.savedAt || 0)) archivedDraft = legacy;
    }
    keepDraft();
  }
  replacingDraft = false;
  restoring = false;
  document.querySelector('.bar').hidden = false;
  if (started) route();
  else {
    started = true;
    start();
  }
  if (!conflict && (dirty || pending)) sendUp();
}

if (HOSTED) {
  addEventListener('message', event => {
    const m = event.data;
    if (event.origin !== hostOrigin || event.source !== parent || m?.workbook !== WORKBOOK) return;
    if (m.type === 'lsatu:workbook-state') receiveRestore(m);
    if (m.type === 'lsatu:workbook-save-result') receiveSave(m);
    if (m.type === 'lsatu:workbook-exit-request' && typeof m.requestId === 'string') {
      exitRequest = m.requestId;
      resolveExit();
    }
  });
  requestRestore();
} else start();
