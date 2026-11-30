import type { CardFilter } from '../../api/ports';

/** Query keys for all admin dashboard TanStack Query hooks. */
export const adminKeys = {
  all: ['admin'] as const,
  stats: ['admin', 'stats'] as const,
  users: (search: string) => ['admin', 'users', search] as const,
  usersRoot: ['admin', 'users'] as const,
  cards: (filter: CardFilter) => ['admin', 'cards', filter.skillId ?? '', filter.status ?? ''] as const,
  cardsRoot: ['admin', 'cards'] as const,
  jobs: ['admin', 'jobs'] as const,
};
