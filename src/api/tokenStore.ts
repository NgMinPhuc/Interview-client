import type { AuthTokens } from './types';

export type RefreshOutcome = 'refreshed' | 'fatal' | 'transient';

export interface AuthRecoveryHandlers {
  /** Attempt a single shared refresh; distinguishes fatal refusal from transient errors. */
  refresh(): Promise<RefreshOutcome>;
  /** Clear local auth state so the UI redirects to /login with a notice. */
  onAuthExpired(): void;
}

/**
 * In-memory holder for the current tokens. Lives outside React so the api layer
 * (interceptors, mock) can read the access token without importing auth code.
 */
export interface TokenStore {
  get(): AuthTokens | null;
  set(tokens: AuthTokens | null): void;
  getAuthHandlers?(): AuthRecoveryHandlers | null;
  setAuthHandlers?(handlers: AuthRecoveryHandlers | null): void;
}

export function createTokenStore(initial: AuthTokens | null = null): TokenStore {
  let current = initial;
  let handlers: AuthRecoveryHandlers | null = null;
  return {
    get: () => current,
    set: (tokens) => {
      current = tokens;
    },
    getAuthHandlers: () => handlers,
    setAuthHandlers: (next) => {
      handlers = next;
    },
  };
}
