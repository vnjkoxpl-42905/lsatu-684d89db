import { Check, ChevronDown, Sparkles, Wand2 } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

export interface ModelOption {
  id: string;
  label: string;
  short: string;
  provider: 'Auto' | 'Google — Gemini';
  hint: string;
}

export const AUTO_MODEL_ID = 'auto';

// Every AI feature on the platform runs through Lovable Cloud, on the
// cost-efficient gateway model. The gemini-proxy edge function normalises any
// legacy id to it, so this list stays a single truthful choice rather than a
// fake menu.
export const AVAILABLE_MODELS: ModelOption[] = [
  { id: AUTO_MODEL_ID, short: 'Auto', label: 'Auto', provider: 'Auto', hint: 'Flash Lite — billed to Lovable Cloud' },
  { id: 'gemini-3.1-flash-lite', short: 'Flash Lite', label: 'Flash Lite (Lovable Cloud)', provider: 'Google — Gemini', hint: 'cost-efficient Gemini · runs every AI feature here' },
];

export const DEFAULT_MODEL_ID = AUTO_MODEL_ID;

export function getModelOption(id: string | null | undefined): ModelOption {
  return AVAILABLE_MODELS.find((m) => m.id === id) ?? AVAILABLE_MODELS[0];
}

const PROVIDERS: ModelOption['provider'][] = ['Auto', 'Google — Gemini'];

export function ModelPicker({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}) {
  const active = getModelOption(value);
  const isAuto = active.id === AUTO_MODEL_ID;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          title={isAuto ? 'Auto — picks the cheapest capable model' : active.id}
          aria-label={`Model: ${active.label}`}
          className={cn(
            'inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-card px-2.5 text-[12px] font-medium text-foreground transition hover:border-foreground/40 hover:bg-accent',
            'disabled:cursor-not-allowed disabled:opacity-50',
          )}
        >
          {isAuto ? (
            <Wand2 className="h-3.5 w-3.5 text-teacher-accent" strokeWidth={1.9} />
          ) : (
            <Sparkles className="h-3.5 w-3.5 text-muted-foreground" strokeWidth={1.8} />
          )}
          <span className="max-w-[120px] truncate">{active.short}</span>
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" strokeWidth={1.8} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={6}
        className="w-72 max-h-[60vh] overflow-y-auto border-border bg-card text-foreground"
      >
        {PROVIDERS.map((provider, idx) => (
          <div key={provider}>
            {idx > 0 ? <DropdownMenuSeparator className="bg-muted" /> : null}
            <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">
              {provider}
            </DropdownMenuLabel>
            {AVAILABLE_MODELS.filter((m) => m.provider === provider).map((m) => {
              const isActive = m.id === active.id;
              return (
                <DropdownMenuItem
                  key={m.id}
                  onSelect={(e) => {
                    e.preventDefault();
                    onChange(m.id);
                  }}
                  className={cn(
                    'flex items-start gap-2 rounded-lg px-2 py-1.5 text-[13px] focus:bg-accent',
                    isActive && 'bg-muted',
                  )}
                >
                  <Check
                    className={cn('mt-0.5 h-3.5 w-3.5 shrink-0', isActive ? 'text-foreground' : 'text-transparent')}
                    strokeWidth={2}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-foreground">{m.label}</div>
                    <div className="truncate text-[11px] text-muted-foreground">{m.hint}</div>
                  </div>
                </DropdownMenuItem>
              );
            })}
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
