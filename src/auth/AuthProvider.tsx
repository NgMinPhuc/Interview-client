import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useApi, useTokenStore } from '../api/ApiProvider';
import { isApiError, type ApiErrorCode } from '../api/errors';
import type { RegisterInput } from '../api/ports';
import type { AuthTokens, User } from '../api/types';

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

export interface AuthContextValue {
  user: User | null;
  status: AuthStatus;
  accountDeleted: boolean;
  clearAccountDeleted: () => void;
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
const BOOTSTRAP_MAX_ATTEMPTS = 3;
const BOOTSTRAP_BASE_DELAY_MS = 250;
const REFRESH_RETRY_BASE_MS = 5_000;
const REFRESH_RETRY_MAX_MS = 60_000;

const FATAL_AUTH_CODES = new Set<ApiErrorCode>([
  'UNAUTHENTICATED',
  'PERMISSION_DENIED',
  'INVALID_ARGUMENT',
  'NOT_FOUND',
]);

function isFatalAuthError(err: unknown): boolean {
  return isApiError(err) && FATAL_AUTH_CODES.has(err.code);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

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
  const [accountDeleted, setAccountDeleted] = useState(false);
  // Shared across React StrictMode's double effect: refresh tokens are single-use.
  const bootstrapRef = useRef<Promise<User | null> | null>(null);

  const clearAccountDeleted = useCallback(() => {
    setAccountDeleted(false);
  }, []);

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
      for (let attempt = 0; attempt < BOOTSTRAP_MAX_ATTEMPTS; attempt++) {
        // Re-read each time: a refresh that succeeded before getMe failed has rotated the token.
        const refreshToken = readRefreshToken();
        if (!refreshToken) return null;
        try {
          applyTokens(await api.auth.refresh(refreshToken));
          return await api.auth.getMe();
        } catch (err) {
          if (isFatalAuthError(err)) {
            applyTokens(null);
            return null;
          }
          if (attempt < BOOTSTRAP_MAX_ATTEMPTS - 1) {
            await sleep(BOOTSTRAP_BASE_DELAY_MS * 2 ** attempt);
          }
        }
      }
      // Transient failure after retries: preserve refresh token in storage.
      tokenStore.set(null);
      setExpiresAt(null);
      return null;
    })();
    void bootstrapRef.current.then((restored) => {
      if (cancelled) return;
      setUser(restored);
      setStatus(restored ? 'authenticated' : 'anonymous');
    });
    return () => {
      cancelled = true;
    };
  }, [api, applyTokens, tokenStore]);

  useEffect(() => {
    if (expiresAt === null) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let retryAttempt = 0;

    const schedule = (delayMs: number) => {
      timer = setTimeout(() => {
        const refreshToken = tokenStore.get()?.refreshToken ?? readRefreshToken();
        if (!refreshToken) return;
        api.auth.refresh(refreshToken).then(
          (tokens) => {
            if (cancelled) return;
            retryAttempt = 0;
            applyTokens(tokens);
          },
          (err) => {
            if (cancelled) return;
            if (isFatalAuthError(err)) {
              clearSession();
              return;
            }
            const backoff = Math.min(REFRESH_RETRY_BASE_MS * 2 ** retryAttempt, REFRESH_RETRY_MAX_MS);
            retryAttempt += 1;
            schedule(backoff);
          },
        );
      }, delayMs);
    };

    const delay = Math.min(Math.max(expiresAt - Date.now() - REFRESH_LEAD_MS, MIN_REFRESH_DELAY_MS), MAX_TIMEOUT_MS);
    schedule(delay);
    return () => {
      cancelled = true;
      if (timer !== null) clearTimeout(timer);
    };
  }, [expiresAt, api, tokenStore, applyTokens, clearSession]);

  const login = useCallback(
    async (email: string, password: string) => {
      const result = await api.auth.login(email, password);
      setAccountDeleted(false);
      applyTokens(result.tokens);
      setUser(result.user);
      setStatus('authenticated');
    },
    [api, applyTokens],
  );

  const register = useCallback(
    async (input: RegisterInput) => {
      const result = await api.auth.register(input);
      setAccountDeleted(false);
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
      setAccountDeleted(true);
      clearSession();
      onDeleted?.();
    },
    [api, clearSession],
  );

  const value = useMemo(
    () => ({ user, status, accountDeleted, clearAccountDeleted, login, register, logout, updateProfile, deleteAccount }),
    [user, status, accountDeleted, clearAccountDeleted, login, register, logout, updateProfile, deleteAccount],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>.');
  return ctx;
}
