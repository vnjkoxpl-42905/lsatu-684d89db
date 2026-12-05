import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildKeywordWorkbookHtml,
  loadKeywordWorkbookContent,
  loadKeywordWorkbookTeacherPrompts,
} from './keywordWorkbookContent';

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));

describe('private keyword workbook content', () => {
  const payload = { drill: { items: [{ number: 1, prompt: 'Sample prompt' }] }, answerKey: [{}] };

  beforeEach(() => rpc.mockReset());

  it('requests student content by assignment without supplying a student ID', async () => {
    rpc.mockResolvedValue({ data: payload, error: null });
    await expect(loadKeywordWorkbookContent('assignment-1', false)).resolves.toEqual(payload);
    expect(rpc).toHaveBeenCalledWith('get_keyword_workbook_content', {
      p_assignment_id: 'assignment-1', p_preview: false,
    });
  });

  it('distinguishes a server denial and an unavailable workbook', async () => {
    rpc.mockResolvedValueOnce({ error: { code: '42501' } })
      .mockResolvedValueOnce({ error: { code: 'P0002' } });
    await expect(loadKeywordWorkbookContent(null, true)).resolves.toBeNull();
    await expect(loadKeywordWorkbookContent(null, true)).rejects.toMatchObject({ code: 'P0002' });
  });

  it('reads prompts separately for teacher review', async () => {
    rpc.mockResolvedValue({ data: { 1: 'Sample prompt' }, error: null });
    await expect(loadKeywordWorkbookTeacherPrompts()).resolves.toEqual({ 1: 'Sample prompt' });
    expect(rpc).toHaveBeenCalledWith('get_keyword_workbook_teacher_prompts');
  });

  it('preserves fragment navigation and never renders private strings as raw script markup', () => {
    const html = buildKeywordWorkbookHtml({
      drill: { items: [{ number: 1, prompt: '</script><svg onload="x">\u2028' }] },
      answerKey: [{}],
    }, 'https://lsatu.example');
    expect(html).toContain('<base href="about:srcdoc"');
    expect(html).toContain('src="https://lsatu.example/guided-drill-html/110_keyword_extraction/app.js?');
    expect(html).toContain('\\u003c/script>\\u003csvg');
    expect(html).toContain('\\u2028');
    expect(html).not.toContain('<svg onload=');
  });
});
