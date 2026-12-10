import type { CardFilter } from '../../api/ports';
import type { AdminSessionStatus, ReportView } from '../../api/types';

/** Query keys for all admin dashboard TanStack Query hooks. */
export const adminKeys = {
  all: ['admin'] as const,
  stats: ['admin', 'stats'] as const,
  users: (search: string) => ['admin', 'users', search] as const,
  usersRoot: ['admin', 'users'] as const,
  cards: (filter: CardFilter) => ['admin', 'cards', filter.skillId ?? '', filter.status ?? ''] as const,
  cardsRoot: ['admin', 'cards'] as const,
  jobs: ['admin', 'jobs'] as const,
  userSessions: (userId: string, status?: AdminSessionStatus) =>
    ['admin', 'sessions', userId, status ?? 'ALL'] as const,
  adminReport: (sessionId: string, view: ReportView) => ['admin', 'report', sessionId, view] as const,
};
