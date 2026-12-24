import { ConnectError, createClient, type Client, type Transport } from '@connectrpc/connect';
import { IdentityService } from '../../gen/identity/identity_pb';
import { ApiError } from '../errors';
import type { AuthApi } from '../ports';
import { call, isCredentialRejection } from './errors';
import { toTokens, toUser } from './mappers';

const EMPTY_RESPONSE = 'Server returned an empty response.';

export function createGrpcAuth(transport: Transport, now: () => number = Date.now): AuthApi {
  const client: Client<typeof IdentityService> = createClient(IdentityService, transport);

  const session = (res: { user?: Parameters<typeof toUser>[0]; tokens?: Parameters<typeof toTokens>[0] }) => {
    if (!res.user || !res.tokens) throw new ApiError('INTERNAL', EMPTY_RESPONSE);
    return { tokens: toTokens(res.tokens, now()), user: toUser(res.user) };
  };

  return {
    register: (input, opts) =>
      call(async () =>
        session(
          await client.register(
            { email: input.email, password: input.password, displayName: input.fullName },
            { signal: opts?.signal },
          ),
        ),
      ),

    login: (email, password, opts) =>
      call(async () => session(await client.login({ email, password }, { signal: opts?.signal }))),

    refresh: (refreshToken, opts) =>
      call(async () => toTokens((await client.refresh({ refreshToken }, { signal: opts?.signal })).tokens, now())),

    logout: (t, opts) =>
      call(async () => {
        await client.logout(
          { refreshToken: t.refreshToken },
          {
            signal: opts?.signal,
            headers: t.accessToken ? { Authorization: `Bearer ${t.accessToken}` } : undefined,
          },
        );
      }),

    getMe: (opts) =>
      call(async () => {
        const { user } = await client.getMe({}, { signal: opts?.signal });
        if (!user) throw new ApiError('INTERNAL', EMPTY_RESPONSE);
        return toUser(user);
      }),

    updateProfile: (input, opts) =>
      call(async () => {
        const { user } = await client.updateProfile({ displayName: input.displayName }, { signal: opts?.signal });
        if (!user) throw new ApiError('INTERNAL', EMPTY_RESPONSE);
        return toUser(user);
      }),

    deleteAccount: (password, opts) =>
      call(async () => {
        try {
          await client.deleteAccount({ password }, { signal: opts?.signal });
        } catch (err) {
          if (isCredentialRejection(ConnectError.from(err))) {
            throw new ApiError('UNAUTHENTICATED', 'Mật khẩu không đúng.');
          }
          throw err;
        }
      }),
  };
}
