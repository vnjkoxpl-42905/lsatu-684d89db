import type { UserPermissions } from "@/hooks/useUserPermissions";

export type OldLibraryPage = "library" | "courses" | "activities" | "lessons";
type Access = Pick<UserPermissions, "is_admin" | "has_analytics_access">;

/**
 * Library closed on 2026-12-29. Its addresses are in old notifications, emails
 * and bookmarks, so each one still opens the page that holds the same thing.
 * For Joshua that is the teaching side, where the whole catalogue is.
 */
export function closedLibraryTarget(page: OldLibraryPage, access: Access): string {
  if (page === "activities") return access.is_admin ? "/teacher/library/activities" : "/my-work/to-do?kind=Activity";
  if (page === "lessons" && (access.is_admin || access.has_analytics_access)) return "/review/strengths";
  if (page === "lessons") return "/my-work";
  return access.is_admin ? "/teacher/library/bootcamps" : "/my-work/courses";
}
