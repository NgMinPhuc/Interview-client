import type { AuthTokens } from './types';

/**
 * In-memory holder for the current tokens. Lives outside React so the api layer
 * (interceptors, mock) can read the access token without importing auth code.
 */
export interface TokenStore {
  get(): AuthTokens | null;
  set(tokens: AuthTokens | null): void;
}

export function createTokenStore(initial: AuthTokens | null = null): TokenStore {
  let current = initial;
  return {
    get: () => current,
    set: (tokens) => {
      current = tokens;
    },
  };
}
