import { createClient, type Client, type Transport } from '@connectrpc/connect';
import { IdentityService } from '../../gen/identity/identity_pb';
import { ApiError } from '../errors';
import type { AdminApi } from '../ports';
import type { User } from '../types';
import { call } from './errors';
import { nextPageToken, pageRequest, ROLE_TO_PROTO, toUser } from './mappers';

const USERS_PAGE_SIZE = 100;
/** Safety bound so a misbehaving server cannot loop the client forever. */
const MAX_USER_PAGES = 50;
const DISABLE_REASON = 'disabled by admin from console';

export type AdminUsersApi = Pick<AdminApi, 'listUsers' | 'setRole' | 'setStatus'>;

/** Users: `identity.IdentityService` over gRPC-web. Cards, jobs and stats are not part of it. */
export function createGrpcAdminUsers(transport: Transport): AdminUsersApi {
  const client: Client<typeof IdentityService> = createClient(IdentityService, transport);

  const unwrap = (user: Parameters<typeof toUser>[0] | undefined): User => {
    if (!user) throw new ApiError('INTERNAL', 'Server returned an empty response.');
    return toUser(user);
  };

  return {
    listUsers: (input, opts) =>
      call(async () => {
        const users: User[] = [];
        let token = '';
        for (let i = 0; i < MAX_USER_PAGES; i += 1) {
          const res = await client.listUsers(
            { page: pageRequest(USERS_PAGE_SIZE, token), query: input?.search || undefined },
            { signal: opts?.signal },
          );
          users.push(...res.users.map(toUser));
          const next = nextPageToken(res.page);
          if (!next) break;
          token = next;
        }
        return users;
      }),

    setRole: (userId, role, opts) =>
      call(async () => unwrap((await client.setRole({ userId, role: ROLE_TO_PROTO[role] }, { signal: opts?.signal })).user)),

    setStatus: (userId, status, opts) =>
      call(async () => {
        const signal = opts?.signal;
        const res =
          status === 'ACTIVE'
            ? await client.enableUser({ userId }, { signal })
            : await client.disableUser({ userId, reason: DISABLE_REASON }, { signal });
        return unwrap(res.user);
      }),
  };
}
