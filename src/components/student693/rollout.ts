// Display choice only. Authorization stays in ProtectedRoute and each data hook.
// Only server-managed app_metadata can select a pilot. Never read user_metadata,
// URL parameters, a stored browser switch or a list of email addresses.
type RoleSnapshot = { loading: boolean; resolved?: boolean; resolvedFor?: string | null; isError?: boolean }

export function roleReady(role: RoleSnapshot, actor?: string) {
  return !!actor && !role.loading && !role.isError && role.resolved !== false &&
    (role.resolvedFor === undefined || role.resolvedFor === actor)
}

type Account = { id: string; app_metadata?: Record<string, unknown> }

export function studentDesignEnabled(
  user: Account | null | undefined,
  mode: unknown = import.meta.env.VITE_STUDENT_DESIGN ?? (import.meta.env.PROD ? 'all' : 'off'),
): boolean {
  if (!user?.id) return false
  return mode === 'all' || (mode === 'pilot' && user.app_metadata?.student_design === true)
}
