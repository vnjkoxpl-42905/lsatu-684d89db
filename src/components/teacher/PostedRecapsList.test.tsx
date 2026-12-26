import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import PostedRecapsList from './PostedRecapsList';

vi.mock('@/hooks/useClassroomItems', () => ({
  useStudentClassroomItems: () => ({ data: ['one', 'two'].map(id => ({
    id, student_id: id, title: 'Lesson ' + id, type: 'note', created_at: '2026-05-02T12:00:00Z',
    visible_to_student: true, description: 'Overview',
    content_html: '<p>' + 'Example '.repeat(65) + 'final paragraph</p><script>hidden code</script>',
  })) }),
}));

it('keeps the selected student separate and expands beyond the short preview', () => {
  const view = render(<PostedRecapsList studentId="one" />);
  expect(screen.queryByText('Lesson two')).toBeNull();
  expect(screen.queryByText(/final paragraph/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Lesson one/ }));
  expect(screen.getByText(/final paragraph/)).toBeInTheDocument();
  expect(screen.queryByText(/hidden code/)).toBeNull();
  view.rerender(<PostedRecapsList studentId="two" />);
  expect(screen.queryByText('Lesson one')).toBeNull();
  expect(screen.getByText('Lesson two')).toBeInTheDocument();
});
