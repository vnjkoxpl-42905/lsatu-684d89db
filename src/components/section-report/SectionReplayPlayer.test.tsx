import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SectionReplayEntry } from './SectionReplayPlayer';

const questions = [{ qid: 'q1', qnum: 1 }, { qid: 'q2', qnum: 2 }, { qid: 'q3', qnum: 3 }];
const fixtureText = {
  q1: { questionStem: 'First prompt', answerChoices: { A: 'One choice', B: 'Another choice' } },
  q2: { questionStem: 'Second prompt', answerChoices: { A: 'A different choice' } },
};
const eventsJson = [
  { t: 0, k: 'visit', q: 'q1' },
  { t: 1000, k: 'flag', q: 'q1' },
  { t: 1000, k: 'cross', q: 'q1', v: 'A' },
  { t: 1000, k: 'pick', q: 'q1', v: 'B' },
  { t: 4000, k: 'visit', q: 'q2' },
  { t: 8000, k: 'pick', q: 'q2', v: 'A' },
];

function openReplay() {
  render(<SectionReplayEntry eventsJson={eventsJson} questions={questions} fixtureText={fixtureText} />);
  const trigger = screen.getByRole('button', { name: 'Replay' });
  trigger.focus();
  fireEvent.click(trigger);
  return { dialog: screen.getByRole('dialog', { name: 'Section replay' }), trigger };
}

afterEach(() => vi.useRealTimers());

describe('SectionReplayPlayer', () => {
  it('scrubs with a keyboard or pointer, jumps between visits and resets on reopening', async () => {
    const { dialog, trigger } = openReplay();
    const ui = within(dialog);
    const timeline = ui.getByRole('slider', { name: 'Replay timeline' });

    expect(ui.getByText('First prompt')).toBeInTheDocument();
    expect(ui.queryByText('Selected')).not.toBeInTheDocument();
    expect(ui.getByRole('button', { name: 'Previous question change' })).toBeDisabled();
    fireEvent.keyDown(timeline, { key: 'ArrowRight' });
    expect(timeline).toHaveValue('1000');
    expect(ui.getByText('Selected')).toBeInTheDocument();
    expect(ui.getByText('Crossed out')).toBeInTheDocument();
    expect(ui.getByText('Flagged')).toBeInTheDocument();
    expect(ui.queryByText('The recording ends before the section finishes.')).not.toBeInTheDocument();

    fireEvent.click(ui.getByRole('button', { name: 'Next question change' }));
    expect(timeline).toHaveValue('4000');
    expect(ui.getByText('Second prompt')).toBeInTheDocument();
    expect(ui.getByRole('button', { name: 'Next question change' })).toBeDisabled();
    const bars = within(ui.getByRole('region', { name: 'Time on the section clock' })).getAllByRole('listitem');
    expect(bars[0]).toHaveTextContent('0:04');
    expect(bars[1]).toHaveAttribute('aria-current', 'true');
    expect(bars[2]).toHaveTextContent('0:00');

    fireEvent.change(timeline, { target: { value: '8000' } });
    expect(ui.getByRole('button', { name: 'Play again' })).toBeEnabled();
    expect(ui.queryByText(/correct/i)).not.toBeInTheDocument();
    fireEvent.click(ui.getByRole('button', { name: 'Previous question change' }));
    expect(timeline).toHaveValue('4000');

    fireEvent.keyDown(timeline, { key: 'Escape' });
    expect(ui.queryByRole('slider')).not.toBeInTheDocument();
    await waitFor(() => expect(trigger).toHaveFocus());
    fireEvent.click(trigger);
    expect(screen.getByRole('slider')).toHaveValue('0');
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
  });

  it('plays at the chosen speed, pauses and stops at the recorded end', () => {
    const { dialog } = openReplay();
    const ui = within(dialog);
    vi.useFakeTimers({ toFake: ['performance', 'setInterval', 'clearInterval'] });
    const timeline = ui.getByRole('slider');
    const speed = ui.getByRole('combobox', { name: 'Speed' });
    expect(within(speed).getAllByRole('option').map((option) => option.textContent)).toEqual(['1x', '2x', '4x', '8x']);

    fireEvent.change(speed, { target: { value: '4' } });
    fireEvent.click(ui.getByRole('button', { name: 'Play' }));
    act(() => vi.advanceTimersByTime(500));
    expect(timeline).toHaveValue('2000');
    fireEvent.click(ui.getByRole('button', { name: 'Pause' }));
    act(() => vi.advanceTimersByTime(500));
    expect(timeline).toHaveValue('2000');

    fireEvent.click(ui.getByRole('button', { name: 'Play' }));
    act(() => vi.advanceTimersByTime(2000));
    expect(timeline).toHaveValue('8000');
    expect(ui.getByRole('button', { name: 'Play again' })).toBeEnabled();
    fireEvent.click(ui.getByRole('button', { name: 'Play again' }));
    expect(timeline).toHaveValue('0');
    fireEvent.click(ui.getByRole('button', { name: 'Close' }));
  });

  it('says the recording ends early only when the log was truncated', () => {
    render(<SectionReplayEntry eventsJson={[...eventsJson, { t: 9000, k: 'truncated' }]} questions={questions}
      fixtureText={fixtureText} />);
    fireEvent.click(screen.getByRole('button', { name: 'Replay' }));
    expect(screen.getByText('The recording ends before the section finishes.')).toBeInTheDocument();
  });

  it('renders nothing for an unrecorded section', () => {
    const { container } = render(<SectionReplayEntry eventsJson={null} questions={questions} />);
    expect(container).toBeEmptyDOMElement();
  });
});
