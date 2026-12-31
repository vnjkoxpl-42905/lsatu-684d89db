/**
 * Live Session is hidden while it is being built. Only these student accounts
 * can be put in one, and nobody else's laptop asks the server about it.
 * Delete this file to open it to every student.
 */
const TESTERS = [
  "768dd186-21da-4635-9dff-a4b55f9a73ad", // tester
  ...(import.meta.env.DEV ? String(import.meta.env.VITE_LIVE_TESTERS ?? "").split(",") : []),
];

export const canGoLive = (studentId: string | null | undefined) => !!studentId && TESTERS.includes(studentId);
