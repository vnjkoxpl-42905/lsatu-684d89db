// Run with PGLITE_MODULE pointing to an isolated @electric-sql/pglite/dist/index.js.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PgDialect } from 'drizzle-orm/pg-core';
import { readMigrationFiles } from 'drizzle-orm/migrator';

if (!process.env.PGLITE_MODULE) throw new Error('Supply PGLITE_MODULE for the disposable test database.');
const { PGlite } = await import(pathToFileURL(process.env.PGLITE_MODULE).href);
const rootFile = (file) => readFileSync(new URL('../../' + file, import.meta.url), 'utf8');
const db = new PGlite();
const migrationConfig = { migrationsFolder: fileURLToPath(new URL('../../drizzle/migrations', import.meta.url)) };
const { entries } = JSON.parse(rootFile('drizzle/migrations/meta/_journal.json'));
const upgradeIndex = entries.findIndex(entry => entry.tag === '0059_keyword_workbook_progress');
assert(upgradeIndex >= 2, 'Drizzle must be able to discover the workbook upgrade.');
assert.equal(entries[upgradeIndex - 1].tag, '0058_keyword_extraction_workbook');
const migrations = readMigrationFiles(migrationConfig).slice(0, upgradeIndex + 1);
const [priorMigration, baseMigration, upgradeMigration] = migrations.slice(-3);
assert(upgradeMigration.folderMillis > baseMigration.folderMillis);

const namedStudent = '00000000-0000-4000-8000-000000000001';
const otherStudent = '00000000-0000-4000-8000-000000000002';
const admin = '00000000-0000-4000-8000-000000000003';
const assigned = '00000000-0000-4000-8001-000000000001';
const wrongDrill = '00000000-0000-4000-8001-000000000002';
const mirror = '00000000-0000-4000-8002-000000000001';
const seed = { drill: { items: [{ number: 1, prompt: 'Fixture prompt' }] }, answerKey: [{}] };

async function signIn(role, actor, database = db) {
  await database.exec('reset role');
  await database.query("select set_config('request.jwt.claim.sub', $1, false)", [actor]);
  await database.exec('set role ' + role);
}

const content = (assignmentId, preview) => db.query(
  'select public.get_keyword_workbook_content($1::uuid, $2::boolean) as payload',
  [assignmentId, preview],
);
const prompts = () => db.query('select public.get_keyword_workbook_teacher_prompts() as prompts');
const denied = (operation) => assert.rejects(operation, { code: '42501' });

async function prepareDatabase(db) {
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
  await db.exec(`
    -- Supabase grants new public relations to API roles by default.
    grant usage on schema auth to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter table public.guided_drill_assignments enable row level security;
    create policy "Fixture: students update own assignments" on public.guided_drill_assignments
      for all to authenticated using (student_id = auth.uid());
    grant select, update on public.guided_drill_assignments to authenticated;
    alter table public.guided_drill_assignments
      add column read_card_at timestamptz,
      add column started_at timestamptz,
      add column completed_at timestamptz;
    create table public.weekly_plans (id uuid primary key, student_id uuid, status text);
    create table public.weekly_plan_items (
      id uuid primary key, weekly_plan_id uuid, student_id uuid, status text, metadata_json jsonb
    );
  `);
}

const catalogue = (db) => db.query(
  "select question_count, is_published from public.guided_drills where slug = 'keyword-extraction-workbook'",
);
const legacyData = { fields: { '2-means': 'Existing student writing' }, checked: { 2: true } };
const progress = (db) => db.query(`
  select data, checked, total, completed_at::text, updated_at::text
  from public.workbook_progress where user_id = $1 and workbook_id = 'keyword-extraction'
`, [namedStudent]);

// Use Drizzle's actual runner and metadata with a disposable PostgreSQL connection.
function migrationSession(connection, dialect) {
  const execute = (statement) => {
    const { sql, params } = dialect.sqlToQuery(statement);
    return connection.query(sql, params);
  };
  return {
    execute,
    all: async (statement) => (await execute(statement)).rows,
    transaction: (run) => connection.transaction((transaction) => run(migrationSession(transaction, dialect))),
  };
}

async function installWorkbook(db, previous) {
  await prepareDatabase(db);
  let oldProgress;
  if (previous !== 'fresh') {
    // Reproduce the original table, the legacy API grants/policies, and its published catalogue row.
    // Some databases have the old SQL effects with no corresponding Drizzle ledger row.
    await db.exec(rootFile('drizzle/migrations/0058_keyword_extraction_workbook.sql'));
    await db.exec(`
      update public.guided_drills set is_published = true, question_count = 14
        where slug = 'keyword-extraction-workbook';
      grant select, insert, update on public.workbook_progress to public, anon, authenticated;
      create policy "own workbook progress select" on public.workbook_progress
        for select using (auth.uid() = user_id);
      create policy "own workbook progress insert" on public.workbook_progress
        for insert with check (auth.uid() = user_id);
      create policy "own workbook progress update" on public.workbook_progress
        for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
      create policy "admin read workbook progress" on public.workbook_progress
        for select using (public.has_role(auth.uid(), 'admin'));
    `);
    await db.query(`
      insert into public.workbook_progress(user_id, workbook_id, data, checked, total, updated_at)
      values ($1, 'keyword-extraction', $2, 1, 14, '2026-12-05 12:00:00+00')
    `, [namedStudent, legacyData]);
    await db.query(`
      insert into public.guided_drill_assignments(id, guided_drill_id, student_id)
      select $1, id, $2 from public.guided_drills where slug = 'keyword-extraction-workbook'
    `, [assigned, namedStudent]);
    oldProgress = (await progress(db)).rows;

    await signIn('authenticated', namedStudent, db);
    assert.deepEqual((await progress(db)).rows, oldProgress, 'The legacy policy initially allowed direct owner reads.');
    await db.exec('reset role');
  }

  await db.exec(`
    create schema drizzle;
    create table drizzle.__drizzle_migrations (id serial primary key, hash text not null, created_at bigint);
  `);
  await db.query('insert into drizzle.__drizzle_migrations(hash, created_at) values ($1, $2)', [
    priorMigration.hash, priorMigration.folderMillis,
  ]);
  if (previous === 'registered old 0058') {
    await db.query('insert into drizzle.__drizzle_migrations(hash, created_at) values ($1, $2)', [
      'original-0058-hash', baseMigration.folderMillis,
    ]);
  }

  const dialect = new PgDialect();
  const session = migrationSession(db, dialect);
  await dialect.migrate(migrations, session, migrationConfig);
  await dialect.migrate(migrations, session, migrationConfig);
  const journal = (await db.query('select hash, created_at from drizzle.__drizzle_migrations order by created_at')).rows;
  assert.deepEqual(journal, [
    { hash: priorMigration.hash, created_at: priorMigration.folderMillis },
    { hash: previous === 'registered old 0058' ? 'original-0058-hash' : baseMigration.hash, created_at: baseMigration.folderMillis },
    { hash: upgradeMigration.hash, created_at: upgradeMigration.folderMillis },
  ]);
  assert.deepEqual((await catalogue(db)).rows, [{ question_count: 13, is_published: false }]);
  assert.deepEqual((await progress(db)).rows, oldProgress ?? []);
  const acl = (await db.query(`
    select has_table_privilege('anon', 'public.keyword_workbook_content', 'select') as anon_content,
           has_table_privilege('authenticated', 'public.keyword_workbook_content', 'select') as member_content,
           has_table_privilege('anon', 'public.workbook_progress', 'select') as anon_progress,
           has_table_privilege('authenticated', 'public.workbook_progress', 'insert,update,delete') as member_writes,
           has_table_privilege('service_role', 'public.keyword_workbook_content', 'insert') as service_seed,
           has_function_privilege('anon', 'public.get_keyword_workbook_content(uuid,boolean)', 'execute') as anon_delivery,
           has_function_privilege('authenticated', 'public.get_keyword_workbook_content(uuid,boolean)', 'execute') as member_delivery,
           has_function_privilege('authenticated', 'public.can_open_keyword_workbook(uuid,boolean)', 'execute') as helper_exposed
  `)).rows[0];
  assert.deepEqual(acl, {
    anon_content: false, member_content: false, anon_progress: false, member_writes: false,
    service_seed: true, anon_delivery: false, member_delivery: true, helper_exposed: false,
  });

  if (!oldProgress) return;
  const restore = () => db.query('select public.load_keyword_workbook_progress($1) as snapshot', [assigned]);
  await signIn('authenticated', namedStudent, db);
  await denied(restore());
  assert.deepEqual((await progress(db)).rows, []);
  assert.equal((await db.query(`
    update public.guided_drill_assignments set status = 'completed' where id = $1
  `, [assigned])).affectedRows, 0);
  await signIn('authenticated', admin, db);
  assert.deepEqual((await progress(db)).rows, oldProgress);
  await db.exec('reset role');
  await db.exec("update public.guided_drills set is_published = true where slug = 'keyword-extraction-workbook'");
  await signIn('authenticated', namedStudent, db);
  assert.deepEqual((await restore()).rows[0].snapshot, { data: legacyData, revision: 1, last_request_id: null });

  const store = (revision, requestId) => db.query(`
    select public.save_keyword_workbook_progress($1, $2, $3, $4) as result
  `, [assigned, revision, requestId, legacyData]);
  const requestId = '00000000-0000-4000-8003-000000000001';
  assert.deepEqual((await store(1, requestId)).rows[0].result, { status: 'saved', revision: 2, completed: false });
  assert.deepEqual((await store(1, requestId)).rows[0].result, { status: 'saved', revision: 2, completed: false });
  assert.deepEqual((await store(1, mirror)).rows[0].result, { status: 'conflict', revision: 2 });
}

try {
  await installWorkbook(db, 'fresh');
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

for (const previous of ['manually applied old 0058', 'registered old 0058']) {
  const database = new PGlite();
  try {
    await installWorkbook(database, previous);
    console.log(`Keyword workbook Drizzle upgrade passed from ${previous}.`);
  } finally {
    await database.close();
  }
}
