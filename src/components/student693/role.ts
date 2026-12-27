type RoleSnapshot = { loading: boolean; resolved?: boolean; resolvedFor?: string | null; isError?: boolean }

/** These permissions belong to this account, even if the latest refresh of them failed. */
export function roleKnown(role: RoleSnapshot, actor?: string) {
  return !!actor && !role.loading && role.resolved !== false &&
    (role.resolvedFor === undefined || role.resolvedFor === actor)
}

/** The same, and the latest read of them worked. */
export function roleReady(role: RoleSnapshot, actor?: string) {
  return roleKnown(role, actor) && !role.isError
}
