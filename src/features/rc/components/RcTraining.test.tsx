import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { RcTrainingState } from '../hooks/useRcTraining';
import { RcLearningStatus, RcSavedNotes } from './RcTraining';

const state = (over: object) => ({ enabled: true, error: null, pending: null, saving: false, retry: vi.fn(), reload: vi.fn(), latest: () => undefined, ...over }) as unknown as RcTrainingState;

describe('notes a student wrote while working', () => {
  it('puts nothing on the page when there is nothing to act on', () => {
    const { container } = render(<><RcLearningStatus training={state({})} /><RcSavedNotes training={state({})} /></>);
    expect(container).toBeEmptyDOMElement();
  });
  it('asks the student to save a note that never reached their account', () => {
    const retry = vi.fn();
    render(<RcLearningStatus training={state({ pending: { id: 'note' }, retry })} />);
    expect(screen.getByRole('alert')).toHaveTextContent('not saved yet');
    fireEvent.click(screen.getByRole('button', { name: 'Save note' })); expect(retry).toHaveBeenCalledOnce();
  });
  it('offers another try when saved notes do not load', () => {
    const reload = vi.fn();
    render(<RcLearningStatus training={state({ error: 'Your notes from this drill did not load.', reload })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' })); expect(reload).toHaveBeenCalledOnce();
  });
  it('shows every kind of saved note about the question', () => {
    const evidence = JSON.stringify({ target: 'passage', sourceAlgorithm: 'sha256', sourceFingerprint: 'a'.repeat(64), start: 9, end: 17, quote: 'evidence', note: 'Supports the claim.' });
    const saved: Record<string, string> = { prediction: 'It resolves the conflict.', confidence: 'low', reflection: 'Check the scope.', 'evidence-note': evidence };
    render(<RcSavedNotes training={state({ latest: (kind: string) => saved[kind] ? { value: saved[kind] } : undefined })} />);
    const notes = screen.getByLabelText('Your notes on this question');
    for (const text of ['It resolves the conflict.', 'Supports the claim.', 'Low', 'Check the scope.']) expect(notes).toHaveTextContent(text);
  });
});
