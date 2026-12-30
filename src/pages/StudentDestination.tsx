import { useEffect, useRef } from "react";
import { useReviewViewMemory } from '@/contexts/ReviewViewMemoryContext';
import { safeReviewHubReturn } from '@/lib/reviewHubReturn';
import { Link, Navigate, Outlet, useLocation } from "react-router-dom";
import { Lock } from "lucide-react";
import { useUserPermissions, type PermissionFlag } from "@/hooks/useUserPermissions";
import {
  DESTINATIONS,
  EXAM_TABS,
  destinationLandingPath,
  practiceExamLandingPath,
  isTabActive,
  tabAccess,
  type Destination,
  type DestinationTab,
} from "@/lib/destinationAccess";
import { preserveRedirectLocation } from "@/lib/preserveRedirectLocation";
import { DestinationHeadingContext } from "@/contexts/DestinationHeadingContext";
import { useReadingCenterAccess } from '@/hooks/useReadingCenterAccess';
import { useClassroomMotion } from '@/hooks/useClassroomMotion';
import { parseProgressWindow } from '@/hooks/useProgressWindow';
import { MyWorkTabCount } from '@/components/my-work/MyWorkTabCount';
import { AssignedCourseTab } from '@/components/my-work/AssignedCourseTab';

function useDestinationPermissions(destination: Destination) {
  const permissions = useUserPermissions();
  const readingCenter = useReadingCenterAccess(destination === 'my-work' && !permissions.is_admin);
  return { ...permissions,
    readingCenterAssigned: destination === 'my-work' && !permissions.is_admin && readingCenter.allowed,
    readingCenterChecking: destination === 'my-work' && !permissions.is_admin && readingCenter.isPending,
  };
}

/** Two lists behind To review and one behind History. Each is offered beside the page it belongs to, and on the lists themselves. */
const REVIEW_LISTS = [
  { label: 'Wrong-answer journal', path: '/review/wrong', from: '/review/to-review', flags: ['has_journal_access'] },
  { label: 'Flagged', path: '/review/flagged', from: '/review/to-review', flags: ['has_flagged_access'] },
  { label: 'Imported work', path: '/review/imported', from: '/review/history', flags: ['has_analytics_access', 'has_drill_access'] },
];

/** Explicit view navigation starts at the view; exact detail returns retain selection. */
function reviewTabTarget(target: string): string {
  const url = new URL(target, 'https://review.invalid');
  if (url.pathname === '/review/to-review') url.searchParams.delete('selected');
  return `${url.pathname}${url.search}${url.hash}`;
}

export function StudentDestination({ destination }: { destination: Destination }) {
  const { pathname, search, hash } = useLocation();
  const remembered = useReviewViewMemory();
  useEffect(() => {
    if (destination === 'review') remembered.remember(`${pathname}${search}${hash}`);
  }, [destination, pathname, search, hash, remembered]);
  const headingRef = useRef<HTMLElement>(null);
  // Progress tabs carry only a valid window; no other URL state follows a tab link.
  const progressWindow = destination === "progress" ? parseProgressWindow(new URLSearchParams(search).get("window")) : null;
  const currentHubOrigin = destination === 'review' ? safeReviewHubReturn(`${pathname}${search}${hash}`) : null;
  const tabTarget = (path: string) => destination === 'review'
    ? reviewTabTarget(path === pathname && currentHubOrigin ? currentHubOrigin : remembered.target(path))
    : progressWindow ? `${path}?window=${progressWindow}` : path;
  useClassroomMotion(headingRef, `destination:${destination}`);
  const permissions = useDestinationPermissions(destination);
  const config = DESTINATIONS[destination];
  const page = config.tabs.find((tab) => tab.lead && isTabActive(tab, pathname));
  const listsPage = REVIEW_LISTS.find((list) => list.path === pathname)?.from ?? pathname;
  const utilities = destination === 'review' ? REVIEW_LISTS.filter((list) => list.from === listsPage) : [];
  const showExamTabs = destination === "practice" && pathname.startsWith("/practice/exams");
  const visibleTabs = showExamTabs ? EXAM_TABS : config.tabs;
  const hasPlanLock = visibleTabs.some((tab) => !tab.needsCourse && tabAccess(tab, permissions) === "locked");
  const noteId = `${destination}-locked-note`;

  const renderTabs = (tabs: DestinationTab[], row: "primary" | "exams") => tabs.map((tab) => {
    const access = tabAccess(tab, permissions);
    const active = isTabActive(tab, pathname, row);
    // A student without a course has no use for this tab, locked or open.
    if (tab.needsCourse && access !== "open" && !active) return null;
    if (access === "open") {
      const link = (
        <Link
          key={tab.path}
          to={row === "primary" && tab.path === "/practice/exams" ? practiceExamLandingPath(permissions) : tabTarget(tab.path)}
          className={active ? "student-destination-tab student-destination-tab-active" : "student-destination-tab"}
          aria-current={active ? "page" : undefined}
        >
          {tab.label}
          {destination === 'my-work' && row === 'primary' ? <MyWorkTabCount path={tab.path} readingCenterAssigned={Boolean(permissions.readingCenterAssigned)} /> : null}
        </Link>
      );
      return tab.needsCourse && !active ? <AssignedCourseTab key={tab.path}>{link}</AssignedCourseTab> : link;
    }
    const reason = access === "checking"
      ? "Checking access"
      : `${tab.label} is locked for your account`;
    return (
      <span
        key={tab.path}
        className={`student-destination-tab student-destination-tab-locked${active ? " student-destination-tab-active" : ""}`}
        aria-disabled="true"
        aria-current={active ? "page" : undefined}
        aria-describedby={access === "locked" && !tab.needsCourse ? noteId : undefined}
        title={reason}
      >
        {tab.label}
        {access === "locked" ? <><Lock size={13} aria-hidden="true" /><span className="sr-only"> (locked)</span></> : null}
      </span>
    );
  });

  return (
    <div className={destination === 'review' ? "student-destination review-hub-page" : "student-destination"}>
      {!showExamTabs && <header ref={headingRef} data-motion-enter data-motion-group className="student-destination-heading classroom-motion-local">
        <div>
          <h1 data-motion-item>{page?.label ?? config.title}</h1>
          <p data-motion-item>{destination === "practice" ? "Build a drill or continue your assigned work." : page?.lead ?? config.introduction}</p>
        </div>
      </header>}
      {destination !== "practice" && <nav data-motion-skip className={destination === 'my-work' ? "student-destination-tabs student-destination-tabs-segmented" : "student-destination-tabs"} aria-label={`${config.title} sections`} aria-busy={permissions.loading || (permissions.readingCenterChecking && !permissions.has_classroom_access)}>
        {renderTabs(config.tabs, "primary")}
      </nav>}
      {utilities.length ? <nav className="review-hub-utilities" aria-label="Review tools">
        {utilities.map((utility) => {
          const access = tabAccess(utility as DestinationTab, permissions);
          return access === 'open' ? <Link key={utility.path} to={tabTarget(utility.path)} aria-current={pathname === utility.path ? 'page' : undefined}>{utility.label}</Link>
            : <span key={utility.path} aria-disabled="true" title={access === 'checking' ? 'Checking access' : `${utility.label} is locked for your account`}>{utility.label} <span className="sr-only">{access === 'checking' ? '(checking access)' : '(locked)'}</span>{access === 'locked' ? <Lock size={12} aria-hidden="true" /> : null}</span>;
        })}
      </nav> : null}
      {hasPlanLock ? (
        <p id={noteId} className="student-destination-locked-note">
          <Lock size={13} aria-hidden="true" />
          Sections with a lock aren't available to your account.
          {permissions.has_chat_access || permissions.is_admin ? " If that looks wrong, message Joshua." : null}
        </p>
      ) : null}
      <div data-motion-policy={destination === 'my-work' ? 'list-only' : undefined} data-motion-enter={destination === 'my-work' || pathname === "/practice/drills" || (destination === "progress" && pathname.endsWith("/overview")) ? undefined : ""} className="student-destination-content">
        <DestinationHeadingContext.Provider value>
          <Outlet />
        </DestinationHeadingContext.Provider>
      </div>
    </div>
  );
}

/**
 * The index route of a destination. Waits for permissions (the parent route
 * already holds until they resolve), then opens the first tab this account can
 * use, carrying any query and hash from the incoming link.
 */
export function DestinationIndex({ destination }: { destination: Destination }) {
  const { search, hash } = useLocation();
  const permissions = useDestinationPermissions(destination);
  if (permissions.loading || (permissions.readingCenterChecking && !permissions.has_classroom_access)) return null;
  return <Navigate to={preserveRedirectLocation(destinationLandingPath(destination, permissions), search, hash)} replace />;
}

export function DestinationLinks({
  heading,
  description,
  links,
}: {
  heading: string;
  description: string;
  links: { label: string; description: string; path: string; flag?: PermissionFlag }[];
}) {
  const permissions = useUserPermissions();
  return (
    <section className="student-destination-links">
      <h2>{heading}</h2>
      <p>{description}</p>
      <div className="student-destination-link-grid">
        {links.map((link) => {
          const available = !link.flag || (!permissions.loading && (permissions.is_admin || permissions[link.flag]));
          const content = <><strong>{link.label}</strong><span>{link.description}</span><span aria-hidden="true">{available ? "Open ↗" : "Locked"}</span></>;
          return available
            ? <Link to={link.path} key={link.path} className="student-destination-link-card">{content}</Link>
            : <div key={link.path} className="student-destination-link-card student-destination-link-locked" aria-disabled="true">{content}</div>;
        })}
      </div>
    </section>
  );
}
