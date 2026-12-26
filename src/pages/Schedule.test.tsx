import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { format } from 'date-fns';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Booking from './Booking';

const state = vi.hoisted(() => ({ classroomLoading: false, items: [] as unknown[], mounts: 0, prefetch: vi.fn() }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'student' } }) }));
vi.mock('@/hooks/useUserPermissions', () => ({ useUserPermissions: () => ({ is_admin: false, loading: false }) }));
vi.mock('@/hooks/useClassroomItems', () => ({ useClassroomItems: () => ({ data: state.items, isLoading: state.classroomLoading, isError: false }) }));
vi.mock('@/hooks/useBookingScheduleItems', () => ({ useBookingScheduleItems: () => ({ data: [], isLoading: false, isError: false }) }));
vi.mock('@/hooks/useStudentBooking', () => ({ prefetchBooking: state.prefetch }));
vi.mock('@/components/booking/BookingView', () => ({ default: () => <p>Booking calendar</p> }));
vi.mock('@/hooks/useStudentTodo', async () => {
  const React = await import('react');
  return { useStudentTodo: () => {
    React.useEffect(() => { state.mounts += 1; }, []);
    return { items: [], loading: false, error: null, addTask: vi.fn(), refresh: vi.fn(), toggleComplete: vi.fn(), moveToDay: vi.fn(), deleteTask: vi.fn() };
  } };
});

const Where = () => <output data-testid="where">{useLocation().pathname}</output>;
const tree = () => (
  <QueryClientProvider client={new QueryClient()}>
    <MemoryRouter initialEntries={['/schedule']}>
      <Routes>
        <Route path="/schedule" element={<Booking tab="schedule" />} />
        <Route path="/booking" element={<Booking />} />
      </Routes>
      <Where />
    </MemoryRouter>
  </QueryClientProvider>
);

describe('Schedule', () => {
  beforeEach(() => { state.classroomLoading = false; state.items = []; state.mounts = 0; state.prefetch.mockClear(); });

  it('draws the calendar while entries are still loading, and does not call the day empty yet', () => {
    state.classroomLoading = true;
    render(tree());
    const month = screen.getByRole('group', { name: format(new Date(), 'MMMM yyyy') });
    expect(month).toHaveAttribute('aria-busy', 'true');
    expect(within(month).getAllByRole('button').length).toBeGreaterThanOrEqual(28);
    expect(screen.queryByText('Nothing scheduled.')).toBeNull();
    expect(within(month).queryByRole('button', { name: /nothing scheduled/ })).toBeNull();
  });

  it('has a single date tab stop and supports moving across week boundaries', () => {
    render(tree());
    const month = screen.getByRole('group', { name: format(new Date(), 'MMMM yyyy') });
    const today = month.querySelector('[aria-current=date]')!;
    expect(month.querySelectorAll('button[tabindex="0"]')).toHaveLength(1);
    fireEvent.keyDown(today, { key: 'ArrowRight' });
    const next = new Date();
    next.setDate(next.getDate() + 1);
    expect(month.querySelector('[aria-pressed=true]')).toHaveAccessibleName(format(next, 'EEEE, MMMM d, yyyy') + ', nothing scheduled');
    fireEvent.click(screen.getByRole('button', { name: 'week' }));
    const week = screen.getByRole('group', { name: 'Choose a day this week' });
    expect(week.querySelector('[aria-pressed=true]')).toHaveAccessibleName(format(next, 'EEEE, MMMM d, yyyy') + ', nothing scheduled');
  });

  it('offers a booking when the chosen day is really empty', () => {
    render(tree());
    expect(screen.getByText('Nothing scheduled.')).toBeInTheDocument();
  });

  it('keeps one mounted page when switching tabs, so nothing loads twice', () => {
    render(tree());
    const book = screen.getByRole('tab', { name: 'Book a session' });
    fireEvent.pointerEnter(book);
    expect(state.prefetch).toHaveBeenCalledWith(expect.anything(), 'student');
    fireEvent.click(book);
    expect(screen.getByTestId('where')).toHaveTextContent('/booking');
    expect(screen.getByText('Booking calendar')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Schedule' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/schedule');
    expect(state.mounts).toBe(1);
  });

  it('switches between today, week and month from one control', () => {
    render(tree());
    const views = screen.getByRole('group', { name: 'Schedule view' });
    act(() => { fireEvent.click(within(views).getByRole('button', { name: 'week' })); });
    expect(screen.getByRole('button', { name: 'Next week' })).toBeInTheDocument();
    fireEvent.click(within(views).getByRole('button', { name: 'today' }));
    expect(screen.getByText('Nothing is scheduled today.')).toBeInTheDocument();
  });
});
