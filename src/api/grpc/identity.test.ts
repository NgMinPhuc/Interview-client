import { create } from '@bufbuild/protobuf';
import { timestampFromDate } from '@bufbuild/protobuf/wkt';
import { Code, ConnectError, createRouterTransport, type HandlerContext } from '@connectrpc/connect';
import { describe, expect, it } from 'vitest';
import { PageResponseSchema, Role } from '../../gen/common/common_pb';
import {
  IdentityService,
  TokenPairSchema,
  UserSchema,
  UserStatus,
  type ListUsersRequest,
  type SetRoleRequest,
} from '../../gen/identity/identity_pb';
import { createTokenStore } from '../tokenStore';
import { createGrpcAdminUsers } from './admin';
import { createGrpcAuth } from './auth';
import { authInterceptor } from './transport';

const NOW = 1_000_000;
const EXPIRES = new Date(NOW + 900_000);

const pbUser = (over: Partial<{ userId: string; displayName: string; role: Role; status: UserStatus }> = {}) =>
  create(UserSchema, {
    userId: 'u1',
    email: 'dev@example.com',
    displayName: 'Dev',
    role: Role.CANDIDATE,
    status: UserStatus.ACTIVE,
    createdAt: timestampFromDate(new Date('2026-01-01T00:00:00.000Z')),
    ...over,
  });

const pbTokens = () =>
  create(TokenPairSchema, { accessToken: 'acc', refreshToken: 'ref', accessExpiresAt: timestampFromDate(EXPIRES) });

function fake(impl: Record<string, unknown>) {
  return createRouterTransport(({ service }) => {
    service(IdentityService, impl as never);
  });
}

describe('grpc auth adapter', () => {
  it('register returns user and tokens in one call (no extra login)', async () => {
    let calls = 0;
    let seen = '';
    const auth = createGrpcAuth(
      fake({
        register: (req: { displayName: string }) => {
          calls += 1;
          seen = req.displayName;
          return { user: pbUser(), tokens: pbTokens() };
        },
      }),
      () => NOW,
    );
    const res = await auth.register({ email: 'dev@example.com', password: 'longenough1', fullName: 'Dev' });
    expect(calls).toBe(1);
    expect(seen).toBe('Dev');
    expect(res.user).toMatchObject({ id: 'u1', fullName: 'Dev', role: 'CANDIDATE', status: 'ACTIVE' });
    expect(res.tokens).toEqual({ accessToken: 'acc', refreshToken: 'ref', expiresAt: EXPIRES.getTime() });
  });

  it('login maps user and tokens', async () => {
    const auth = createGrpcAuth(fake({ login: () => ({ user: pbUser({ role: Role.ADMIN }), tokens: pbTokens() }) }), () => NOW);
    const res = await auth.login('dev@example.com', 'pw');
    expect(res.user.role).toBe('ADMIN');
    expect(res.tokens.accessToken).toBe('acc');
  });

  it('refresh returns rotated tokens', async () => {
    const auth = createGrpcAuth(fake({ refresh: () => ({ tokens: pbTokens() }) }), () => NOW);
    expect((await auth.refresh('old')).refreshToken).toBe('ref');
  });

  it('logout sends the refresh token and bearer access token even when token store is empty (D4)', async () => {
    let sentRefresh = '';
    let sentAuth = '';
    const emptyStore = createTokenStore(null);
    const transport = createRouterTransport(
      ({ service }) => {
        service(IdentityService, {
          logout: (r: { refreshToken: string }, ctx: HandlerContext) => {
            sentRefresh = r.refreshToken;
            sentAuth = ctx.requestHeader.get('Authorization') ?? '';
            return {};
          },
        } as never);
      },
      { transport: { interceptors: [authInterceptor(emptyStore)] } },
    );
    const auth = createGrpcAuth(transport);
    await auth.logout({ accessToken: 'closing-access-token', refreshToken: 'ref' });
    expect(sentRefresh).toBe('ref');
    expect(sentAuth).toBe('Bearer closing-access-token');
  });

  it('getMe returns the current user', async () => {
    const auth = createGrpcAuth(fake({ getMe: () => ({ user: pbUser() }) }));
    expect((await auth.getMe()).email).toBe('dev@example.com');
  });

  it('updateProfile sends the display name and returns the updated user', async () => {
    const auth = createGrpcAuth(
      fake({ updateProfile: (r: { displayName?: string }) => ({ user: pbUser({ displayName: r.displayName }) }) }),
    );
    expect((await auth.updateProfile({ displayName: 'New Name' })).fullName).toBe('New Name');
  });

  it('deleteAccount sends the password', async () => {
    let sent = '';
    const auth = createGrpcAuth(fake({ deleteAccount: (r: { password: string }) => ((sent = r.password), {}) }));
    await auth.deleteAccount('secret123');
    expect(sent).toBe('secret123');
  });

  it('fails with INTERNAL when the server omits the user', async () => {
    const auth = createGrpcAuth(fake({ getMe: () => ({}) }));
    await expect(auth.getMe()).rejects.toMatchObject({ code: 'INTERNAL' });
  });

  it.each([
    ['login', Code.Unauthenticated, 'UNAUTHENTICATED', (a: ReturnType<typeof createGrpcAuth>) => a.login('a@b.co', 'x')],
    ['register', Code.AlreadyExists, 'ALREADY_EXISTS', (a: ReturnType<typeof createGrpcAuth>) => a.register({ email: 'a@b.co', password: 'x', fullName: 'A' })],
    ['deleteAccount', Code.PermissionDenied, 'PERMISSION_DENIED', (a: ReturnType<typeof createGrpcAuth>) => a.deleteAccount('x')],
  ])('%s maps gRPC code to ApiError', async (method, code, expected, run) => {
    const auth = createGrpcAuth(
      fake({ [method]: () => { throw new ConnectError('nope', code); } }),
    );
    await expect(run(auth)).rejects.toMatchObject({ name: 'ApiError', code: expected });
  });
});

describe('grpc admin users adapter', () => {
  it('listUsers follows page_token until the last page and passes the search query', async () => {
    const seen: ListUsersRequest[] = [];
    const admin = createGrpcAdminUsers(
      fake({
        listUsers: (req: ListUsersRequest) => {
          seen.push(req);
          const first = !req.page?.pageToken;
          return {
            users: [pbUser({ userId: first ? 'u1' : 'u2' })],
            page: create(PageResponseSchema, { nextPageToken: first ? 'p2' : '' }),
          };
        },
      }),
    );
    const users = await admin.listUsers({ search: 'dev' });
    expect(users.map((u) => u.id)).toEqual(['u1', 'u2']);
    expect(seen.map((r) => r.page?.pageToken)).toEqual(['', 'p2']);
    expect(seen.every((r) => r.query === 'dev')).toBe(true);
  });

  it('setRole sends the proto role and maps the returned user', async () => {
    let sent: SetRoleRequest | undefined;
    const admin = createGrpcAdminUsers(
      fake({ setRole: (r: SetRoleRequest) => ((sent = r), { user: pbUser({ role: r.role }) }) }),
    );
    const user = await admin.setRole('u1', 'ADMIN');
    expect(sent).toMatchObject({ userId: 'u1', role: Role.ADMIN });
    expect(user.role).toBe('ADMIN');
  });

  it('setStatus DISABLED calls disableUser with a reason', async () => {
    let reason = '';
    const admin = createGrpcAdminUsers(
      fake({
        disableUser: (r: { reason: string }) => ((reason = r.reason), { user: pbUser({ status: UserStatus.DISABLED }) }),
      }),
    );
    expect((await admin.setStatus('u1', 'DISABLED')).status).toBe('DISABLED');
    expect(reason).not.toBe('');
  });

  it('setStatus ACTIVE calls enableUser', async () => {
    const admin = createGrpcAdminUsers(fake({ enableUser: () => ({ user: pbUser() }) }));
    expect((await admin.setStatus('u1', 'ACTIVE')).status).toBe('ACTIVE');
  });

  it('maps permission errors to ApiError', async () => {
    const admin = createGrpcAdminUsers(fake({ listUsers: () => { throw new ConnectError('no', Code.PermissionDenied); } }));
    await expect(admin.listUsers()).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
  });
});
