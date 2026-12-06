import { useQuery } from '@tanstack/react-query';
import { useStudentSubjectScope } from '@/hooks/useStudentSubjectScope';
import { buildAssignedRows, type AssignedFeedSources, type AssignedTodoRow } from '@/hooks/useAssignedTodoFeed';
import { loadScopedOwnedAssignmentSources } from '@/lib/studentScopedWork';
import { studentScopeQueryKey } from '@/lib/studentSubjectScope';
import { activityWorkStatus, type StudentWorkStatus } from '@/lib/studentWorkProjection';

import { assignmentEvidenceWarnings } from '@/lib/studentWorkEvidence';

type OwnedSources = Awaited<ReturnType<typeof loadScopedOwnedAssignmentSources>>;

/** Mirrors name issued assignment IDs; their own status is not progress evidence. */
export function projectScopedActivityStatuses(sources: OwnedSources): Record<string, StudentWorkStatus> {
  const { activities, activityEvidence } = sources;
  if (activities.state !== 'ready' || activityEvidence?.state !== 'ready') return {};
  const savedResponses = activityEvidence.data;
  return Object.fromEntries(activities.data.filter((row) => !row.revoked_at).map((row) => [
    row.id, activityWorkStatus(row, savedResponses.has(row.id)),
  ]));
}

/** Preserve issued assignment IDs and suppress source rows already represented by Hub mirrors. */
export function projectScopedOwnedRows(sources: OwnedSources): {
  rows: AssignedTodoRow[];
  failedSources: string[];
} {
  const { guided, activities, items, assignmentEvidence, activityEvidence } = sources;
  const failedSources = [
    guided.state === 'failed' && 'guided assignments',
    activities.state === 'failed' && 'Activity assignments',
    items.state === 'failed' && 'classroom mirrors',
    assignmentEvidence.state === 'failed' && 'saved guided progress',
    activityEvidence?.state === 'failed' && 'saved Activity responses',
    ...(assignmentEvidence.state === 'ready' ? assignmentEvidenceWarnings(assignmentEvidence.data) : []),
  ].filter((name): name is string => typeof name === 'string');

  const ownedGuided = guided.state === 'ready' ? guided.data : [];
  const allActivities = activities.state === 'ready' ? activities.data : [];
  const revokedIds = new Set(allActivities.filter((row) => row.revoked_at).map((row) => row.id));
  const ownedActivities = allActivities.filter((row) => !row.revoked_at);
  const classroomItems = (items.state === 'ready' ? items.data : []).filter((item) =>
    !((item.type === 'activity' || item.source_table === 'activity_assignments') && item.source_id && revokedIds.has(item.source_id)));
  const ownedIds = new Set([
    ...ownedGuided.map((row) => `guided_drill_assignments:${row.id}`),
    ...ownedActivities.map((row) => `activity_assignments:${row.id}`),
  ]);
  const mirroredInHub = new Set(classroomItems
    .filter((item) => item.type !== 'drill' && item.type !== 'homework' && item.source_table && item.source_id)
    .map((item) => `${item.source_table}:${item.source_id}`));

  const rows = buildAssignedRows({
    hw: [],
    ta: [],
    guided: ownedGuided as AssignedFeedSources['guided'],
    activities: ownedActivities,
    items: classroomItems.filter((item) => item.visible_to_student),
    guidedEvidence: assignmentEvidence.state === 'ready' ? assignmentEvidence.data.guided : {},
    activityEvidence: activityEvidence?.state === 'ready' ? activityEvidence.data : new Set<string>(),
    assignmentWorkEvidence: assignmentEvidence.state === 'ready' ? assignmentEvidence.data : undefined,
    assignmentEvidenceUnavailable: assignmentEvidence.state !== 'ready',
    activityEvidenceUnavailable: activityEvidence?.state !== 'ready',
  }).filter((row) => ownedIds.has(`${row.sourceTable}:${row.refId}`) && !mirroredInHub.has(`${row.sourceTable}:${row.refId}`));
  // The Classroom card is what the teacher unassigns and dates. An archived
  // card means the work was taken back, so it leaves the teacher's list too.
  const mirrorBySource = new Map(classroomItems
    .filter((item) => item.source_table && item.source_id)
    .map((item) => [`${item.source_table}:${item.source_id}`, item]));
  const visibleRows = rows
    .filter((row) => mirrorBySource.get(`${row.sourceTable}:${row.refId}`)?.status !== 'archived')
    .map((row) => ({ ...row, dueAt: row.dueAt ?? mirrorBySource.get(`${row.sourceTable}:${row.refId}`)?.due_at ?? null }));
  return { rows: visibleRows, failedSources };
}

/**
 * Loads the same assignment sources for a student or Joshua's selected-student
 * view. Cache keys include both actor and subject so changing the selection
 * cannot display the previous student's records.
 */
export function useScopedStudentWork(selectedStudentId?: string | null) {
  const resolution = useStudentSubjectScope(selectedStudentId);
  const scope = resolution.state === 'ready' ? resolution.scope : null;
  const query = useQuery({
    queryKey: scope ? studentScopeQueryKey(scope) : ['student-work-scope', 'inactive'],
    enabled: !!scope,
    staleTime: 30_000,
    queryFn: () => loadScopedOwnedAssignmentSources(scope!),
  });
  const projected = query.data ? projectScopedOwnedRows(query.data) : { rows: [], failedSources: [] };
  return {
    resolution,
    rows: scope ? projected.rows : [],
    activityStatuses: scope && query.data && !query.error ? projectScopedActivityStatuses(query.data) : {},
    revokedActivityIds: scope && query.data?.activities.state === 'ready'
      ? query.data.activities.data.filter((row) => row.revoked_at).map((row) => row.id) : [],
    failedSources: scope ? projected.failedSources : [],
    loading: resolution.state === 'loading' || (!!scope && query.isPending),
    error: query.error,
    refresh: query.refetch,
  };
}
