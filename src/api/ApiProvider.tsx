import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { createApi, readApiEnv } from './index';
import type { Api } from './ports';
import { createTokenStore, type TokenStore } from './tokenStore';

interface ApiContextValue {
  api: Api;
  tokens: TokenStore;
}

const ApiContext = createContext<ApiContextValue | null>(null);

interface ApiProviderProps {
  children: ReactNode;
  /** Inject for tests; otherwise built from Vite env. */
  api?: Api;
  tokens?: TokenStore;
}

export function ApiProvider({ children, api, tokens }: ApiProviderProps) {
  const value = useMemo<ApiContextValue>(() => {
    const store = tokens ?? createTokenStore();
    if (api) return { api, tokens: store };
    const env = readApiEnv(import.meta.env as Record<string, string | undefined>);
    return { api: createApi({ ...env, tokens: store }), tokens: store };
  }, [api, tokens]);
  return <ApiContext.Provider value={value}>{children}</ApiContext.Provider>;
}

function useApiContext(): ApiContextValue {
  const ctx = useContext(ApiContext);
  if (!ctx) throw new Error('useApi must be used inside <ApiProvider>.');
  return ctx;
}

export function useApi(): Api {
  return useApiContext().api;
}

export function useTokenStore(): TokenStore {
  return useApiContext().tokens;
}
