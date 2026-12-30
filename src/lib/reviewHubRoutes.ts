/** Shared route/gate metadata consumed by App and its route regression harness. */
export const REVIEW_HUB_ROUTES = {
  root: { path: '/review', allowSignedIn: true },
  queue: { path: 'to-review', allowSignedIn: true },
  analyticsFlag: 'has_analytics_access',
  history: { path: 'history' },
  strengths: { path: 'strengths' },
  analytics: { path: 'analytics' },
  imported: { path: 'imported', flags: ['has_analytics_access', 'has_drill_access'] },
  journal: { path: 'wrong', flag: 'has_journal_access' },
  flagged: { path: 'flagged', flag: 'has_flagged_access' },
} as const;

export const REVIEW_HUB_ALIASES = [
  // Progress and Strengths & weaknesses answered the same question, so they are one page. Every old address still opens it.
  { path: '/review/progress', to: '/review/strengths' },
  { path: '/progress', to: '/review/strengths' },
  { path: '/progress/overview', to: '/review/strengths' },
  { path: '/progress/topics', to: '/review/strengths' },
  { path: '/progress/history', to: '/review/history' },
  { path: '/analytics', to: '/review/analytics' },
] as const;

export const REVIEW_HISTORY_ALIAS = '/history';
