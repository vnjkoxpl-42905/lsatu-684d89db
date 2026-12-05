import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import shell from '@/data/keywordExtractionWorkbook.html?raw';

const ASSET_PATH = '/guided-drill-html/110_keyword_extraction';

type WorkbookContent = { drill: { items: unknown[] }; answerKey: unknown[] };
export type WorkbookPrompts = Record<number, string>;

// These RPCs are newer than the generated database types.
const rpc = () => supabase as unknown as SupabaseClient;

export async function loadKeywordWorkbookContent(assignmentId: string | null, preview: boolean) {
  const { data, error } = await rpc().rpc('get_keyword_workbook_content', {
    p_assignment_id: assignmentId,
    p_preview: preview,
  });
  if (error?.code === '42501') return null;
  if (error) throw error;
  if (!Array.isArray(data?.drill?.items) || !Array.isArray(data?.answerKey)
      || data.drill.items.length === 0 || data.drill.items.length !== data.answerKey.length) {
    throw new Error('Workbook content is incomplete');
  }
  return data as WorkbookContent;
}

export async function loadKeywordWorkbookTeacherPrompts(): Promise<WorkbookPrompts> {
  const { data, error } = await rpc().rpc('get_keyword_workbook_teacher_prompts');
  if (error) throw error;
  return data ?? {};
}

function inlineJson(value: unknown) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/** The markup and styles carry no proprietary prompts. The data comes only from the authorized RPC. */
export function buildKeywordWorkbookHtml(content: WorkbookContent, origin: string) {
  const assets = new URL(ASSET_PATH, origin).href;
  const script = `<script>const DRILL = ${inlineJson(content.drill)};\nconst ANSWER_KEY = ${inlineJson(content.answerKey)};</script>`;
  return shell.replace(/__WORKBOOK_ASSETS__/g, assets).replace('<!-- WORKBOOK_CONTENT -->', () => script);
}
