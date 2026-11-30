import { createClient, type Client, type Transport } from '@connectrpc/connect';
import { AdminService, RoleAction } from '../../gen/identity/admin_service_pb';
import { UserStatus as PbUserStatus } from '../../gen/identity/common_pb';
import { ApiError } from '../errors';
import type { AdminApi } from '../ports';
import type { Role, User } from '../types';
import { call } from './errors';
import { userFromProfile } from './mappers';

const USERS_PAGE_SIZE = 100;
const ROLE_PAGE_SIZE = 50;

/**
 * Users: Identity AdminService over gRPC-web.
 * Cards, build jobs and stats: delegated to `kb` (a mock) because the
 * ai.AdminService proto does not exist yet.
 */
export function createGrpcAdmin(transport: Transport, kb: AdminApi): AdminApi {
  const client: Client<typeof AdminService> = createClient(AdminService, transport);

  const loadUser = async (userId: string, signal?: AbortSignal): Promise<User> => {
    const u = await client.getUser({ userId }, { signal });
    return userFromProfile({ ...u, roles: u.roles.map((r) => r.name) });
  };

  return {
    listUsers: (input, opts) =>
      call(async () => {
        const res = await client.listUsers(
          { page: 0, size: USERS_PAGE_SIZE, search: input?.search || undefined },
          { signal: opts?.signal },
        );
        return res.users.map(userFromProfile);
      }),

    setRole: (userId, role: Role, opts) =>
      call(async () => {
        const { roles } = await client.listRoles({ page: 0, size: ROLE_PAGE_SIZE }, { signal: opts?.signal });
        const idOf = (r: Role) => roles.find((x) => x.name.toUpperCase().includes(r))?.roleId;
        const target = idOf(role);
        if (!target) throw new ApiError('NOT_FOUND', `Role ${role} is not defined on the server.`);
        const other = idOf(role === 'ADMIN' ? 'CANDIDATE' : 'ADMIN');
        await client.updateUserRole({ userId, roleId: target, action: RoleAction.ADD }, { signal: opts?.signal });
        if (other) {
          await client.updateUserRole({ userId, roleId: other, action: RoleAction.REMOVE }, { signal: opts?.signal });
        }
        return loadUser(userId, opts?.signal);
      }),

    setStatus: (userId, status, opts) =>
      call(async () => {
        const next = status === 'ACTIVE' ? PbUserStatus.ACTIVE : PbUserStatus.INACTIVE;
        await client.updateUserStatus({ userId, status: next }, { signal: opts?.signal });
        return loadUser(userId, opts?.signal);
      }),

    listCards: (filter, opts) => kb.listCards(filter, opts),
    rejectCard: (cardId, opts) => kb.rejectCard(cardId, opts),
    listBuildJobs: (opts) => kb.listBuildJobs(opts),
    startBuildJob: (skillIds, opts) => kb.startBuildJob(skillIds, opts),
    ingestDocuments: () => Promise.reject(new ApiError('UNIMPLEMENTED', 'chưa nối BE')),
    getStats: (opts) => kb.getStats(opts),
  };
}
