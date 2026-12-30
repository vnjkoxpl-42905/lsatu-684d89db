// Runs the reactions migration in a throwaway database and checks who can read and change what.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const flag = process.argv.indexOf('--pglite-module');
const modulePath = flag >= 0 ? process.argv[flag + 1] : process.env.PGLITE_MODULE;
if (!modulePath) throw new Error('Pass --pglite-module /absolute/path/to/pglite/dist/index.js');
const { PGlite } = await import(pathToFileURL(resolve(modulePath)).href);
const db = new PGlite();
const id = (n) => `10000000-0000-4000-8000-00000000000${n}`;
const [joshua, ada, ben, threadA, threadB, messageA, messageB] = [1, 2, 3, 4, 5, 6, 7].map(id);
const migration = await readFile(new URL('../../drizzle/migrations/0061_message_reactions.sql', import.meta.url), 'utf8');
let checks = 0;
const as = async (user, role = 'authenticated') => {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? '']);
  await db.exec(`set role ${role}`);
};
const react = (message, thread, user, emoji) => db.query(
  `insert into public.message_reactions(message_id,conversation_id,user_id,emoji) values($1,$2,$3,$4)
   on conflict (message_id,user_id) do update set message_id=excluded.message_id, conversation_id=excluded.conversation_id, user_id=excluded.user_id, emoji=excluded.emoji`,
  [message, thread, user, emoji]);
const denied = async (work) => { await assert.rejects(work, (error) => error.code === '42501'); checks++; };
const seen = async (expected) => {
  const { rows } = await db.query('select user_id, emoji from public.message_reactions order by user_id, message_id');
  assert.deepEqual(rows.map((row) => [row.user_id, row.emoji]), expected); checks++;
};
try {
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create table public.conversations(id uuid primary key);
    create table public.conversation_participants(conversation_id uuid, user_id uuid);
    create table public.messages(id uuid primary key, conversation_id uuid not null);
    create function public.is_conversation_participant(c uuid, u uuid) returns boolean language sql stable security definer as $$
      select exists(select 1 from public.conversation_participants p where p.conversation_id=c and p.user_id=u) $$;
    create function public.has_role(u uuid, r text) returns boolean language sql stable as $$ select u='${joshua}'::uuid and r='admin' $$;
    alter table public.messages enable row level security;
    create policy read on public.messages for select to authenticated using (public.is_conversation_participant(conversation_id, auth.uid()) or public.has_role(auth.uid(),'admin'));
    grant usage on schema public, auth to anon, authenticated; grant select on public.messages to authenticated;
    create publication supabase_realtime;
    insert into auth.users values ('${joshua}'),('${ada}'),('${ben}');
    insert into public.conversations values ('${threadA}'),('${threadB}');
    insert into public.conversation_participants values ('${threadA}','${joshua}'),('${threadA}','${ada}'),('${threadB}','${joshua}'),('${threadB}','${ben}');
    insert into public.messages values ('${messageA}','${threadA}'),('${messageB}','${threadB}');
  `);
  await db.exec(migration.replaceAll('--> statement-breakpoint', ''));

  await as(ada);
  await react(messageA, threadA, ada, '❤️'); await seen([[ada, '❤️']]);
  await react(messageA, threadA, ada, '👍'); await seen([[ada, '👍']]);
  await react(messageA, threadA, ada, null); await seen([[ada, null]]);
  await react(messageA, threadA, ada, '‼️');
  await denied(react(messageA, threadA, joshua, '👎'));      // as someone else
  await denied(react(messageB, threadB, ada, '👎'));         // in someone else's thread
  await denied(react(messageB, threadA, ada, '👎'));         // someone else's message, filed under her own thread
  await denied(db.query('delete from public.message_reactions'));
  await assert.rejects(react(messageA, threadA, ada, ''), (error) => error.code === '23514'); checks++;
  await assert.rejects(react(messageA, threadA, ada, 'x'.repeat(17)), (error) => error.code === '23514'); checks++;

  await as(joshua);
  await react(messageA, threadA, joshua, '😂'); await react(messageB, threadB, joshua, '👍');
  await seen([[joshua, '😂'], [joshua, '👍'], [ada, '‼️']]);
  const other = await db.query(`update public.message_reactions set emoji='👎' where user_id='${ada}'`);
  assert.equal(other.affectedRows, 0); checks++;

  await as(ben); await seen([[joshua, '👍']]);
  await as(null, 'anon'); await denied(db.query('select * from public.message_reactions'));

  await db.exec('reset role');
  await db.exec(`delete from public.messages where id='${messageA}'`);
  await seen([[joshua, '👍']]);
  console.log(`message reactions: ${checks} checks passed`);
} finally { await db.close(); }
