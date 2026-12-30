import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { RC_LINE_HEIGHTS } from '../hooks/useRcA11y';
import { RcDisplayMenu } from './RcDisplayMenu';

const SIZES = [75, 100, 125].map((value) => ({ value, label: `${value}%` }));

function open(spacing = 0) {
  const changed = { size: vi.fn(), spacing: vi.fn(), scheme: vi.fn(), focus: vi.fn() };
  render(<RcDisplayMenu
    size={{ value: 100, options: SIZES, onChange: changed.size }}
    spacing={{ value: spacing, options: RC_LINE_HEIGHTS, onChange: changed.spacing }}
    scheme="default" onScheme={changed.scheme} paragraphFocus={false} onParagraphFocus={changed.focus}
  />);
  const group = (name: string) => within(screen.getByRole('group', { name }));
  return { changed, group };
}

it('marks the size, spacing and color in use, and reports a new choice', () => {
  const { changed, group } = open();
  expect(group('Text size').getByRole('button', { name: '100%' })).toHaveAttribute('aria-pressed', 'true');
  expect(group('Line spacing').getByRole('button', { name: 'Default' })).toHaveAttribute('aria-pressed', 'true');
  expect(group('Color scheme').getByRole('button', { name: 'Standard' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(group('Text size').getByRole('button', { name: '125%' }));
  fireEvent.click(group('Line spacing').getByRole('button', { name: 'Medium' }));
  fireEvent.click(group('Color scheme').getByRole('button', { name: 'Yellow on navy' }));
  expect(changed.size).toHaveBeenCalledWith(125);
  expect(changed.spacing).toHaveBeenCalledWith(0.8);
  expect(changed.scheme).toHaveBeenCalledWith('navy');
});

it('keeps a saved spacing that is no longer offered, and says it is the one in use', () => {
  const { changed, group } = open(0.25);
  expect(group('Line spacing').getByRole('button', { name: 'Saved setting' })).toHaveAttribute('aria-pressed', 'true');
  expect(changed.spacing).not.toHaveBeenCalled();
});

it('offers paragraph focus without changing spacing or color', () => {
  const { changed } = open();
  fireEvent.click(screen.getByRole('button', { name: /^Paragraph focus/ }));
  expect(changed.focus).toHaveBeenCalledWith(true);
  expect(changed.spacing).not.toHaveBeenCalled();
  expect(changed.scheme).not.toHaveBeenCalled();
});
