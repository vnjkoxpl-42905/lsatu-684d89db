// Run with PGLITE_MODULE pointing to an isolated @electric-sql/pglite/dist/index.js.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

if (!process.env.PGLITE_MODULE) throw new Error('Supply PGLITE_MODULE for the disposable test database.');
const { PGlite } = await import(pathToFileURL(process.env.PGLITE_MODULE).href);
const rootFile = (file) => readFileSync(new URL('../../' + file, import.meta.url), 'utf8');
const db = new PGlite();

const namedStudent = '00000000-0000-4000-8000-000000000001';
const otherStudent = '00000000-0000-4000-8000-000000000002';
const admin = '00000000-0000-4000-8000-000000000003';
const assigned = '00000000-0000-4000-8001-000000000001';
const wrongDrill = '00000000-0000-4000-8001-000000000002';
const mirror = '00000000-0000-4000-8002-000000000001';
const seed = { drill: { items: [{ number: 1, prompt: 'Fixture prompt' }] }, answerKey: [{}] };

async function signIn(role, actor) {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [actor]);
  await db.exec('set role ' + role);
}

const content = (assignmentId, preview) => db.query(
  'select public.get_keyword_workbook_content($1::uuid, $2::boolean) as payload',
  [assignmentId, preview],
);
const prompts = () => db.query('select public.get_keyword_workbook_teacher_prompts() as prompts');
const denied = (operation) => assert.rejects(operation, { code: '42501' });

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function public.has_role(actor uuid, requested text) returns boolean language sql stable
      as $$ select actor = '${admin}'::uuid and requested = 'admin' $$;
    create table public.guided_drills (
      id uuid primary key default gen_random_uuid(), slug text unique, week integer, order_in_week integer,
      title text, category text, estimated_minutes integer, question_count integer, question_types text[],
      question_features text[], reasoning_types text[], source_file text, is_published boolean, updated_at timestamptz
    );
    create table public.guided_drill_assignments (
      id uuid primary key, guided_drill_id uuid references public.guided_drills, student_id uuid,
      status text default 'assigned', issuance integer default 1, unlock_at timestamptz
    );
    create table public.classroom_items (
      id uuid primary key, student_id uuid, source_table text, source_id text, title text,
      status text default 'assigned', visible_to_student boolean default true, metadata_json jsonb,
      unlock_at timestamptz, created_at timestamptz default now(), issuance integer default 1
    );
  `);

  const delivery = rootFile('supabase/migrations/20261028140000_student_work_delivery.sql');
  const first = delivery.indexOf('create or replace function public.student_work_native_table(');
  const last = delivery.indexOf('create or replace function public.get_student_work_access(');
  assert(first >= 0 && last > first, 'Assignment availability fixture must use the real SQL helpers.');
  await db.exec(delivery.slice(first, last));
  await db.exec(rootFile('drizzle/migrations/0058_keyword_extraction_workbook.sql'));
  await db.query(`
    insert into public.guided_drill_assignments (id, guided_drill_id, student_id)
    select $1, id, $2 from public.guided_drills where slug = 'keyword-extraction-workbook'
  `, [assigned, namedStudent]);
  await db.exec("insert into public.guided_drills (slug, is_published) values ('unrelated-drill', true)");
  await db.query(`
    insert into public.guided_drill_assignments (id, guided_drill_id, student_id)
    select $1, id, $2 from public.guided_drills where slug = 'unrelated-drill'
  `, [wrongDrill, namedStudent]);

  await signIn('authenticated', admin);
  await assert.rejects(content(null, true), { code: 'P0002' });
  assert.deepEqual((await prompts()).rows[0].prompts, {});
  await denied(content(null, false));
  await denied(content(assigned, true));

  await db.exec('reset role');
  await db.query('insert into public.keyword_workbook_content (payload) values ($1::jsonb)', [JSON.stringify(seed)]);
  await signIn('authenticated', admin);
  assert.deepEqual((await content(null, true)).rows[0].payload, seed);
  assert.deepEqual((await prompts()).rows[0].prompts, { 1: 'Fixture prompt' });
  await denied(content(assigned, false));

  await signIn('authenticated', namedStudent);
  await denied(content(assigned, false));
  await denied(content(null, true));
  await denied(prompts());
  await denied(db.query('select payload from public.keyword_workbook_content'));
  await denied(db.query('select public.can_open_keyword_workbook($1, false)', [assigned]));

  await signIn('anon', '');
  await denied(content(assigned, false));
  await denied(prompts());

  await db.exec('reset role');
  await db.exec("update public.guided_drills set is_published = true where slug = 'keyword-extraction-workbook'");
  await signIn('authenticated', otherStudent);
  await denied(content(assigned, false));
  await denied(content(null, false));
  await signIn('authenticated', namedStudent);
  await denied(content(wrongDrill, false));
  await denied(content(assigned, null));
  assert.deepEqual((await content(assigned, false)).rows[0].payload, seed);

  await db.exec('reset role');
  await db.query("update public.guided_drill_assignments set unlock_at = now() + interval '1 hour' where id = $1", [assigned]);
  await signIn('authenticated', namedStudent);
  await denied(content(assigned, false));

  await db.exec('reset role');
  await db.query('update public.guided_drill_assignments set unlock_at = null where id = $1', [assigned]);
  await db.query(`
    insert into public.classroom_items (id, student_id, source_table, source_id, visible_to_student)
    values ($1, $2, 'guided_drill_assignments', $3, false)
  `, [mirror, namedStudent, assigned]);
  await signIn('authenticated', namedStudent);
  await denied(content(assigned, false));

  await db.exec('reset role');
  await db.query('update public.classroom_items set visible_to_student = true where id = $1', [mirror]);
  await signIn('authenticated', namedStudent);
  assert.deepEqual((await content(assigned, false)).rows[0].payload, seed);

  await db.exec('reset role');
  await db.query("update public.guided_drill_assignments set status = 'revoked' where id = $1", [assigned]);
  await signIn('authenticated', namedStudent);
  await denied(content(assigned, false));

  console.log('Keyword workbook access matrix passed against the real assignment availability functions.');
} finally {
  await db.close();
}
