import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useApi, useTokenStore } from '../api/ApiProvider';
import type { RegisterInput } from '../api/ports';
import type { AuthTokens, User } from '../api/types';

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

export interface AuthContextValue {
  user: User | null;
  status: AuthStatus;
  login: (email: string, password: string) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (displayName: string) => Promise<User>;
  deleteAccount: (password: string, onDeleted?: () => void) => Promise<void>;
}

/**
 * The refresh token is kept in sessionStorage (cleared when the tab closes) because
 * gRPC-web through Traefik has no HttpOnly-cookie endpoint yet. The access token never
 * leaves memory. Move the refresh token to an HttpOnly cookie once the gateway offers one.
 */
export const REFRESH_STORAGE_KEY = 'mockterm.refresh';
/** Refresh this long before the access token expires. */
export const REFRESH_LEAD_MS = 60_000;
const MAX_TIMEOUT_MS = 2 ** 31 - 1;
/** Floor so a skewed clock cannot cause a tight refresh loop. */
const MIN_REFRESH_DELAY_MS = 5_000;

const AuthContext = createContext<AuthContextValue | null>(null);

function readRefreshToken(): string | null {
  try {
    return sessionStorage.getItem(REFRESH_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeRefreshToken(token: string | null): void {
  try {
    if (token) sessionStorage.setItem(REFRESH_STORAGE_KEY, token);
    else sessionStorage.removeItem(REFRESH_STORAGE_KEY);
  } catch {
    // Storage blocked: the session just will not survive a reload.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const api = useApi();
  const tokenStore = useTokenStore();
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  // Shared across React StrictMode's double effect: refresh tokens are single-use.
  const bootstrapRef = useRef<Promise<User | null> | null>(null);

  const applyTokens = useCallback(
    (tokens: AuthTokens | null) => {
      tokenStore.set(tokens);
      writeRefreshToken(tokens?.refreshToken ?? null);
      setExpiresAt(tokens?.expiresAt ?? null);
    },
    [tokenStore],
  );

  const clearSession = useCallback(() => {
    applyTokens(null);
    queryClient.clear();
    setUser(null);
    setStatus('anonymous');
  }, [applyTokens, queryClient]);

  useEffect(() => {
    let cancelled = false;
    bootstrapRef.current ??= (async () => {
      const refreshToken = readRefreshToken();
      if (!refreshToken) return null;
      try {
        applyTokens(await api.auth.refresh(refreshToken));
        return await api.auth.getMe();
      } catch {
        applyTokens(null);
        return null;
      }
    })();
    void bootstrapRef.current.then((restored) => {
      if (cancelled) return;
      setUser(restored);
      setStatus(restored ? 'authenticated' : 'anonymous');
    });
    return () => {
      cancelled = true;
    };
  }, [api, applyTokens]);

  useEffect(() => {
    if (expiresAt === null) return;
    const delay = Math.min(Math.max(expiresAt - Date.now() - REFRESH_LEAD_MS, MIN_REFRESH_DELAY_MS), MAX_TIMEOUT_MS);
    const timer = setTimeout(() => {
      const refreshToken = tokenStore.get()?.refreshToken;
      if (!refreshToken) return;
      api.auth.refresh(refreshToken).then(applyTokens, clearSession);
    }, delay);
    return () => clearTimeout(timer);
  }, [expiresAt, api, tokenStore, applyTokens, clearSession]);

  const login = useCallback(
    async (email: string, password: string) => {
      const result = await api.auth.login(email, password);
      applyTokens(result.tokens);
      setUser(result.user);
      setStatus('authenticated');
    },
    [api, applyTokens],
  );

  const register = useCallback(
    async (input: RegisterInput) => {
      const result = await api.auth.register(input);
      applyTokens(result.tokens);
      setUser(result.user);
      setStatus('authenticated');
    },
    [api, applyTokens],
  );

  const logout = useCallback(async () => {
    const tokens = tokenStore.get();
    clearSession();
    if (tokens) {
      try {
        await api.auth.logout(tokens);
      } catch {
        // Local session is already gone; a failed server revoke must not block sign-out.
      }
    }
  }, [api, tokenStore, clearSession]);

  const updateProfile = useCallback(
    async (displayName: string) => {
      const updated = await api.auth.updateProfile({ displayName });
      setUser(updated);
      return updated;
    },
    [api],
  );

  const deleteAccount = useCallback(
    async (password: string, onDeleted?: () => void) => {
      await api.auth.deleteAccount(password);
      onDeleted?.();
      // Let the caller's navigation leave <RequireAuth> before status flips to 'anonymous'.
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
      clearSession();
    },
    [api, clearSession],
  );

  const value = useMemo(
    () => ({ user, status, login, register, logout, updateProfile, deleteAccount }),
    [user, status, login, register, logout, updateProfile, deleteAccount],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>.');
  return ctx;
}
