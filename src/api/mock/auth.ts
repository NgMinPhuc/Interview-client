import { ApiError } from '../errors';
import type { AuthApi } from '../ports';
import type { AuthTokens } from '../types';
import { ACCESS_TTL_MS, accessTokenFor, currentUser, toPublicUser, type MockDb } from './db';
import { wait } from './runtime';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

export function createMockAuth(db: MockDb): AuthApi {
  const { runtime } = db;

  function issueTokens(userId: string): AuthTokens {
    const expiresAt = runtime.now().getTime() + ACCESS_TTL_MS;
    const refreshToken = runtime.newId('refresh');
    db.refreshTokens.set(refreshToken, userId);
    return { accessToken: accessTokenFor(userId, expiresAt), refreshToken, expiresAt };
  }

  return {
    async register(input, opts) {
      await wait(runtime.latencyMs, opts?.signal);
      const email = input.email.trim().toLowerCase();
      if (!EMAIL_PATTERN.test(email)) throw new ApiError('INVALID_ARGUMENT', 'Enter a valid email address.');
      if (input.password.length < MIN_PASSWORD_LENGTH) {
        throw new ApiError('INVALID_ARGUMENT', `Password needs at least ${MIN_PASSWORD_LENGTH} characters.`);
      }
      if (db.users.some((u) => u.email === email)) {
        throw new ApiError('ALREADY_EXISTS', 'That email is already registered. Sign in instead.');
      }
      db.users.push({
        id: runtime.newId('usr'),
        email,
        password: input.password,
        fullName: input.fullName.trim(),
        role: 'CANDIDATE',
        status: 'ACTIVE',
        createdAt: runtime.now().toISOString(),
      });
    },

    async login(email, password, opts) {
      await wait(runtime.latencyMs, opts?.signal);
      const user = db.users.find((u) => u.email === email.trim().toLowerCase());
      // Same message for unknown email and wrong password: do not reveal which exists.
      if (!user || user.password !== password) {
        throw new ApiError('UNAUTHENTICATED', 'Invalid email or password.');
      }
      if (user.status !== 'ACTIVE') throw new ApiError('PERMISSION_DENIED', 'This account is disabled.');
      return { tokens: issueTokens(user.id), user: toPublicUser(user) };
    },

    async refresh(refreshToken, opts) {
      await wait(runtime.latencyMs, opts?.signal);
      const userId = db.refreshTokens.get(refreshToken);
      if (!userId) throw new ApiError('UNAUTHENTICATED', 'Session expired. Sign in again.');
      db.refreshTokens.delete(refreshToken);
      return issueTokens(userId);
    },

    async logout(tokens, opts) {
      await wait(runtime.latencyMs, opts?.signal);
      db.refreshTokens.delete(tokens.refreshToken);
    },

    async getMe(opts) {
      await wait(runtime.latencyMs, opts?.signal);
      return toPublicUser(currentUser(db));
    },
  };
}
