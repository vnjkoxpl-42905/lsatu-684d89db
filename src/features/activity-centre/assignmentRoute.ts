/** General Conditionals, titled "Conditional Rephrase" on a student's list. */
export const GENERAL_CONDITIONALS_ID = "7946f46b-e7f8-4c60-b405-4ece9c409deb";

/**
 * Where an assigned Activity opens. Conditional Rephrase opens on the practice
 * page, which also holds Linking, Missing Link and Must Be True. Every other
 * Activity opens on its own first page.
 */
export function assignedActivityRoute(assignment: { id: string; activity_id?: string | null }): string {
  const id = encodeURIComponent(assignment.id);
  return assignment.activity_id === GENERAL_CONDITIONALS_ID
    ? `/activities/conditionals?assignment=${id}`
    : `/activities/${id}`;
}
