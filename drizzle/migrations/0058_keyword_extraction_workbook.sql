-- Keyword Extraction workbook. Requires Joshua's confirmation before managed execution.
--
-- The table and its policies were created on 2026-12-05 with direct SQL (query_database), and the
-- drill row was added then with is_published = false so only admins could open it before release.
-- Every statement here is safe to run again: tables and indexes are created only if missing,
-- policies are dropped and recreated, and the drill row is upserted. Running it publishes the drill.
-- No existing student row is read, changed or removed.

begin;

-- Keyword Extraction workbook (2026-12-05).
--
-- A full-interactive guided drill: the HTML in public/guided-drill-html/110_keyword_extraction/
-- is the whole workbook (15 answer choices; the student underlines keywords, writes a translation
-- and what must be true, then checks it against the key). Unlike other interactive drills it keeps
-- the student's writing, so they can leave and come back on any device, and Joshua can read it.
--
-- workbook_progress: one row per (student, workbook). `data` is the workbook's own saved record,
-- exactly as it keeps it in localStorage (fields, underlines, typed keywords, checked drills,
-- savedAt). `checked` and `total` mirror the progress inside it so it can be listed without
-- unpacking the json. Students read and write only their own row; admins read every row.
-- Nothing deletes a row: unassigning the drill leaves the student's writing in place.

CREATE TABLE IF NOT EXISTS public.workbook_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  workbook_id text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  checked integer NOT NULL DEFAULT 0,
  total integer NOT NULL DEFAULT 0,
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, workbook_id)
);

CREATE INDEX IF NOT EXISTS workbook_progress_workbook_idx
  ON public.workbook_progress(workbook_id, updated_at DESC);

ALTER TABLE public.workbook_progress ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "own workbook progress select" ON public.workbook_progress;
CREATE POLICY "own workbook progress select" ON public.workbook_progress
  FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "own workbook progress insert" ON public.workbook_progress;
CREATE POLICY "own workbook progress insert" ON public.workbook_progress
  FOR INSERT WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own workbook progress update" ON public.workbook_progress;
CREATE POLICY "own workbook progress update" ON public.workbook_progress
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "admin read workbook progress" ON public.workbook_progress;
CREATE POLICY "admin read workbook progress" ON public.workbook_progress
  FOR SELECT USING (public.has_role(auth.uid(), 'admin'));

-- The drill itself, assignable like any guided drill.
insert into public.guided_drills
  (slug, week, order_in_week, title, category, estimated_minutes, question_count,
   question_types, question_features, reasoning_types, source_file, is_published)
values
  ('keyword-extraction-workbook', 2, 17,
   'Keyword Extraction', 'Process', 60, 14,
   array['Role'], array['Keyword Extraction'], array['Argument Structure'],
   '110_keyword_extraction/index.html', true)
on conflict (slug) do update set
  week = excluded.week, order_in_week = excluded.order_in_week, title = excluded.title,
  category = excluded.category, estimated_minutes = excluded.estimated_minutes,
  question_count = excluded.question_count, question_types = excluded.question_types,
  question_features = excluded.question_features, reasoning_types = excluded.reasoning_types,
  source_file = excluded.source_file, is_published = excluded.is_published, updated_at = now();

commit;
