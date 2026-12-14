import { useId, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

/**
 * One setting on one line: a label, and a closed control that says what is
 * chosen. The options stay inside the panel until it is opened.
 */
export function LrBuilderField({
  label,
  choices,
  active,
  onClear,
  panelClassName,
  children,
}: {
  label: string;
  /** Names of what is chosen. Empty reads as "Any". */
  choices: readonly string[];
  active: boolean;
  onClear: () => void;
  panelClassName?: string;
  children: ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className="lr-field">
      <span id={`${id}-label`} className="lr-field-label">{label}</span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="lr-field-control"
            data-active={active}
            aria-labelledby={`${id}-label ${id}-value`}
          >
            {/* Two names, then a count that never gets cut off with them. */}
            <span id={`${id}-value`} className="lr-field-value">
              <span>{choices.slice(0, 2).join(', ') || 'Any'}</span>
              {choices.length > 2 && <span> +{choices.length - 2}</span>}
            </span>
            <ChevronDown className="h-4 w-4 shrink-0" aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          sideOffset={6}
          collisionPadding={12}
          aria-label={label}
          className={cn('drill-observatory-launcher-panel lr-builder-panel lr-field-panel bg-popover', panelClassName)}
        >
          <div className="lr-field-options">{children}</div>
          <div className="lr-field-footer">
            <Button type="button" variant="ghost" size="sm" disabled={!active} onClick={onClear}>Clear</Button>
            <Button type="button" size="sm" onClick={() => setOpen(false)}>Done</Button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}

export function LrBuilderOption({
  id,
  label,
  checked,
  onToggle,
}: {
  id: string;
  label: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="lr-option">
      <Checkbox id={id} checked={checked} onCheckedChange={onToggle} />
      <label htmlFor={id}>{label}</label>
    </div>
  );
}
