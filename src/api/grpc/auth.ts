import { createClient, type Client, type Transport } from '@connectrpc/connect';
import { AuthService } from '../../gen/identity/auth_service_pb';
import { UserService } from '../../gen/identity/user_service_pb';
import { ApiError } from '../errors';
import type { AuthApi } from '../ports';
import type { TokenStore } from '../tokenStore';
import type { AuthTokens } from '../types';
import { call } from './errors';
import { userFromProfile } from './mappers';

const MS_PER_SECOND = 1000;

/** Read the `sub` claim. Not a validity check: the server validates every token. */
export function subjectOf(accessToken: string): string {
  try {
    const payload = accessToken.split('.')[1] ?? '';
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const sub: unknown = (JSON.parse(json) as { sub?: unknown }).sub;
    if (typeof sub === 'string' && sub) return sub;
  } catch {
    // fall through
  }
  throw new ApiError('UNAUTHENTICATED', 'Session expired. Sign in again.');
}

export function createGrpcAuth(
  transport: Transport,
  tokens: TokenStore,
  now: () => number = Date.now,
): AuthApi {
  const auth: Client<typeof AuthService> = createClient(AuthService, transport);
  const users: Client<typeof UserService> = createClient(UserService, transport);

  const toTokens = (r: { accessToken: string; refreshToken: string; expiresIn: bigint }): AuthTokens => ({
    accessToken: r.accessToken,
    refreshToken: r.refreshToken,
    expiresAt: now() + Number(r.expiresIn) * MS_PER_SECOND,
  });

  const profile = async (userId: string, accessToken: string, signal?: AbortSignal) =>
    userFromProfile(
      await users.getProfile({ userId }, { signal, headers: { Authorization: `Bearer ${accessToken}` } }),
    );

  return {
    register: (input, opts) =>
      call(async () => {
        const username = input.email.split('@')[0] ?? input.email;
        await auth.register(
          { email: input.email, password: input.password, fullName: input.fullName, username },
          { signal: opts?.signal },
        );
      }),

    login: (email, password, opts) =>
      call(async () => {
        const res = await auth.login({ email, password }, { signal: opts?.signal });
        // LoginResponse has no role/email, so load the full profile with the fresh token.
        const user = await profile(subjectOf(res.accessToken), res.accessToken, opts?.signal);
        return { tokens: toTokens(res), user };
      }),

    refresh: (refreshToken, opts) =>
      call(async () => toTokens(await auth.refreshToken({ refreshToken }, { signal: opts?.signal }))),

    logout: (t, opts) =>
      call(async () => {
        await auth.logout(t, { signal: opts?.signal });
      }),

    getMe: (opts) =>
      call(async () => {
        const token = tokens.get()?.accessToken;
        if (!token) throw new ApiError('UNAUTHENTICATED', 'Session expired. Sign in again.');
        return profile(subjectOf(token), token, opts?.signal);
      }),

    updateProfile: () => Promise.reject(new ApiError('UNIMPLEMENTED', 'chưa nối BE')),

    deleteAccount: () => Promise.reject(new ApiError('UNIMPLEMENTED', 'chưa nối BE')),
  };
}
