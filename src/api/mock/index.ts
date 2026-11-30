import type { Api } from '../ports';
import { createTokenStore, type TokenStore } from '../tokenStore';
import { createMockAdmin } from './admin';
import { createMockAuth } from './auth';
import { createMockCv } from './cv';
import { accessTokenFor, createDb } from './db';
import { createMockInterview } from './interview';
import { createRuntime, type MockRuntime } from './runtime';

export interface MockApiOptions {
  tokens?: TokenStore;
  runtime?: Partial<MockRuntime>;
}

/** In-memory fakes for every port. State is private to the returned instance. */
export function createMockApi(options: MockApiOptions = {}): Api {
  const db = createDb(createRuntime(options.runtime), options.tokens ?? createTokenStore());
  return {
    auth: createMockAuth(db),
    interview: createMockInterview(db),
    cv: createMockCv(db),
    admin: createMockAdmin(db),
  };
}

/**
 * A mock whose caller is fixed (default: the seeded candidate). Used in grpc
 * mode for ports whose backend has no proto yet (CV, ai.AdminService).
 */
export function createDetachedMockApi(userId: string): Api {
  const tokens = createTokenStore({ accessToken: accessTokenFor(userId, Number.MAX_SAFE_INTEGER), refreshToken: '', expiresAt: Number.MAX_SAFE_INTEGER });
  return createMockApi({ tokens });
}
