import { ApiError } from '../errors';
import type { TokenStore } from '../tokenStore';
import type { BuildJob, KbCard, TurnEvent, User } from '../types';
import { MOCK_CARDS, seedSessions, seedUsers, toKbCards, type MockUser, type SeededSession } from './seed';
import type { MockRuntime } from './runtime';

export const ACCESS_TTL_MS = 15 * 60 * 1000;

/** Shared in-memory state behind all mock ports. One instance per createMockApi. */
export interface MockDb {
  users: MockUser[];
  refreshTokens: Map<string, string>;
  sessions: Map<string, SeededSession>;
  /** Stored `next` events so a re-opened stream replays the same outcome. */
  nextEvents: Map<string, TurnEvent>;
  cards: KbCard[];
  jobs: BuildJob[];
  cvText: Map<string, string>;
  runtime: MockRuntime;
  tokens: TokenStore;
}

export function createDb(runtime: MockRuntime, tokens: TokenStore): MockDb {
  const createdAt = runtime.now().toISOString();
  return {
    users: seedUsers(createdAt),
    refreshTokens: new Map(),
    sessions: new Map(seedSessions(createdAt).map((s) => [s.session.id, s])),
    nextEvents: new Map(),
    cards: toKbCards(MOCK_CARDS),
    jobs: [
      { id: 'job_seed_1', skillIds: ['go.concurrency'], status: 'DONE', progress: 1, createdAt },
    ],
    cvText: new Map(),
    runtime,
    tokens,
  };
}

export const accessTokenFor = (userId: string, expiresAt: number): string => `mock.${userId}.${expiresAt}`;

/** Resolve the caller from the access token; fails closed. */
export function currentUser(db: MockDb): MockUser {
  const token = db.tokens.get()?.accessToken;
  const [prefix, userId, exp] = token?.split('.') ?? [];
  const user = db.users.find((u) => u.id === userId);
  if (prefix !== 'mock' || !user || Number(exp) <= db.runtime.now().getTime()) {
    throw new ApiError('UNAUTHENTICATED', 'Session expired. Sign in again.');
  }
  if (user.status !== 'ACTIVE') throw new ApiError('PERMISSION_DENIED', 'This account is disabled.');
  return user;
}

export function requireAdmin(db: MockDb): MockUser {
  const user = currentUser(db);
  if (user.role !== 'ADMIN') throw new ApiError('PERMISSION_DENIED', 'Admin role required.');
  return user;
}

export function toPublicUser(user: MockUser): User {
  return { id: user.id, email: user.email, fullName: user.fullName, role: user.role, status: user.status, createdAt: user.createdAt };
}
