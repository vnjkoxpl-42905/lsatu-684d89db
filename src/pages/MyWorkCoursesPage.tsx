import { Link, Navigate, useLocation } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useUserPermissions } from '@/hooks/useUserPermissions';
import { routeWithReturnTo, useAssignedTodoFeed } from '@/hooks/useAssignedTodoFeed';
import { groupAssignedCourses, type AssignedCourse } from '@/components/my-work/assignedCourses';
import { WORK_ACTION_LABEL, workDateLabel, workDisplayState, workProgressLine } from '@/components/my-work/assignedWorkOrganization';
import './myWorkOrganization.css';
import './myWorkCourses.css';

function CourseCard({ course: { id, row } }: { course: AssignedCourse }) {
  const { pathname } = useLocation();
  const state = workDisplayState(row);
  const due = state === 'completed' ? '' : workDateLabel(row.dueAt ?? undefined);
  return (
    <li data-motion-item data-motion-id={`course:${id}`}>
      <Link to={routeWithReturnTo(row.route, pathname)} className="my-course-card">
        <strong>{row.title}</strong>
        {row.subtitle ? <span className="my-course-about">{row.subtitle}</span> : null}
        <span className="my-course-foot">
          <span className="my-course-state">
            <span className="my-work-progress-line">{workProgressLine(row)}</span>
            {due ? <span>Due <time dateTime={row.dueAt!}>{due}</time></span> : null}
          </span>
          <span className="my-work-row-action"><span className={`my-work-row-button my-work-row-button-${state}`}>{WORK_ACTION_LABEL[state]}</span><ArrowRight size={18} aria-hidden="true" /></span>
        </span>
      </Link>
    </li>
  );
}

/** Every course assigned to the student, finished ones included. */
export default function MyWorkCoursesPage() {
  const permissions = useUserPermissions();
  const { rows, loading, failed, retry } = useAssignedTodoFeed();
  // This is the student's list. The teacher's whole catalogue is on the teaching side.
  if (permissions.is_admin) return <Navigate to="/teacher/library/bootcamps" replace />;
  if (loading) return <p className="student-destination-message" role="status">Loading your courses…</p>;

  const courses = groupAssignedCourses(rows);
  const open = courses.filter(({ row }) => row.status !== 'completed');
  const finished = courses.filter(({ row }) => row.status === 'completed');
  return (
    <section className="my-work-organized my-work-courses" aria-label="Your courses">
      {failed ? (
        <div className="student-destination-message" role="alert">
          <p>{courses.length ? 'Some courses could not refresh. Your saved work is still shown.' : 'We could not load your courses.'}</p>
          <button type="button" className="classroom-button" onClick={retry}>Try again</button>
        </div>
      ) : null}
      {courses.length ? (
        <div className="my-work-list-heading"><h2>Your courses</h2><span className="student-work-count">{courses.length} {courses.length === 1 ? 'course' : 'courses'}</span></div>
      ) : failed ? null : (
        <p className="student-destination-message">No courses are assigned to you right now. <Link to="/my-work/to-do">See your assigned work</Link></p>
      )}
      {open.length ? <ul className="my-course-grid" data-motion-list>{open.map((course) => <CourseCard key={course.id} course={course} />)}</ul> : null}
      {finished.length ? (
        <section className="my-course-finished" aria-labelledby="finished-courses">
          <h3 id="finished-courses">Finished</h3>
          <ul className="my-course-grid" data-motion-list>{finished.map((course) => <CourseCard key={course.id} course={course} />)}</ul>
        </section>
      ) : null}
    </section>
  );
}
