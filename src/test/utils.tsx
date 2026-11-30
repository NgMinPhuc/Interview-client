import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router';
import { ApiProvider } from '../api/ApiProvider';
import { createMockApi } from '../api/mock';
import type { Api } from '../api/ports';
import { createTokenStore, type TokenStore } from '../api/tokenStore';
import { AuthProvider } from '../auth';
import { REFRESH_STORAGE_KEY } from '../auth/AuthProvider';

export const TEST_USERS = {
  dev: { email: 'dev@example.com', password: 'dev12345' },
  admin: { email: 'admin@example.com', password: 'admin123' },
} as const;

interface RenderOptions {
  route?: string;
  /** Defaults to a zero-latency mock sharing `tokens`. */
  api?: Api;
  tokens?: TokenStore;
}

/** Zero-latency mock api plus the token store it reads. */
export function createTestApi() {
  const tokens = createTokenStore();
  return { tokens, api: createMockApi({ tokens, runtime: { latencyMs: 0 } }) };
}

/** Renders `ui` with QueryClient, mock Api, MemoryRouter and AuthProvider (anonymous). */
export function renderWithProviders(ui: ReactElement, options: RenderOptions = {}) {
  const fallback = options.api ? null : createTestApi();
  const tokens = options.tokens ?? fallback?.tokens ?? createTokenStore();
  const api = options.api ?? fallback!.api;
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const result = render(
    <ApiProvider api={api} tokens={tokens}>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <MemoryRouter initialEntries={[options.route ?? '/']}>{ui}</MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    </ApiProvider>,
  );
  return { ...result, api, tokens, queryClient };
}

/**
 * Like renderWithProviders, but the user is already signed in: a refresh token is
 * planted in sessionStorage so AuthProvider restores the session on mount.
 */
export async function renderSignedIn(ui: ReactElement, who: keyof typeof TEST_USERS, options: RenderOptions = {}) {
  const base = options.api ? null : createTestApi();
  const api = options.api ?? base!.api;
  const { tokens } = await api.auth.login(TEST_USERS[who].email, TEST_USERS[who].password);
  sessionStorage.setItem(REFRESH_STORAGE_KEY, tokens.refreshToken);
  return renderWithProviders(ui, { ...options, api, tokens: options.tokens ?? base?.tokens });
}
