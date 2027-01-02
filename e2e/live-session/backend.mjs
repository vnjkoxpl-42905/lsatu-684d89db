// A local stand-in for the live backend: real Postgres running the real migration, behind the
// same sign-in, database and realtime protocols the app's own client speaks. Test accounts only.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import postgres from 'postgres'
import { WebSocketServer } from 'ws'

const here = path.dirname(fileURLToPath(import.meta.url))
const BIN = process.env.PG_BIN ?? 'C:/Program Files/PostgreSQL/17/bin'
const id = (n) => `10000000-0000-4000-8000-00000000000${n}`
export const PEOPLE = {
  joshua: { id: id(1), name: 'Joshua', admin: true }, casey: { id: id(2), name: 'Casey' },
  drew: { id: id(3), name: 'Drew' }, gone: { id: id(4), name: 'Archived student', archived: true }, other: { id: id(5), name: 'Second teacher', admin: true },
}
const SCHEMA = `
  create schema auth; create table auth.users(id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
  grant usage on schema auth to authenticated, anon;
  create type public.app_role as enum ('admin','user');
  create table public.user_roles(user_id uuid, role public.app_role);
  create table public.profiles(class_id text primary key, display_name text, archived_at timestamptz, has_classroom_access boolean default true, has_drill_access boolean default true, has_practice_access boolean default true);
  create table public.attempts(id serial primary key, class_id text, qid text, correct boolean);
  create table public.smartboard_sessions(id uuid primary key default gen_random_uuid(), student_id uuid not null, created_by uuid not null, title text not null default 'Smartboard session', excalidraw_scene_json jsonb not null default '{}'::jsonb, preview_image_path text, export_pdf_path text, session_date date not null default current_date, posted_to_classroom boolean not null default false, linked_recap_item_id uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
  create function public.has_role(_user_id uuid, _role public.app_role) returns boolean language sql stable security definer set search_path to 'public' as $$ select exists(select 1 from public.user_roles where user_id=_user_id and role=_role) $$;
  grant select on public.profiles, public.user_roles to authenticated; alter table public.profiles enable row level security; alter table public.user_roles enable row level security;
  create policy own on public.profiles for select to authenticated using (class_id = auth.uid()::text or public.has_role(auth.uid(),'admin'));
  create policy own on public.user_roles for select to authenticated using (user_id = auth.uid());
  alter table public.smartboard_sessions enable row level security; grant select, insert, update, delete on public.smartboard_sessions to authenticated;
  create policy "Admins manage smartboard sessions" on public.smartboard_sessions for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
  create policy "Students view own smartboard sessions" on public.smartboard_sessions for select to authenticated using (student_id = auth.uid());
  create function public.get_student_access_notice() returns jsonb language sql as $$ select '[]'::jsonb $$;
  create schema realtime; grant usage on schema realtime to authenticated;
  create table realtime.messages(id uuid default gen_random_uuid(), topic text, extension text, payload jsonb, event text, private boolean, inserted_at timestamptz default now());
  alter table realtime.messages enable row level security; grant select, insert on realtime.messages to authenticated;
  create function realtime.topic() returns text language sql stable as $$ select nullif(current_setting('realtime.topic', true), '')::text $$;
  create policy authenticated_can_receive_own_topics on realtime.messages for select to authenticated using (
    case when realtime.topic() like 'user:%' then nullif(split_part(realtime.topic(),':',2),'')::uuid = auth.uid() else false end);
  -- realtime.send as the live project defines it (read 2026-12-31).
  create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language plpgsql as $$
  declare generated_id uuid; final_payload jsonb; begin begin
    generated_id := gen_random_uuid();
    if jsonb_typeof(payload) <> 'object' or payload ? 'id' then final_payload := payload; else final_payload := jsonb_set(payload, '{id}', to_jsonb(generated_id)); end if;
    execute format('SET LOCAL realtime.topic TO %L', topic);
    insert into realtime.messages(id, payload, event, topic, private, extension) values (generated_id, final_payload, event, topic, private, 'broadcast');
  exception when others then raise warning 'WarnSendingBroadcastMessage: %', sqlerrm; end; end $$;
  create function realtime.tell() returns trigger language plpgsql as $$ begin perform pg_notify('rt', new.id::text); return new; end $$;
  create trigger tell after insert on realtime.messages for each row when (new.extension = 'broadcast' and new.private) execute function realtime.tell();
`
/** A fresh database on a throwaway cluster, with the migration applied. */
export async function startDb(port = 55471) {
  const dir = path.join(tmpdir(), `lsatu-live-pg-${port}`), run = (exe, args) => execFileSync(path.join(BIN, exe), args, { stdio: 'ignore' })
  if (!existsSync(path.join(dir, 'PG_VERSION'))) run('initdb.exe', ['-D', dir, '-A', 'trust', '-U', 'postgres', '-E', 'UTF8', '--no-sync'])
  try { run('pg_ctl.exe', ['-D', dir, 'status']) } catch { run('pg_ctl.exe', ['-D', dir, '-o', `-p ${port} -h 127.0.0.1 -c fsync=off`, '-l', path.join(dir, 'log.txt'), '-w', 'start']) }
  const at = { host: '127.0.0.1', port, username: 'postgres', onnotice: () => {} }
  const root = postgres({ ...at, database: 'postgres', max: 1 }), name = `live_${Date.now()}`
  for (const r of ['anon', 'authenticated']) await root.unsafe(`do $$ begin create role ${r} nologin; exception when duplicate_object then null; end $$`)
  await root.unsafe(`create database ${name}`); await root.end()
  const sql = postgres({ ...at, database: name, max: 12 })
  await sql.unsafe(SCHEMA)
  for (const p of Object.values(PEOPLE)) {
    await sql`insert into auth.users values (${p.id})`
    await sql`insert into profiles(class_id, display_name, archived_at) values (${p.id}, ${p.name}, ${p.archived ? new Date() : null})`
    if (p.admin) await sql`insert into user_roles values (${p.id}, 'admin')`
  }
  await sql`insert into attempts(class_id, qid, correct) values (${PEOPLE.casey.id}, 'PT1-S1-Q1', true)`
  for (const file of ['0062_live_session.sql', ...(process.env.NO_INK ? [] : ['0063_live_ink.sql']), ...(process.env.NO_BOARD ? [] : ['0064_live_board.sql'])]) await sql.unsafe(readFileSync(path.join(here, '../../drizzle/migrations/', file), 'utf8'))
  /** Run as a signed-in person, with only the rights a browser would have. */
  const as = (who, work) => sql.begin(async (t) => { await t`select set_config('request.jwt.claim.sub', ${who ?? ''}, true)`; await t.unsafe(`set local role ${who ? 'authenticated' : 'anon'}`); return work(t) })
  return { sql, as, stop: async () => { await sql.end(); run('pg_ctl.exe', ['-D', dir, '-m', 'fast', 'stop']) } }
}
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
/** The signed-in state the app's own client would have saved in the browser. */
export function signIn(who) {
  const exp = Math.floor(Date.now() / 1000) + 86400, user = { id: who.id, aud: 'authenticated', role: 'authenticated', email: `${who.name.toLowerCase().replace(/\W/g, '')}@example.test`, app_metadata: {}, user_metadata: { display_name: who.name }, created_at: '2026-01-01T00:00:00Z' }
  return { access_token: `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: who.id, exp, role: 'authenticated' })}.x`, refresh_token: who.id, token_type: 'bearer', expires_in: 86400, expires_at: exp, user }
}
const subject = (h) => { try { return JSON.parse(Buffer.from(String(h).split('.')[1], 'base64url')).sub ?? null } catch { return null } }

export async function startBackend({ port = 54431, pg = 55471 } = {}) {
  const db = await startDb(pg), { sql, as } = db, log = []
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }
  const http = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x'), who = subject(req.headers.authorization)
    const say = (code, body, more = {}) => { const text = JSON.stringify(body); if (/live/.test(url.pathname)) log.push({ who, path: url.pathname, text }); res.writeHead(code, { ...cors, 'content-type': 'application/json', ...more }).end(req.method === 'HEAD' ? undefined : text) }
    if (req.method === 'OPTIONS') return res.writeHead(204, cors).end()
    let raw = ''; for await (const c of req) raw += c
    try {
      if (url.pathname.startsWith('/auth/v1/user')) return say(200, signIn(Object.values(PEOPLE).find((p) => p.id === who)).user)
      if (url.pathname.startsWith('/auth/v1/token')) return say(200, signIn(Object.values(PEOPLE).find((p) => p.id === JSON.parse(raw).refresh_token)))
      const admin = Object.values(PEOPLE).some((p) => p.admin && p.id === who)
      if (url.pathname === '/functions/v1/admin-manage-users' && req.method === 'GET' && admin) {
        if (req.headers['x-mode'] === 'analytics') return say(200, null)
        return say(200, Object.values(PEOPLE).map((p) => ({
          class_id: p.id, display_name: p.name, email: signIn(p).user.email, role: p.admin ? 'admin' : 'user',
          archived_at: p.archived ? '2026-01-01T12:00:00Z' : null, access_tier: null, last_seen_at: null,
          has_drill_access: true, has_classroom_access: true, has_practice_access: true, created_at: '2026-01-01T00:00:00Z',
        })))
      }
      const fn = url.pathname.match(/^\/rest\/v1\/rpc\/(\w+)$/)?.[1]
      if (fn === 'get_assignment_counts_per_student' && admin) return say(200, [])
      if (fn === 'get_student_work_receipts' && who) return say(200, [])
      if (fn === 'get_student_work_access' && who) return say(200, who === PEOPLE.casey.id ? [
        { source_table: 'classroom_items', source_id: id(8), issuance: 1, available: true },
      ] : [])
      if (fn) {
        const args = raw ? JSON.parse(raw) : {}, names = Object.keys(args)
        if (!(await sql`select 1 from pg_proc where proname = ${fn} and pronamespace = 'public'::regnamespace`).length) return say(404, { code: 'PGRST202', message: `no function ${fn}` })
        const [row] = await as(who, (t) => t.unsafe(`select to_jsonb(public.${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')})) as v`, names.map((n) => (typeof args[n] === 'object' ? t.json(args[n]) : args[n]))))
        return say(200, row.v)
      }
      const table = url.pathname.match(/^\/rest\/v1\/(\w+)$/)?.[1], one = /pgrst\.object/.test(req.headers.accept ?? '')
      let rows = []
      if (table === 'classroom_items' && req.method === 'GET' && (admin || who === PEOPLE.casey.id)
        && url.searchParams.get('student_id') === 'eq.' + PEOPLE.casey.id
        && (!url.searchParams.has('id') || url.searchParams.get('id') === 'eq.' + id(8))) {
        const note = { id: id(8), type: 'note', title: 'Test reading page', student_id: PEOPLE.casey.id, status: 'assigned',
          visible_to_student: true, unlock_at: null, source_table: null, source_id: null, content_markdown: 'Our shared test note.' }
        return say(200, one ? note : [note])
      }
      if (table === 'attempts' && req.method === 'GET' && admin && url.searchParams.get('class_id') === 'eq.' + PEOPLE.casey.id) {
        return say(200, [{ qid: 'PT101-S2-Q6', mode: 'drill', correct: false, selected_answer: 'D', timestamp_iso: '2026-12-01T00:00:00Z' }])
      }
      if (table === 'live_events' && url.searchParams.get('body->>k') === 'eq.open' && admin) {
        const ids = (url.searchParams.get('session_id') ?? '').slice(4, -1).split(',').filter(Boolean)
        return say(200, await as(who, (t) => t`select body->>'qid' as qid from live_events where session_id::text in ${t(ids)} and body->>'k' = 'open'`))
      }
      if (table === 'smartboard_sessions' && (req.method === 'POST' || req.method === 'PATCH')) {
        const body = JSON.parse(raw), cols = Object.keys(body), vals = cols.map((c) => (typeof body[c] === 'object' ? sql.json(body[c]) : body[c]))
        rows = await as(who, (t) => req.method === 'POST' ? t.unsafe(`insert into public.${table}(${cols}) values (${cols.map((_, i) => `$${i + 1}`)}) returning *`, vals)
          : t.unsafe(`update public.${table} set ${cols.map((c, i) => `${c} = $${i + 1}`)} where id = $${cols.length + 1} returning *`, [...vals, url.searchParams.get('id').slice(3)]))
      }
      if (table && req.method !== 'POST' && req.method !== 'PATCH' && (await sql`select 1 from pg_tables where schemaname = 'public' and tablename = ${table}`).length) {
        const where = [...url.searchParams].filter(([, v]) => v.startsWith('eq.')), order = url.searchParams.get('order')?.split(',')[0].split('.')
        rows = await as(who, (t) => t.unsafe(`select * from public.${table}${where.length ? ' where ' + where.map(([k], i) => `${k}::text = $${i + 1}`).join(' and ') : ''}${order ? ` order by ${order[0]} ${order[1] === 'desc' ? 'desc' : 'asc'}` : ''}`, where.map(([, v]) => v.slice(3))))
      }
      if (one) return rows.length ? say(200, rows[0]) : say(406, { code: 'PGRST116', message: 'no rows', details: '0 rows' })
      return say(200, rows, { 'content-range': `*/${rows.length}` })
    } catch (e) { return say(e.code === '42501' ? 403 : 400, { code: e.code, message: e.message }) }
  })
  /* Realtime: join a private channel under the real policies, presence, and broadcasts from the database. */
  /** The client packs its own broadcasts: six lengths, then the names, then the message. */
  const unpack = (b) => { const [, j, r, t, e, m] = b; let at = 7; const take = (n) => b.subarray(at, (at += n)).toString(); const join = take(j), ref = take(r), topic = take(t), event = take(e); take(m); return [join, ref, topic, 'broadcast', { type: 'broadcast', event, payload: JSON.parse(b.subarray(at)) }] }
  const socks = new Set(), wss = new WebSocketServer({ server: http })
  const allowed = async (who, topic, how) => { try { return await as(who, async (t) => {
    await t`select set_config('realtime.topic', ${topic}, true)`
    if (how !== 'read') { await t`insert into realtime.messages(topic, extension, event, private) values (${topic}, ${how}, 'x', false)`; return true }
    return (await t`select pg_get_expr(polqual, polrelid) q from pg_policy where polrelid = 'realtime.messages'::regclass and polcmd = 'r'`.then((ps) => t.unsafe(`select ${ps.map((p) => `(${p.q})`).join(' or ')} ok`)))[0].ok }) } catch { return false } }
  wss.on('connection', (ws) => {
    const me = { ws, chans: new Map() }; socks.add(me)
    const out = (join, ref, topic, event, payload) => ws.readyState === 1 && ws.send(JSON.stringify(me.v2 ? [join, ref, topic, event, payload] : { topic, event, payload, ref, join_ref: join }))
    me.out = out
    ws.on('message', async (buf, binary) => {
      let m; try { m = binary ? unpack(buf) : JSON.parse(buf) } catch { return }
      me.v2 = Array.isArray(m); const [join, ref, topic, event, payload] = me.v2 ? m : [m.join_ref, m.ref, m.topic, m.event, m.payload]
      if (event === 'heartbeat') return out(null, ref, topic, 'phx_reply', { status: 'ok', response: {} })
      const name = topic.replace(/^realtime:/, '')
      if (event === 'phx_join') {
        const who = subject(payload.access_token), priv = payload.config?.private
        if (priv && !(await allowed(who, name, 'read'))) return out(join, ref, topic, 'phx_reply', { status: 'error', response: { reason: 'Unauthorized: You do not have permissions to read from this Channel topic: ' + name } })
        me.chans.set(name, { join, topic, who, key: payload.config?.presence?.key || String(Math.random()), meta: null })
        out(join, ref, topic, 'phx_reply', { status: 'ok', response: { postgres_changes: (payload.config?.postgres_changes ?? []).map((c, i) => ({ ...c, id: i + 1 })) } })
        const state = {}; for (const s of socks) { const c = s.chans.get(name); if (c?.meta) (state[c.key] ??= { metas: [] }).metas.push(c.meta) }
        out(join, null, topic, 'presence_state', state)
      } else if (event === 'phx_leave') { leave(name); out(join, ref, topic, 'phx_reply', { status: 'ok', response: {} }) }
      else if (event === 'presence' && payload.event === 'track') {
        const c = me.chans.get(name); if (!c || !(await allowed(c.who, name, 'presence'))) return out(join, ref, topic, 'phx_reply', { status: 'error', response: {} })
        c.meta = { ...payload.payload, phx_ref: String(Math.random()) }; out(join, ref, topic, 'phx_reply', { status: 'ok', response: {} }); diff(name, { [c.key]: { metas: [c.meta] } }, {})
      } else if (event === 'broadcast') {
        // Sent by a person, not the database. The rule is read once per channel, as the live service does.
        const c = me.chans.get(name); if (!c || !(await (c.may ??= allowed(c.who, name, 'broadcast')))) return
        for (const s of socks) { const to = s.chans.get(name); if (to && s !== me) s.out(to.join, null, to.topic, 'broadcast', payload) }
      } else out(join, ref, topic, 'phx_reply', { status: 'ok', response: {} })
    })
    const leave = (name) => { const c = me.chans.get(name); me.chans.delete(name); if (c?.meta) diff(name, {}, { [c.key]: { metas: [c.meta] } }) }
    ws.on('close', () => { socks.delete(me); for (const n of [...me.chans.keys()]) leave(n) })
  })
  const each = (name, fn) => { for (const s of socks) { const c = s.chans.get(name); if (c) fn(s, c) } }
  const diff = (name, joins, leaves) => each(name, (s, c) => s.out(c.join, null, c.topic, 'presence_diff', { joins, leaves }))
  await sql.listen('rt', async (mid) => {
    const [m] = await sql`select * from realtime.messages where id = ${mid}`; if (state.mute) return
    each(m.topic, (s, c) => { log.push({ who: c.who, path: 'ws ' + m.topic, text: JSON.stringify(m.payload) }); s.out(c.join, null, c.topic, 'broadcast', { type: 'broadcast', event: m.event, payload: m.payload, meta: { id: m.id } }) })
  })
  /** mute drops broadcasts, the way the live service can. cut() closes every socket. */
  const state = { mute: false }
  await new Promise((ok) => http.listen(port, '127.0.0.1', ok))
  return { ...db, url: `http://127.0.0.1:${port}`, log, state, cut: () => { for (const s of socks) s.ws.terminate() }, stop: async () => { for (const s of socks) s.ws.terminate(); http.close(); await db.stop() } }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) { const b = await startBackend(); console.log('ready', b.url) }
