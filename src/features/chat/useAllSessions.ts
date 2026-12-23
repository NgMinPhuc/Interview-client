import { useQuery } from '@tanstack/react-query';
import { useApi } from '../../api/ApiProvider';
import type { InterviewApi } from '../../api/ports';
import type { Session } from '../../api/types';
import { useAuth } from '../../auth';

/** Matches Interview-service maxPageSize (100). */
export const SESSIONS_PAGE_SIZE = 100;

export async function listAllSessions(
  interview: Pick<InterviewApi, 'listSessions'>,
  signal?: AbortSignal,
): Promise<Session[]> {
  const items: Session[] = [];
  const seenCursors = new Set<string>();
  let cursor: string | undefined;

  for (;;) {
    const page = await interview.listSessions(
      { pageSize: SESSIONS_PAGE_SIZE, cursor },
      { signal },
    );
    items.push(...page.items);
    const next = page.nextCursor;
    if (!next || seenCursors.has(next)) {
      break;
    }
    seenCursors.add(next);
    cursor = next;
  }

  return items;
}

export function useAllSessions() {
  const api = useApi();
  const { user, status } = useAuth();

  return useQuery({
    queryKey: ['interview', 'sessions', user?.id],
    queryFn: ({ signal }) => listAllSessions(api.interview, signal),
    enabled: status === 'authenticated' && Boolean(user?.id),
  });
}
