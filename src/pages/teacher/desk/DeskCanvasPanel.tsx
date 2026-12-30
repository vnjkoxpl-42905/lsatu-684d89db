import { useState, type ReactNode } from 'react';
import {
  Bold,
  ChevronDown,
  Cloud,
  Copy,
  FileDown,
  FileText,
  Italic,
  LayoutTemplate,
  List,
  ListOrdered,
  Loader2,
  Printer,
  Redo2,
  Share2,
  SlidersHorizontal,
  Sparkles,
  TextCursorInput,
  Undo2,
  WandSparkles,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { supabase } from '@/integrations/supabase/client';
import { DraftEditor } from './DraftEditor';
import { copyCanvasMarkdown, downloadCanvasMarkdown, downloadCanvasPdf } from './canvasExports';

type CanvasAiAction = 'polish' | 'outline' | 'draft';

const CANVAS_TITLE = 'Collaborative Workspace';

const AI_ACTIONS: Record<CanvasAiAction, { label: string; instruction: string }> = {
  polish: {
    label: 'Polish document',
    instruction:
      'Polish this full canvas while preserving the author’s voice, structure, and intent. Return only the revised markdown.',
  },
  outline: {
    label: 'Make outline',
    instruction:
      'Convert this canvas into a structured outline with clear headings, nested bullets where useful, and no extra commentary. Return only markdown.',
  },
  draft: {
    label: 'Draft next version',
    instruction:
      'Rewrite this canvas as a cleaner second draft. Keep the same core ideas, improve flow and clarity, and return only markdown.',
  },
};

interface DeskCanvasPanelProps {
  value: string;
  onChange: (value: string) => void;
  onClose: () => void;
  canUseAi: boolean;
  onAskAssistantFromCanvas?: (prompt: string) => void;
}

export function DeskCanvasPanel({
  value,
  onChange,
  onClose,
  canUseAi,
}: DeskCanvasPanelProps) {
  const [creating, setCreating] = useState<CanvasAiAction | null>(null);

  const runAiAction = async (action: CanvasAiAction) => {
    const body = value.trim();
    if (!body) {
      toast.error('Add canvas text before using AI actions.');
      return;
    }
    if (!canUseAi) {
      toast.error('AI actions connect on the live teacher desk.');
      return;
    }

    setCreating(action);
    try {
      const { data, error } = await supabase.functions.invoke('polish-message', {
        body: { text: value, instruction: AI_ACTIONS[action].instruction },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      const polished = typeof data?.polished === 'string' ? data.polished.trim() : '';
      if (!polished) throw new Error('The assistant returned an empty document.');
      onChange(polished);
      toast.success(`${AI_ACTIONS[action].label} complete`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update the canvas');
    } finally {
      setCreating(null);
    }
  };

  const focusDocument = () => {
    const editor = document.querySelector<HTMLTextAreaElement>('[aria-label="Collaborative canvas document"]');
    editor?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    editor?.focus();
  };

  const exportPdf = async () => {
    try {
      await downloadCanvasPdf(CANVAS_TITLE, value);
      toast.success('PDF exported');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not export PDF');
    }
  };

  const exportMarkdown = () => {
    downloadCanvasMarkdown(CANVAS_TITLE, value);
    toast.success('Markdown exported');
  };

  const copyMarkdown = async () => {
    try {
      await copyCanvasMarkdown(value);
      toast.success('Markdown copied');
    } catch {
      toast.error('Could not copy markdown');
    }
  };

  return (
    <section
      aria-label="Collaborative Workspace"
      className="relative flex min-h-[560px] min-w-0 flex-1 flex-col overflow-hidden rounded-[28px] border border-border bg-card text-foreground shadow-lg"
    >
      <div className="flex min-h-14 items-center gap-3 border-b border-border px-5 text-sm text-foreground">
        <h2 className="w-56 shrink-0 truncate font-medium">Collaborative Workspace</h2>
        <div className="hidden items-center gap-1 text-foreground md:flex">
          <ToolbarButton label="Cloud status">
            <Cloud className="h-4 w-4" strokeWidth={1.8} />
          </ToolbarButton>
          <ToolbarButton label="Undo">
            <Undo2 className="h-4 w-4" strokeWidth={1.8} />
          </ToolbarButton>
          <ToolbarButton label="Redo">
            <Redo2 className="h-4 w-4" strokeWidth={1.8} />
          </ToolbarButton>
          <span className="mx-2 h-6 w-px bg-muted" />
          <button
            type="button"
            className="inline-flex h-8 items-center gap-2 rounded-md px-2.5 text-sm font-medium text-foreground transition hover:bg-accent"
          >
            Normal text
            <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.7} />
          </button>
          <span className="mx-2 h-6 w-px bg-muted" />
          <ToolbarButton label="Bold">
            <Bold className="h-4 w-4" strokeWidth={2.1} />
          </ToolbarButton>
          <ToolbarButton label="Italic">
            <Italic className="h-4 w-4" strokeWidth={2.1} />
          </ToolbarButton>
          <ToolbarButton label="Bulleted list">
            <List className="h-4 w-4" strokeWidth={1.8} />
          </ToolbarButton>
          <ToolbarButton label="Numbered list">
            <ListOrdered className="h-4 w-4" strokeWidth={1.8} />
          </ToolbarButton>
        </div>
        <div className="ml-auto hidden items-center gap-1 md:flex">
          <ToolbarButton label="Print">
            <Printer className="h-4 w-4" strokeWidth={1.8} />
          </ToolbarButton>
          <ToolbarButton label="Share">
            <Share2 className="h-4 w-4" strokeWidth={1.8} />
          </ToolbarButton>
          <CreateMenu
            canUseAi={canUseAi}
            creating={creating}
            onExportPdf={exportPdf}
            onExportMarkdown={exportMarkdown}
            onCopyMarkdown={copyMarkdown}
            onAiAction={runAiAction}
          />
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close canvas"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-accent hover:text-foreground"
        >
          <X className="h-4 w-4" strokeWidth={1.8} />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8">
        <DraftEditor
          value={value}
          onChange={onChange}
          canUseAi={canUseAi}
          ariaLabel="Collaborative canvas document"
          placeholder="Paste or draft here..."
          textareaClassName="min-h-[430px] resize-none border-0 bg-transparent p-0 text-[16px] leading-7 text-foreground shadow-none outline-none placeholder:text-muted-foreground focus:border-transparent"
          openAiOnSelection
        />
      </div>

      <div className="absolute right-4 top-1/2 hidden -translate-y-1/2 flex-col overflow-hidden rounded-full border border-border bg-card py-2 shadow-md md:flex">
        <SideToolButton label="Fit document" onClick={focusDocument}>
          <TextCursorInput className="h-4 w-4" strokeWidth={1.8} />
        </SideToolButton>
        <SideToolButton label="Canvas settings" disabled title="Canvas settings are not wired yet.">
          <SlidersHorizontal className="h-4 w-4" strokeWidth={1.8} />
        </SideToolButton>
        <SideToolButton label="Create from selection" disabled title="Use Ask Gemini after selecting text.">
          <LayoutTemplate className="h-4 w-4" strokeWidth={1.8} />
        </SideToolButton>
      </div>
    </section>
  );
}

function CreateMenu({
  canUseAi,
  creating,
  onExportPdf,
  onExportMarkdown,
  onCopyMarkdown,
  onAiAction,
}: {
  canUseAi: boolean;
  creating: CanvasAiAction | null;
  onExportPdf: () => void;
  onExportMarkdown: () => void;
  onCopyMarkdown: () => void;
  onAiAction: (action: CanvasAiAction) => void;
}) {
  const [open, setOpen] = useState(false);
  const aiDisabled = !canUseAi || creating !== null;

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="ml-1 inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-3 text-xs font-semibold text-primary-foreground transition hover:bg-primary/90"
        >
          Create
          {creating ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.8} />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.8} />
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-56 border-border bg-card p-1.5 text-foreground shadow-2xl"
      >
        <DropdownMenuItem className="gap-2 focus:bg-accent focus:text-foreground" onSelect={onExportPdf}>
          <FileDown className="h-4 w-4 text-muted-foreground" strokeWidth={1.8} />
          Export as PDF
        </DropdownMenuItem>
        <DropdownMenuItem className="gap-2 focus:bg-accent focus:text-foreground" onSelect={onExportMarkdown}>
          <FileText className="h-4 w-4 text-muted-foreground" strokeWidth={1.8} />
          Export as Markdown
        </DropdownMenuItem>
        <DropdownMenuItem className="gap-2 focus:bg-accent focus:text-foreground" onSelect={onCopyMarkdown}>
          <Copy className="h-4 w-4 text-muted-foreground" strokeWidth={1.8} />
          Copy markdown
        </DropdownMenuItem>
        <DropdownMenuSeparator className="bg-muted" />
        <DropdownMenuItem
          disabled={aiDisabled}
          className="gap-2 focus:bg-accent focus:text-foreground"
          onSelect={() => onAiAction('polish')}
        >
          <Sparkles className="h-4 w-4 text-muted-foreground" strokeWidth={1.8} />
          Polish document
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={aiDisabled}
          className="gap-2 focus:bg-accent focus:text-foreground"
          onSelect={() => onAiAction('outline')}
        >
          <ListOrdered className="h-4 w-4 text-muted-foreground" strokeWidth={1.8} />
          Make outline
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={aiDisabled}
          className="gap-2 focus:bg-accent focus:text-foreground"
          onSelect={() => onAiAction('draft')}
        >
          <WandSparkles className="h-4 w-4 text-muted-foreground" strokeWidth={1.8} />
          Draft next version
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ToolbarButton({ label, children }: { label: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="inline-flex h-8 min-w-8 items-center justify-center rounded-md px-1.5 text-muted-foreground transition hover:bg-accent hover:text-foreground"
    >
      {children}
    </button>
  );
}

function SideToolButton({
  label,
  children,
  onClick,
  disabled,
  title,
}: {
  label: string;
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={title ?? label}
      onClick={onClick}
      disabled={disabled}
      className="inline-flex h-11 w-11 items-center justify-center text-foreground transition hover:bg-accent hover:text-foreground disabled:cursor-not-allowed disabled:opacity-45"
    >
      {children}
    </button>
  );
}
