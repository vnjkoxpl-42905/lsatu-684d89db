-- Base table and unpublished workbook catalogue entry. 0059 installs protected delivery.

-- Drizzle owns the transaction. Wrap the complete file in one transaction for a manual apply.

create table if not exists public.workbook_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  workbook_id text not null,
  data jsonb not null default '{}'::jsonb,
  checked integer not null default 0,
  total integer not null default 0,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (user_id, workbook_id)
);
--> statement-breakpoint

create index if not exists workbook_progress_workbook_idx
  on public.workbook_progress(workbook_id, updated_at desc);
--> statement-breakpoint

alter table public.workbook_progress enable row level security;
--> statement-breakpoint

revoke all on public.workbook_progress from public, anon, authenticated;
--> statement-breakpoint

insert into public.guided_drills
  (slug, week, order_in_week, title, category, estimated_minutes, question_count,
   question_types, question_features, reasoning_types, source_file, is_published)
values
  ('keyword-extraction-workbook', 2, 17,
   'Keyword Extraction', 'Process', 60, 13,
   array['Role'], array['Keyword Extraction'], array['Argument Structure'],
   '110_keyword_extraction/index.html', false)
on conflict (slug) do nothing;
