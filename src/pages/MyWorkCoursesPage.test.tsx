import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const feed = vi.hoisted(() => ({ rows: [] as unknown[], loading: false, failed: false, retry: vi.fn() }));
const permissions = vi.hoisted(() => ({ is_admin: false }));
vi.mock('@/hooks/useUserPermissions', () => ({ useUserPermissions: () => permissions }));
vi.mock('@/hooks/useAssignedTodoFeed', async (original) => ({ ...await original<typeof import('@/hooks/useAssignedTodoFeed')>(), useAssignedTodoFeed: () => feed }));
import MyWorkCoursesPage from './MyWorkCoursesPage';

const row = (key: string, changes = {}) => ({
  key, refId: key, kind: 'bootcamp', sourceTable: 'bootcamps', title: key, subtitle: `About ${key}`, status: 'assigned',
  createdAt: '2026-11-01T00:00:00Z', dueAt: null, route: '/bootcamp/intro-to-lr', ...changes,
});
const open = () => render(<MemoryRouter initialEntries={['/my-work/courses']}><Routes>
  <Route path="/my-work/courses" element={<MyWorkCoursesPage />} />
  <Route path="/teacher/library/bootcamps" element={<p>Teaching catalogue</p>} />
</Routes></MemoryRouter>);
beforeEach(() => { Object.assign(feed, { rows: [], loading: false, failed: false }); feed.retry.mockClear(); permissions.is_admin = false; });
afterEach(cleanup);

it('shows each course once, with where the student is and what to press', () => {
  feed.rows = [
    row('Intro to LR', { dueAt: '2026-12-31T12:00:00Z' }),
    row('Causation Station', { route: '/bootcamp/causation-station', status: 'in_progress' }),
    row('Abstract', { route: '/topics/abstract', status: 'completed', dueAt: '2026-11-20T12:00:00Z' }),
    row('A guided drill', { kind: 'guided', route: '/guided/one' }),
  ];
  open();
  expect(screen.getByText('3 courses')).toBeInTheDocument();
  expect(screen.queryByText('A guided drill')).toBeNull();
  const card = (name: string) => screen.getByRole('link', { name: new RegExp(`^${name}`) });
  expect(card('Intro to LR')).toHaveTextContent(/Not started.*Due Dec 31, 2026.*Start/);
  expect(card('Intro to LR')).toHaveAttribute('href', '/bootcamp/intro-to-lr');
  expect(card('Causation Station')).toHaveTextContent(/Started, not finished.*Continue/);
  const finished = within(screen.getByRole('region', { name: 'Finished' }));
  expect(finished.getByRole('link', { name: /^Abstract/ })).toHaveTextContent(/Finished.*Review/);
  // A due date on finished work reads as something still owed.
  expect(finished.queryByText(/Due/)).toBeNull();
});
it('points to assigned work when there is no course', () => {
  open();
  expect(screen.getByText(/No courses are assigned to you right now/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'See your assigned work' })).toHaveAttribute('href', '/my-work/to-do');
});
it('never calls a failed read an empty list, and offers another try', () => {
  feed.failed = true;
  open();
  expect(screen.getByRole('alert')).toHaveTextContent('We could not load your courses.');
  expect(screen.queryByText(/No courses are assigned/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(feed.retry).toHaveBeenCalledOnce();
});
it('keeps the courses it has when a refresh fails', () => {
  Object.assign(feed, { failed: true, rows: [row('Intro to LR')] });
  open();
  expect(screen.getByRole('alert')).toHaveTextContent('Your saved work is still shown.');
  expect(screen.getByRole('link', { name: /^Intro to LR/ })).toBeInTheDocument();
});
it('says it is loading rather than empty', () => {
  feed.loading = true;
  open();
  expect(screen.getByRole('status')).toHaveTextContent('Loading your courses');
});
it('takes Joshua to the teaching catalogue', () => {
  permissions.is_admin = true;
  open();
  expect(screen.getByText('Teaching catalogue')).toBeInTheDocument();
});
